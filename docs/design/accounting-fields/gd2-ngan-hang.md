# Giai đoạn 2, phần 2a: ngân hàng (giao dịch, nhập sao kê, đối chiếu, ngày tiền về, luật tự khớp)

Trạng thái: **B15 phần máy chủ đã build 2026-11-29** (giao diện là U11-B15; không đọc PDF sao kê, không Payment Order; chi tiết và chỗ lệch ở `.agents/rules/accounting.md`, mục B15). Tài liệu đặc tả trường: Việc S4b của [accounting-completion-plan.md](../accounting-completion-plan.md). Đọc cùng
[accounting.md](../accounting.md) (mục 4.9 ngân hàng, mục 10 quyền, mục 13 giai đoạn) và [báo cáo tìm hiểu](../../research/erpnext-ke-toan.md). Nguồn: mã ERPNext tại
`erpnext/accounts/doctype/<tên>/<tên>.json` (mảng `fields`, đã bỏ trường bố cục Section Break, Column Break, Tab Break, HTML, Button, Heading, Fold), tệp `.py` và `.js`
cạnh nó, và hai báo cáo `erpnext/accounts/report/bank_reconciliation_statement/` và `bank_clearance_summary/`. Đường dẫn `file:dòng` bên dưới tính từ
`erpnext/accounts/doctype/<doctype>/` (trừ khi ghi khác), số dòng theo bản mã đang có ở `/root/jobs/erpnext`. Tôi chỉ đọc mã, không chạy ERPNext.

Mục đích như các bảng trường trước: mỗi màn hình nhập liệu có đúng và đủ trường như ERPNext, mỗi trường một giai đoạn, để việc build làm đủ, không tự bớt, không tự thêm.
Phần này gồm 14 doctype ngân hàng. Ba doctype ngân hàng còn lại (`bank`, `bank_account`, `bank_transaction_mapping`) đã có ở [khai-bao.md](khai-bao.md), mục 1 kiểm lại và trỏ về.
Nhắc nợ, yêu cầu thanh toán, mẫu phiếu, lặp định kỳ, thuê bao và khuôn báo cáo tài chính nằm ở [gd2-nhac-no-lap-lai-bao-cao.md](gd2-nhac-no-lap-lai-bao-cao.md).

## Tóm tắt số trường theo giai đoạn

Đếm theo `fieldname` (đã bỏ trường bố cục), kiểm lại bằng `python3 -I` trên các tệp JSON: tổng và danh sách `fieldname` của mỗi bảng dưới đây khớp từng chữ với tệp JSON.
Cột "GĐ3 (lưu từ GĐ2)" là số trường đã tính ở cột GĐ3 nhưng phải tạo cột ngay ở GĐ2.

| Doctype                                        | Số trường |     GĐ2 | GĐ3 (lưu từ GĐ2) |   Kho | Không làm |
| ---------------------------------------------- | --------: | ------: | ---------------: | ----: | --------: |
| `bank_transaction`                             |        25 |      24 |                0 |     0 |         1 |
| `bank_transaction_payments`                    |         5 |       5 |                0 |     0 |         0 |
| `bank_statement_import`                        |        17 |      15 |                0 |     0 |         2 |
| `bank_statement_import_log`                    |        19 |      18 |                0 |     0 |         1 |
| `bank_statement_import_log_column_map`         |         4 |       4 |                0 |     0 |         0 |
| `bank_reconciliation_tool`                     |        10 |      10 |                0 |     0 |         0 |
| `bank_clearance`                               |         8 |       7 |                0 |     0 |         1 |
| `bank_clearance_detail`                        |         8 |       8 |                0 |     0 |         0 |
| `bank_transaction_rule`                        |        14 |      14 |                0 |     0 |         0 |
| `bank_transaction_rule_accounts`               |         6 |       6 |                0 |     0 |         0 |
| `bank_transaction_rule_description_conditions` |         2 |       2 |                0 |     0 |         0 |
| `bank_account_balance`                         |         4 |       4 |                0 |     0 |         0 |
| `bank_account_type`                            |         1 |       1 |                0 |     0 |         0 |
| `bank_account_subtype`                         |         1 |       1 |                0 |     0 |         0 |
| **Cộng**                                       |   **124** | **119** |            **0** | **0** |     **5** |

Ba doctype đã có ở khai-bao.md (không đếm lại ở bảng trên): `bank` 5 trường, `bank_account` 19 trường, `bank_transaction_mapping` 2 trường.

## Quy ước đọc bảng

Như [so-va-thanh-toan.md, "Quy ước đọc bảng"](so-va-thanh-toan.md#quy-ước-đọc-bảng) và [gd2-so-ky-chieu.md](gd2-so-ky-chieu.md#quy-ước-đọc-bảng): cột `fieldname`, nhãn ERPNext,
nhãn tiếng Việt, kiểu, options (Link thì là doctype đích, Select thì là các giá trị), bắt buộc, mặc định, `depends_on` / `mandatory_depends_on`, chỉ đọc hoặc tự tính, giai đoạn.
Giai đoạn là một trong 2, 3, Kho, Không làm. Trường chỉ phục vụ giai đoạn sau nhưng cột phải tạo ngay ghi "3 (lưu từ GĐ2)". Trường Không làm và Kho luôn kèm lý do ở cột "Chỉ đọc / tự tính".

Bốn điểm riêng của phần này:

- **Ghép với "bốn loại chứng từ ngân hàng".** Hook `bank_reconciliation_doctypes` (`erpnext/hooks.py:614`) liệt kê đúng bốn loại được ghép với giao dịch ngân hàng: Payment Entry, Journal Entry, Purchase Invoice, Sales Invoice.
  Ở erp2: phiếu thanh toán, phiếu kế toán, hoá đơn mua (đã trả ngay, `is_paid = 1`) và hoá đơn bán (dòng thanh toán POS, **Không làm** vì erp2 không có POS).
- **Công cụ không có bảng.** `bank_reconciliation_tool` và `bank_clearance` là doctype đơn (`issingle`): không có bản ghi, chỉ là màn hình. Bảng trường của chúng là bộ lọc và vài ô nhập của màn hình;
  erp2 giữ lựa chọn theo người dùng ở trình duyệt, không tạo bảng.
- **Số tiền có dấu.** `deposit` (tiền vào) và `withdrawal` (tiền ra) là hai cột không âm; không có cột số tiền có dấu. `unallocated_amount = |withdrawal − deposit| − Σ allocated_amount`.
- **Quyền.** ERPNext phân quyền theo vai trò đứng trên từng doctype. Erp2 theo [accounting.md mục 10](../accounting.md#10-quyền): `doc.<loại>` cho chứng từ và danh mục, `accounting.settings` cho cài đặt,
  `accounting.reports` cho báo cáo. Mỗi doctype dưới đây ghi quyền ERPNext và đề xuất ánh xạ.

---

## 1. Kiểm lại ba doctype đã có ở khai-bao.md

Đã đối chiếu với JSON: `bank` đủ 5 trường (`bank_name`, `swift_number`, `website`, `bank_transaction_mapping`, `plaid_access_token`), `bank_account` đủ 19, `bank_transaction_mapping` đủ 2
(`bank_transaction_field`, `file_field`). Số trường và giai đoạn của GĐ1 không sai. Ba điều đổi khi vào phần này:

1. **`bank_account.account_type` và `bank_account.account_subtype`** hiện ghi "Không làm: danh mục chưa làm" ([khai-bao.md](khai-bao.md), mục Bank Account). Phần này làm hai danh mục (mục 8, 9),
   nên hai trường **chuyển sang GĐ2**: hai cột khoá tới danh mục, không bắt buộc. Việc build B15 phải sửa bảng trường ở khai-bao.md và thêm cột (xem mục 11).
2. **`bank.bank_transaction_mapping`** (GĐ2 sẵn) là bảng con "ánh xạ cột sao kê" mà đường nhập sao kê (mục 3) đọc và ghi lại: `update_mapping_db` (`bank_statement_import/bank_statement_import.py:322`) ghi
   lại ánh xạ cột người dùng vừa chọn vào ngân hàng của tài khoản, lần sau nhập tự dùng. Hai trường con `bank_transaction_field` (một trong các trường của giao dịch ngân hàng) và `file_field` (tên cột trong tệp) giữ nguyên.
3. **`bank_account.statement_password`** (GĐ2 sẵn) chỉ phục vụ đọc sao kê PDF có mật khẩu (`bank_statement_import_log.py:950`). Đường nhập PDF **Không làm** (mục 3.4), nên cột vẫn tạo (đúng bảng) nhưng chưa có
   chỗ dùng; ghi ở "Chỗ chưa chắc".

Các trường Plaid (`bank.plaid_access_token`, `bank_account.integration_id`, `last_integration_date`, `mask`) vẫn **Không làm** như khai-bao.md: cần chọn nhà cung cấp kết nối ngân hàng.

---

## 2. Giao dịch ngân hàng

### 2.1 `bank_transaction` — Giao dịch ngân hàng (Bank Transaction)

Màn hình nhập, GĐ2, **có duyệt** (submittable). ERPNext: `autoname = naming_series:`, `title_field = bank_account`, `sort_field = date`, theo dõi thay đổi.
Giao dịch là một **dòng sao kê** của ngân hàng: khoản tiền vào hoặc ra thật. Nó không ghi sổ cái; chỉ khi ghép với chứng từ (phiếu thu, phiếu chi, phiếu kế toán) thì chứng từ đó được đánh dấu ngày tiền về.
Bốn nơi tạo ra giao dịch: nhập tay (hiếm), nhập tệp sao kê (mục 3), nhập qua Plaid (**Không làm**), và `upload_bank_statement` cũ (CSV hoặc xlsx qua `bank_transaction_upload.py`, thay bằng mục 3).

| fieldname                   | Label ERPNext                              | Nhãn tiếng Việt                    | Kiểu         | Options                                                   | Bắt buộc | Mặc định          | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                                                                                     | GĐ          |
| --------------------------- | ------------------------------------------ | ---------------------------------- | ------------ | --------------------------------------------------------- | -------- | ----------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `naming_series`             | Series                                     | Mẫu đánh số                        | Select       | ACC-BTN-.YYYY.-                                           | có       | `ACC-BTN-.YYYY.-` |                                       | không sao chép; đặt một lần; Trường nội bộ Frappe; erp2 dùng mẫu đánh số theo điều kiện đã có (tiền tố GDNH)                                                                                                          | 2           |
| `date`                      | Date                                       | Ngày giao dịch                     | Date         |                                                           |          |                   |                                       | ngày trên sao kê; khoá sắp xếp mặc định (`sort_field = date`); khoảng ngày của công cụ đối chiếu lọc theo ngày này                                                                                                    | 2           |
| `status`                    | Status                                     | Trạng thái                         | Select       | Pending / Settled / Unreconciled / Reconciled / Cancelled |          | `Pending`         |                                       | chỉ đọc; `set_status` (`bank_transaction.py:86`): nháp Pending, huỷ Cancelled, còn `unallocated_amount > 0` thì Unreconciled, hết thì Reconciled; giá trị `Settled` có trong danh sách chọn nhưng không có mã nào đặt | 2           |
| `bank_account`              | Bank Account                               | Tài khoản ngân hàng                | Link         | Bank Account                                              |          |                   |                                       | ô lọc là tài khoản công ty (`is_company_account = 1`, `bank_transaction.js`); tên bản ghi hiện theo trường này (`title_field`)                                                                                        | 2           |
| `company`                   | Company                                    | Công ty                            | Link         | Company                                                   |          |                   |                                       | chỉ đọc; một công ty: giá trị cố định, ẩn; ERPNext lấy từ tài khoản ngân hàng                                                                                                                                         | 2           |
| `currency`                  | Currency                                   | Tiền tệ                            | Link         | Currency                                                  |          |                   |                                       | ERPNext lấy từ tài khoản ngân hàng; `validate_currency` (`:77`) so với tiền tệ tài khoản                                                                                                                              | 2           |
| `description`               | Description                                | Diễn giải                          | Small Text   |                                                           |          |                   |                                       | nguồn của luật khớp theo mô tả (`bank_transaction_rule`) và của khớp mờ tên đối tượng                                                                                                                                 | 2           |
| `reference_number`          | Reference Number                           | Số tham chiếu                      | Small Text   |                                                           |          |                   |                                       | sửa được sau khi duyệt (`allow_on_submit`); khoá xếp hạng gợi ý (`+1` khi trùng `reference_no` của chứng từ)                                                                                                          | 2           |
| `transaction_id`            | Transaction ID                             | Mã giao dịch                       | Data         |                                                           |          |                   |                                       | chỉ đọc; mã do ngân hàng cấp, phục vụ nhập sao kê; tránh nhập trùng                                                                                                                                                   | 2           |
| `payment_entries`           | Payment Entries                            | Chứng từ đã ghép                   | Table        | Bank Transaction Payments                                 |          |                   |                                       | bảng con; sửa được sau duyệt; mỗi dòng ghép một chứng từ                                                                                                                                                              | 2           |
| `allocated_amount`          | Allocated Amount                           | Số đã phân bổ                      | Currency     | currency                                                  |          |                   |                                       | sửa được sau duyệt; chỉ đọc; tổng `allocated_amount` các dòng bảng con (`update_allocated_amount`, `:112`)                                                                                                            | 2           |
| `amended_from`              | Amended From                               | Sửa từ                             | Link         | Bank Transaction                                          |          |                   |                                       | không sao chép; chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa                                                                                                                                             | Không làm   |
| `unallocated_amount`        | Unallocated Amount                         | Số chưa phân bổ                    | Currency     | currency                                                  |          |                   |                                       | sửa được sau duyệt; chỉ đọc; `\\                                                                                                                                                                                      | rút − gửi\\ | − số đã phân bổ` (`:112`); `> 0` thì trạng thái Unreconciled | 2   |
| `party_type`                | Party Type                                 | Loại đối tượng                     | Link         | DocType                                                   |          |                   |                                       | sửa được sau duyệt; đặt tự động khi `enable_party_matching` (`auto_set_party`, `:309`)                                                                                                                                | 2           |
| `party`                     | Party                                      | Đối tượng                          | Dynamic Link | party_type                                                |          |                   |                                       | sửa được sau duyệt; khoá xếp hạng gợi ý (`+1` khi trùng đối tượng của chứng từ)                                                                                                                                       | 2           |
| `deposit`                   | Deposit                                    | Tiền vào                           | Currency     | currency                                                  |          |                   |                                       | `> 0` thì giao dịch là khoản thu (`withdrawal` phải 0 hoặc bù trừ)                                                                                                                                                    | 2           |
| `withdrawal`                | Withdrawal                                 | Tiền ra                            | Currency     | currency                                                  |          |                   |                                       | `> 0` thì giao dịch là khoản chi                                                                                                                                                                                      | 2           |
| `transaction_type`          | Transaction Type                           | Loại giao dịch                     | Data         |                                                           |          |                   |                                       | chuỗi tự do của ngân hàng (ví dụ "ATM"); cột ánh xạ sao kê "Transaction Type"                                                                                                                                         | 2           |
| `bank_party_name`           | Party Name/Account Holder (Bank Statement) | Tên đối tượng trên sao kê          | Data         |                                                           |          |                   |                                       | dùng khớp mờ (`auto_match_party.py`, ngưỡng 80)                                                                                                                                                                       | 2           |
| `bank_party_iban`           | Party IBAN (Bank Statement)                | IBAN đối tượng trên sao kê         | Data         | IBAN                                                      |          |                   |                                       | dùng khớp theo số tài khoản ngân hàng của đối tượng                                                                                                                                                                   | 2           |
| `bank_party_account_number` | Party Account No. (Bank Statement)         | Số tài khoản đối tượng trên sao kê | Data         |                                                           |          |                   |                                       | như trên                                                                                                                                                                                                              | 2           |
| `included_fee`              | Included Fee                               | Phí đã gồm trong số tiền           | Currency     | currency                                                  |          |                   |                                       | chỉ có nghĩa với tiền ra: không vượt `withdrawal` (`validate_included_fee`, `:332-340`); phí của khoản tiền vào không ghi có vào tài khoản nên có thể lớn hơn tiền vào; chỉ để tham khảo, không đổi bút toán nào      | 2           |
| `excluded_fee`              | Excluded Fee                               | Phí ngoài số tiền                  | Currency     | currency                                                  |          |                   |                                       | `handle_excluded_fee` (`:342`): trừ vào tiền vào hoặc cộng vào tiền ra, đổi thành `included_fee`, rồi về 0                                                                                                            | 2           |
| `is_rule_evaluated`         | Is Rule Evaluated                          | Đã chạy luật                       | Check        |                                                           |          | `0`               |                                       | chỉ đọc; sửa được sau duyệt; luật chạy lại chỉ với giao dịch có cờ 0 (trừ `force_evaluate`)                                                                                                                           | 2           |
| `matched_transaction_rule`  | Matched Transaction Rule                   | Luật khớp                          | Link         | Bank Transaction Rule                                     |          |                   |                                       | chỉ đọc; sửa được sau duyệt; chỉ gắn nhãn luật, không tự tạo chứng từ                                                                                                                                                 | 2           |

#### Luật kiểm và tính tự động

- `before_validate` (`bank_transaction.py:54`): `handle_excluded_fee` (`:342`), rồi `update_allocated_amount` (`:112`).
  - **Phí ngoài số tiền** (`excluded_fee > 0`): có tiền vào thì `deposit −= excluded_fee`, chặn nếu thành âm "The Excluded Fee is bigger than the Deposit it is deducted from"; có tiền ra (hoặc cả hai bằng 0) thì `withdrawal += excluded_fee`;
    chặn khi cả hai cùng khác 0. Sau đó `included_fee += excluded_fee` và `excluded_fee = 0`. Ví dụ: tiền vào 100 000, phí ngoài 5 500 → tiền vào 94 500, phí gồm trong số tiền 5 500.
  - `update_allocated_amount`: `allocated_amount = Σ dòng.allocated_amount`; `unallocated_amount = |withdrawal − deposit| − allocated_amount`.
- `validate` (`:61`): `set_status` (`:86`), `validate_included_fee` (`:332`: phí gồm trong số tiền không vượt tiền ra; với tiền vào thì phí không ghi có vào tài khoản, nên được lớn hơn tiền vào),
  `validate_duplicate_references` (`:67`: không ghép cùng một chứng từ hai lần trong một giao dịch), `validate_currency` (`:77`: tiền tệ giao dịch phải bằng tiền tệ của tài khoản ngân hàng, tức tài khoản sổ cái của nó).
- `set_status` (`:86`): nháp → `Pending`; đã huỷ → `Cancelled`; còn `unallocated_amount > 0` → `Unreconciled`; ngược lại → `Reconciled`. Giá trị `Settled` có trong danh sách chọn nhưng không có mã nào đặt.
- `before_submit` (`:134`): `allocate_payment_entries` (`:177`), `set_status`, và nếu bật `enable_party_matching` thì `auto_set_party` (`:309`, xem mục 2.1.2).
- `before_update_after_submit` (`:141`) cho sửa `payment_entries`, `reference_number`, `party_type`, `party` sau khi duyệt: `validate_duplicate_references`, `update_allocated_amount`, `delink_old_payment_entries` (bỏ ghép các dòng đã bị gỡ khỏi bảng con), `allocate_payment_entries`, `set_status`.
- `on_cancel` (`:148`): với từng dòng bảng con gọi `delink_payment_entry` (bỏ ngày tiền về của chứng từ đã ghép), rồi `set_status` (đã huỷ). `update_linked_bank_transaction` (`:278`) xử lý khoản hoàn tiền nằm ở hai giao dịch.

##### 2.1.1 Phân bổ chứng từ và ngày tiền về (`allocate_payment_entries`, `:177`)

Với mỗi dòng bảng con chưa phân bổ: lấy các dòng sổ cái ngân hàng của chứng từ (`get_clearance_details`, `:424`; `get_related_bank_gl_entries`, `:485`), trừ số đã phân bổ ở **giao dịch khác** (`get_total_allocated_amount`, `:520`),
được số còn phân bổ được (`allocable`). Dòng bảng con không được phân bổ quá `allocable`. Chứng từ được đánh dấu ngày tiền về (`should_clear`, ngày = lớn hơn của ngày giao dịch và ngày giao dịch phân bổ gần nhất)
**chỉ khi mọi dòng sổ ngân hàng của chứng từ đã được phân bổ hết**: `clear_linked_payment_entry` (`:259`) ghi `clearance_date` lên chứng từ (phiếu thu chi, phiếu kế toán, hoá đơn mua) hoặc lên dòng thanh toán của hoá đơn bán.
Một chứng từ có thể được ghép với nhiều giao dịch (gộp hoặc tách), nên ngày tiền về đợi đến khi **số đã ghép của mọi giao dịch cộng lại** đủ số trên sổ.

##### 2.1.2 Tự đặt đối tượng (`auto_match_party.py`)

Chỉ chạy khi cài đặt `enable_party_matching` bật ([khai-bao.md](khai-bao.md): cài đặt kế toán). Thứ tự loại đối tượng: tiền vào thì Customer, Supplier, Employee; ngược lại Supplier, Employee, Customer (`:170-175`). Bước 1: khớp **số tài khoản hoặc IBAN**
trong sao kê (`bank_party_account_number`, `bank_party_iban`) với tài khoản ngân hàng của đối tượng (`:51-88`). Bước 2: nếu bật `enable_fuzzy_matching` thì so tên và diễn giải bằng `rapidfuzz.token_set_ratio`,
ngưỡng 80 (`CUTOFF = 80`, `:149`); khi điểm cao nhất bằng điểm cao thứ hai thì **bỏ**, vì không phân biệt được (`:162`). Employee thuộc phân hệ Nhân sự nên **Không làm** ở bước này; ERPNext dò Employee sau cùng, erp2 bỏ loại đó.
Khớp mờ cần một thư viện so chuỗi kiểu token-set (Node không có sẵn); việc build tự chọn gói hoặc viết hàm so (xem "Chỗ chưa chắc").

##### 2.1.3 Bỏ ghép (`unreconcile_transaction`, `:374`)

Nút "Unreconcile Transaction" (`bank_transaction.js`) gọi `unreconcile_transaction` (`:374`) rồi `unreconcile_transaction_entry` (`:404`): gỡ dòng bảng con, đặt lại trạng thái; chứng từ có `reconciliation_type = Voucher Created`
(do công cụ đối chiếu lập, mục 4) thì **bị huỷ luôn**, còn chứng từ ghép sẵn (`Matched`) chỉ bị bỏ ngày tiền về. Giao dịch quay về `Unreconciled`.

#### Bút toán sinh ra

Giao dịch ngân hàng **không ghi sổ**. Bút toán đến từ chứng từ được lập khi ghép (mục 4.3 đến 4.5).

#### Việc nền

Không có việc riêng; xem mục 7 cho việc chạy luật và việc tự đối chiếu.

#### Quyền

ERPNext (`bank_transaction.json`): System Manager và Accounts Manager: đọc, sửa, tạo, xoá, duyệt, huỷ, email, in, xuất, báo cáo, chia sẻ; Accounts User như vậy **trừ huỷ**. Không vai trò nào có `amend`.
Đề xuất erp2: quyền `doc.bankTransaction` (đọc, tạo, sửa, duyệt, xoá) cho vai trò kế toán, thêm hành động huỷ cho vai trò quản lý. Hành động ghép, lập chứng từ và bỏ ghép dùng đúng quyền này **và** quyền tạo chứng từ tương ứng
(`doc.paymentEntry`, `doc.journalEntry`) vì công cụ ghi chứng từ nhân danh người dùng (xem mục 4).

### 2.2 `bank_transaction_payments` — Chứng từ đã ghép (Bank Transaction Payments)

Bảng con của giao dịch ngân hàng, sửa được sau khi duyệt.

| fieldname             | Label ERPNext       | Nhãn tiếng Việt | Kiểu         | Options                   | Bắt buộc | Mặc định  | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                  | GĐ  |
| --------------------- | ------------------- | --------------- | ------------ | ------------------------- | -------- | --------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --- |
| `payment_document`    | Payment Document    | Loại chứng từ   | Link         | DocType                   | có       |           |                                       | chỉ 4 loại của hook `bank_reconciliation_doctypes` (`hooks.py:614`): Payment Entry, Journal Entry, Purchase Invoice, Sales Invoice | 2   |
| `payment_entry`       | Payment Entry       | Chứng từ        | Dynamic Link | payment_document          | có       |           |                                       | khoá chứng từ theo loại ở trên                                                                                                     | 2   |
| `allocated_amount`    | Allocated Amount    | Số tiền phân bổ | Currency     |                           | có       |           |                                       | không vượt số dòng sổ ngân hàng của chứng từ còn lại (`allocate_payment_entries`, `:177`)                                          | 2   |
| `clearance_date`      | Clearance Date      | Ngày tiền về    | Date         |                           |          |           | dep: eval:doc.docstatus==1            | không sao chép; chỉ đọc; chỉ hiện khi đã duyệt; ghi khi hết số chưa phân bổ của chứng từ                                           | 2   |
| `reconciliation_type` | Reconciliation Type | Kiểu đối chiếu  | Select       | Matched / Voucher Created |          | `Matched` |                                       | chỉ đọc; `Matched` (ghép chứng từ có sẵn) hay `Voucher Created` (chứng từ do công cụ lập; bỏ ghép thì huỷ chứng từ này, `:374`)    | 2   |

#### Luật kiểm và tính tự động

- Không trùng (`payment_document`, `payment_entry`) trong cùng giao dịch (`validate_duplicate_references`, `bank_transaction.py:67`).
- Tổng `allocated_amount` của các dòng là `allocated_amount` của giao dịch và không vượt `|withdrawal − deposit|`.
- `add_payment_entries` (`:156`) nối thêm dòng từ danh sách `{payment_doctype, payment_name, amount}`; dùng chung cho cả ghép tay và các hàm tạo chứng từ (mục 4).
- `reconciliation_type` mặc định `Matched`; `Voucher Created` khi dòng này do công cụ tự lập chứng từ.

#### Bút toán sinh ra, việc nền, quyền

Không có; theo giao dịch cha.

---

## 3. Nhập sao kê ngân hàng

### 3.1 Hai đường của ERPNext

ERPNext có **hai** đường nhập sao kê, cùng tồn tại trong bản mã này:

- **Đường cũ** `bank_statement_import` (17 trường): dựng trên **Data Import** của Frappe (đọc tệp, ánh xạ cột, xem trước, chạy nền). Hỗ trợ CSV, xlsx, Google Sheets và MT940 (đổi MT940 sang CSV trước).
- **Đường mới** `bank_statement_import_log` (19 trường, kèm `bank_statement_import_log_column_map` 4 trường): của trang `/banking/statement-importer`. Tự dò dòng tiêu đề, định dạng ngày và kiểu cột số tiền, đọc cả PDF,
  rồi ghi giao dịch và số dư cuối kỳ.

Cả hai cùng ghi `Bank Transaction`. Erp2 có **một** đường: dựng trên đường nhập Excel đã có (mục 3.3), làm đủ trường của cả hai doctype nhưng gộp bước đọc tệp.

### 3.2 `bank_statement_import` — Nhập sao kê ngân hàng (Bank Statement Import)

Màn hình nhập, GĐ2, không submit. ERPNext: `autoname = format:Bank Statement Import on {creation}`, theo dõi thay đổi. Quyền ERPNext: chỉ System Manager (đọc, sửa, tạo, xoá, email, in, xuất, báo cáo, chia sẻ).

| fieldname             | Label ERPNext             | Nhãn tiếng Việt         | Kiểu   | Options                                      | Bắt buộc | Mặc định             | `depends_on` / `mandatory_depends_on`        | Chỉ đọc / tự tính                                                                                                                                | GĐ                                         |
| --------------------- | ------------------------- | ----------------------- | ------ | -------------------------------------------- | -------- | -------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `company`             | Company                   | Công ty                 | Link   | Company                                      | có       |                      |                                              | đặt một lần; một công ty: giá trị cố định, ẩn                                                                                                    | 2                                          |
| `bank_account`        | Bank Account              | Tài khoản ngân hàng     | Link   | Bank Account                                 | có       |                      |                                              | đặt một lần                                                                                                                                      | 2                                          |
| `bank`                | Bank                      | Ngân hàng               | Link   | Bank                                         |          |                      | dep: eval:doc.bank_account                   | đặt một lần; chỉ đọc; lấy từ tài khoản ngân hàng; chọn ánh xạ cột (`Bank.bank_transaction_mapping`)                                              | 2                                          |
| `import_file`         | Import File               | Tệp sao kê              | Attach |                                              |          |                      | dep: eval:!doc.__islocal                     | CSV, xlsx hoặc MT940; erp2 chọn tệp ở bước 1 của đường nhập Excel (mục 3.3)                                                                      | 2                                          |
| `template_options`    | Template Options          | Tuỳ chọn mẫu            | Code   | JSON                                         |          |                      |                                              | chỉ đọc, ẩn; JSON do Data Import của Frappe giữ; erp2 giữ ánh xạ cột trong kế hoạch xem trước                                                    | 2                                          |
| `status`              | Status                    | Trạng thái              | Select | Pending / Success / Partial Success / Error  |          | `Pending`            |                                              | chỉ đọc, ẩn; Pending, Success, Partial Success, Error                                                                                            | 2                                          |
| `template_warnings`   | Template Warnings         | Cảnh báo mẫu            | Code   | JSON                                         |          |                      |                                              | ẩn; JSON cảnh báo của bản xem trước                                                                                                              | 2                                          |
| `show_failed_logs`    | Show Failed Logs          | Hiện dòng lỗi           | Check  |                                              |          | `0`                  |                                              | bật thì chỉ liệt kê dòng nhập lỗi                                                                                                                | 2                                          |
| `google_sheets_url`   | Import from Google Sheets | Nhập từ Google Sheets   | Data   |                                              |          |                      | dep: eval:!doc.__islocal && !doc.import_file | Không làm: cần tài khoản Google; erp2 chỉ nhận tệp tải lên                                                                                       | Không làm                                  |
| `reference_doctype`   | Document Type             | Loại chứng từ nhập      | Link   | DocType                                      | có       | `Bank Transaction`   |                                              | đặt một lần; ẩn, cố định `Bank Transaction`                                                                                                      | 2                                          |
| `import_type`         | Import Type               | Kiểu nhập               | Select | Insert New Records / Update Existing Records | có       | `Insert New Records` |                                              | đặt một lần; ẩn, cố định `Insert New Records`; `Update Existing Records` có trong danh sách chọn nhưng giao diện ngân hàng không dùng            | 2                                          |
| `submit_after_import` | Submit After Import       | Duyệt sau khi nhập      | Check  |                                              |          | `1`                  |                                              | đặt một lần; ẩn, cố định 1; giao dịch nhập xong thành đã duyệt                                                                                   | 2                                          |
| `mute_emails`         | Don't Send Emails         | Không gửi email         | Check  |                                              |          | `1`                  |                                              | đặt một lần; ẩn, cố định 1                                                                                                                       | 2                                          |
| `custom_delimiters`   | Custom delimiters         | Dấu phân cách tuỳ chọn  | Check  |                                              |          | `0`                  |                                              | chỉ với CSV                                                                                                                                      | 2                                          |
| `delimiter_options`   | Delimiter options         | Danh sách dấu phân cách | Data   |                                              |          | `,;\t\|`             | dep: custom_delimiters                       | mặc định `,;\t\\                                                                                                                                 | `; chỉ hiện khi bật dấu phân cách tuỳ chọn | 2   |
| `use_csv_sniffer`     | Use CSV Sniffer           | Dò dấu phân cách        | Check  |                                              |          | `0`                  |                                              | ẩn; Không làm: erp2 dò dấu bằng mã riêng                                                                                                         | Không làm                                  |
| `import_mt940_fromat` | Import MT940 Format       | Nhập định dạng MT940    | Check  |                                              |          | `0`                  |                                              | bật thì tệp đổi sang CSV trước (`convert_mt940_to_csv`, `:171`); tên trường của ERPNext viết sai chính tả `fromat`, erp2 đặt `importMt940Format` | 2                                          |

#### Luật kiểm và tính tự động

- `validate` (`bank_statement_import.py:57`): kiểm tệp (CSV, xlsx hoặc MT940), dựng bản xem trước. Đổi tệp thì làm lại xem trước.
- `start_import` (`:78`): xếp việc nền `start_import` (hàng "long", `timeout = 6000`, `job_id = bank_statement_import::<tên>`: **mỗi bản nhập một việc**, không chạy trùng).
- Việc nền `start_import` (`:285`): đọc từng dòng, mỗi dòng một **savepoint** (`bank_transaction_upload.py: create_bank_entries`): lỗi một dòng thì bỏ dòng đó, ghi log, chạy tiếp; xong thì đặt `status` là `Success`, `Partial Success` hoặc `Error`.
- `update_mapping_db` (`:322`): ghi ánh xạ cột đã dùng vào `Bank.bank_transaction_mapping` của ngân hàng của tài khoản; lần nhập sau tự dùng.
- `add_bank_account` (`:334`): khi tệp chứa tài khoản chưa có thì tạo `Bank Account` mới. Erp2: **Không làm** (tạo tài khoản ngân hàng là việc ở danh mục, có kiểm riêng); dòng với tài khoản lạ bị từ chối.
- MT940: `is_mt940_format` (`:266`) cần các thẻ `:20:`, `:25:`, `:28C:`, `:61:`; `preprocess_mt940_content` (`:115`) chuẩn hoá dòng; `convert_mt940_to_csv` (`:171`) ra cột `Date, Deposit, Withdrawal, Description, Reference Number, Bank Account, Currency`.
  Thư viện đọc MT940 (`mt940` của Python) không có sẵn cho Node; erp2 viết trình đọc thẻ `:61:` và `:86:` riêng (chuẩn SWIFT, đơn giản), xem "Chỗ chưa chắc".

### 3.3 Erp2 nối vào đường nhập Excel sẵn có như thế nào

Đường nhập Excel ([.agents/rules/import-export.md](../../../.agents/rules/import-export.md)) là một **khung nhiệm vụ**, không chỉ là bộ đọc `xlsx`: `ExcelService` (`server/excel/service.ts`) giữ nhiệm vụ trong `excelTasks`, bản xem trước
(trạng thái `previewed`, chưa ghi gì), bước xác nhận đánh số "lần nhập #N", việc nền `erp2/excel-task` trên jobs service, mỗi bản ghi một transaction, dòng nhớ trong `excelImportRecords`, hoàn tác một lần, thông báo vào Hộp thư và nhật ký kiểm toán.
Nhập sao kê **dùng nguyên khung đó**, khác ở hai chỗ:

1. **Bước đọc tệp** (xem trước) là bộ đọc sao kê riêng thay cho bộ đọc theo mẫu cột: dò dòng tiêu đề, dò định dạng ngày và kiểu số tiền, ánh xạ cột (mục 3.4), có thể cho người dùng sửa ánh xạ ngay ở bước xem trước.
2. **Bước ghi** gọi dịch vụ giao dịch ngân hàng (tạo rồi duyệt `bank_transaction`), không gọi `DocumentService` theo mẫu cột; vẫn **một giao dịch một transaction**, vẫn lưu `excelImportRecords`, nên **hoàn tác** của khung dùng được:
   giao dịch chưa ghép thì bị huỷ, giao dịch đã ghép thì bị bỏ qua kèm lý do (`EDITED_SINCE`).

Cách lưu từng trường của `bank_statement_import` ở erp2:

| Trường ERPNext                                                           | Ở erp2                                                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `company`                                                                | cố định, không lưu                                                                                                                          |
| `bank_account`, `bank`                                                   | tuỳ chọn của nhiệm vụ nhập (`excelTasks.options`), lấy từ ô chọn tài khoản ở bước 1                                                         |
| `import_file`                                                            | tệp tải lên của khung, theo `receiveUpload` ([files.md](../../../.agents/rules/files.md)); giới hạn dung lượng và hàng theo `maxImportRows` |
| `template_options`, `template_warnings`                                  | kế hoạch xem trước của khung (lưu trong ổ đĩa), gồm ánh xạ cột đã dò và cảnh báo                                                            |
| `status`                                                                 | trạng thái của nhiệm vụ (`previewed`, đang chạy, xong, lỗi) cộng cờ "một phần" khi có dòng bị bỏ                                            |
| `show_failed_logs`                                                       | bộ lọc ở màn hình lịch sử nhập (dòng lỗi)                                                                                                   |
| `google_sheets_url`, `use_csv_sniffer`                                   | Không làm                                                                                                                                   |
| `reference_doctype`, `import_type`, `submit_after_import`, `mute_emails` | không lưu: luôn giao dịch ngân hàng, luôn thêm mới, luôn duyệt, luôn không gửi thư (ERPNext cũng cố định ẩn)                                |
| `custom_delimiters`, `delimiter_options`                                 | tuỳ chọn của bước đọc tệp CSV                                                                                                               |
| `import_mt940_fromat`                                                    | tự nhận bằng nội dung (có thẻ MT940) và cho người dùng bật tay                                                                              |

Hạn chế khác ERPNext: nhập Excel của erp2 chặn **cập nhật** bản ghi đã tồn tại ngoài nháp (`NOT_EDITABLE`), nên "Update Existing Records" không có nghĩa với giao dịch đã duyệt; **chỉ thêm mới**.
Chống nhập trùng thay bằng `check_for_conflicts` (mục 3.4) cộng khoá `transactionId` khi tệp có mã giao dịch.

### 3.4 `bank_statement_import_log` — Nhật ký nhập sao kê (Bank Statement Import Log)

Bản ghi kết quả của một lần nhập bằng trang nhập sao kê mới. ERPNext: `autoname = hash`, không submit. Quyền: System Manager (đọc, sửa, tạo, xoá, email, in, xuất, báo cáo, chia sẻ).
Erp2 giữ doctype này như bản ghi **kết quả dò và tổng kết** gắn với nhiệm vụ nhập (một dòng mỗi lần nhập), để màn lịch sử hiện đúng các số ERPNext hiện.

| fieldname                             | Label ERPNext                       | Nhãn tiếng Việt           | Kiểu     | Options                                                                                                                                                                                                                                                                               | Bắt buộc | Mặc định      | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                              | GĐ        |
| ------------------------------------- | ----------------------------------- | ------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------- | --------- |
| `bank_account`                        | Bank Account                        | Tài khoản ngân hàng       | Link     | Bank Account                                                                                                                                                                                                                                                                          | có       |               |                                       | chỉ chọn tài khoản công ty (`link_filters`)                                                    | 2         |
| `number_of_transactions`              | Number of Transactions              | Số giao dịch              | Int      |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc                                                                                        | 2         |
| `closing_balance`                     | Closing Balance                     | Số dư cuối kỳ theo sao kê | Currency | currency                                                                                                                                                                                                                                                                              |          |               |                                       | ghi vào `bank_account_balance` khi nhập xong (`_set_closing_balance_as_per_statement`, `:225`) | 2         |
| `start_date`                          | Start Date                          | Từ ngày                   | Date     |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc; ngày sớm nhất của giao dịch trong tệp                                                 | 2         |
| `end_date`                            | End Date                            | Đến ngày                  | Date     |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc; ngày muộn nhất                                                                        | 2         |
| `file`                                | File                                | Tệp                       | Attach   |                                                                                                                                                                                                                                                                                       | có       |               |                                       | bắt buộc; xlsx, csv hoặc pdf                                                                   | 2         |
| `detected_date_format`                | Detected Date Format                | Định dạng ngày dò được    | Data     |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc                                                                                        | 2         |
| `detected_amount_format`              | Detected Amount Format              | Định dạng số tiền dò được | Select   | Separate columns for withdrawal and deposit / Amount column has "CR"/"DR" values / Amount column has positive/negative values / Transaction type column has "CR"/"DR" values / Transaction type column has "Deposit"/"Withdrawal" values / Transaction type column has "C"/"D" values |          |               |                                       | chỉ đọc; 6 kiểu cột số tiền (`compute_final_transactions`, `:822`)                             | 2         |
| `detected_header_index`               | Detected Header Index               | Dòng tiêu đề              | Int      |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc; `detect_header_row` (`:627`)                                                          | 2         |
| `detected_transaction_starting_index` | Detected Transaction Starting Index | Dòng giao dịch đầu        | Int      |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc                                                                                        | 2         |
| `detected_transaction_ending_index`   | Detected Transaction Ending Index   | Dòng giao dịch cuối       | Int      |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc                                                                                        | 2         |
| `column_mapping`                      | Column Mapping                      | Ánh xạ cột                | Table    | Bank Statement Import Log Column Map                                                                                                                                                                                                                                                  |          |               |                                       | bảng con; người dùng sửa được ở bước xem trước                                                 | 2         |
| `pdf_tables`                          | PDF Tables                          | Bảng trích từ PDF         | JSON     |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc; JSON; Không làm: erp2 không đọc PDF sao kê (mục 3.4)                                  | Không làm |
| `status`                              | Status                              | Trạng thái                | Select   | Not Started / Completed                                                                                                                                                                                                                                                               |          | `Not Started` |                                       | chỉ đọc; `Not Started` hay `Completed` (`insert_transactions`, `:488`)                         | 2         |
| `currency`                            | Currency                            | Tiền tệ                   | Link     | Currency                                                                                                                                                                                                                                                                              |          |               |                                       | chỉ đọc; tiền tệ tài khoản                                                                     | 2         |
| `total_debits`                        | Total Debits                        | Tổng ghi nợ               | Currency | currency                                                                                                                                                                                                                                                                              |          |               |                                       | chỉ đọc; tổng tiền ra                                                                          | 2         |
| `total_credits`                       | Total Credits                       | Tổng ghi có               | Currency | currency                                                                                                                                                                                                                                                                              |          |               |                                       | chỉ đọc; tổng tiền vào                                                                         | 2         |
| `total_debit_transactions`            | Total Debit Transactions            | Số giao dịch tiền ra      | Int      |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc                                                                                        | 2         |
| `total_credit_transactions`           | Total Credit Transactions           | Số giao dịch tiền vào     | Int      |                                                                                                                                                                                                                                                                                       |          |               |                                       | chỉ đọc                                                                                        | 2         |

#### 3.4.1 `bank_statement_import_log_column_map` — Ánh xạ cột (Bank Statement Import Log Column Map)

Bảng con của nhật ký nhập sao kê: mỗi cột trong tệp một dòng.

| fieldname     | Label ERPNext | Nhãn tiếng Việt | Kiểu   | Options                                                                                                                                                                                                               | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                                                                                   | GĐ  |
| ------------- | ------------- | --------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `header_text` | Header Text   | Tiêu đề cột     | Data   |                                                                                                                                                                                                                       | có       |          |                                       | chữ ở dòng tiêu đề của tệp                                                                                                                                                                                          | 2   |
| `maps_to`     | Maps To       | Ánh xạ tới      | Select | Do not import / Date / Withdrawal / Deposit / Amount / Description / Reference / Transaction Type / Debit/Credit / Balance / Included Fee / Excluded Fee / Party Name/Account Holder / Party Account No. / Party IBAN | có       |          |                                       | 15 giá trị: Do not import, Date, Withdrawal, Deposit, Amount, Description, Reference, Transaction Type, Debit/Credit, Balance, Included Fee, Excluded Fee, Party Name/Account Holder, Party Account No., Party IBAN | 2   |
| `index`       | Index         | Vị trí cột      | Int    |                                                                                                                                                                                                                       | có       |          |                                       | thứ tự cột trong tệp                                                                                                                                                                                                | 2   |
| `variable`    | Variable      | Biến            | Data   |                                                                                                                                                                                                                       |          |          |                                       | tên biến cho cột (ví dụ chỉ số cột CR/DR)                                                                                                                                                                           | 2   |

#### Luật kiểm và tính tự động

- `validate` (`bank_statement_import_log.py:75`): người dùng phải có quyền ghi, tạo, duyệt trên `Bank Transaction`; tài khoản phải là tài khoản **của công ty** và chưa tắt.
- **Dò dòng tiêu đề** `detect_header_row` (`:627`) và **ánh xạ cột** `detect_column_mapping` (`:649`) theo `STANDARD_VARIABLES` (`:589`: các từ khoá như "Date", "Debit", "Credit", "Balance" kèm bản dịch);
  không đủ thì `guess_column_mapping_by_content` (`:685`) đoán theo nội dung ô. `maps_to` có 15 giá trị (bảng trên); người dùng sửa được (`update_column_mapping`, `set_header_index`).
- `extract_transaction_rows` (`:749`): một dòng là giao dịch khi có **ngày hợp lệ và có số tiền**; dòng tiêu đề lặp giữa tệp, dòng tổng, dòng trống bị bỏ.
- `compute_final_transactions` (`:822`) theo `detected_amount_format`, sáu kiểu:
  1. hai cột riêng tiền ra, tiền vào; 2. một cột số tiền kèm "CR" hoặc "DR"; 3. một cột số tiền dương âm;
  2. cột loại giao dịch có "CR" hoặc "DR"; 5. cột loại giao dịch có "Deposit" hoặc "Withdrawal"; 6. cột loại giao dịch có "C" hoặc "D".
     Số được đọc bằng `get_float_amount` (`:1065`) (dấu `.` và `,` theo định dạng dò được) và dấu CR hoặc DR bằng `get_amount_cr_dr_marker` (`:1095`).
- `get_file_properties` (`:1125`) dò `detected_date_format` từ vài dòng đầu.
- **Chống trùng** `check_for_conflicts` (`:1397`): nếu tài khoản đã có giao dịch đã duyệt trong khoảng `start_date` đến `end_date` của tệp thì cảnh báo trước khi chạy, hiện số giao dịch trùng khoảng.
- `insert_transactions` (`:488`): mỗi giao dịch tạo rồi **duyệt** với trạng thái `Unreconciled`; sau đó `_set_closing_balance_as_per_statement` (`bank_account/bank_account.py:225`) ghi `closing_balance` vào `bank_account_balance` theo `end_date`
  (mục 8); rồi `run_rule_evaluation` (xếp việc nền chạy luật cho **mọi** giao dịch chưa đánh giá, không chỉ các giao dịch vừa nhập, mục 7.1); cuối cùng đặt `status = Completed`. Tiến độ gửi qua sự kiện `bank-rec-statement-import-progress` (erp2 dùng thanh tiến độ của khung Excel).
- **PDF** (`extract_pdf_tables`, `:950`; `render_pdf_pages`, `:1044`; `should_include_table`, `:923`; `reextract_pdf_table`, `set_pdf_table_header`, `update_pdf_tables`): đọc bảng bằng `pdfplumber`, **không OCR**;
  mật khẩu lấy từ `Bank Account.statement_password`. **Không làm** ở erp2: dự án chưa có thư viện đọc bảng từ PDF, và không có cách nào tương đương `pdfplumber` mà không thêm gói mới (xem "Chỗ chưa chắc").
  Cột `pdf_tables` Không làm. Bộ đọc sao kê PDF thêm sau, vào đúng chỗ này, mà không đổi bảng.

#### Bút toán sinh ra

Không có; các giao dịch ghi ra không ghi sổ.

#### Việc nền

Nhập là **nhiệm vụ nền** của khung Excel (job `erp2/excel-task`), hàng chờ chung của mọi tiến trình máy chủ, **chạy lại an toàn** (dòng đã nhớ thì bỏ qua), mỗi vòng gọi `tick` như quy tắc của khung. Không cần lịch riêng.

#### Quyền

ERPNext: System Manager. Đề xuất erp2: `doc.bankTransaction` (tạo, duyệt) **và** hành động `import` của khung nhập Excel cho loại `bankTransaction`; xem ([permissions.md](../permissions.md)) cho mô hình `import`.

---

## 4. Công cụ đối chiếu ngân hàng (`bank_reconciliation_tool`)

### 4.1 `bank_reconciliation_tool` — Đối chiếu ngân hàng (Bank Reconciliation Tool)

Doctype đơn (không có bản ghi): màn hình **hai cột**. Bên trái là các giao dịch ngân hàng chưa phân bổ hết, bên phải là chứng từ gợi ý để ghép (`get_linked_payments`). ERPNext 2026 thay màn Frappe cũ bằng trang `/banking`
(SPA trong `public/banking/`), nhưng các hàm whitelist của doctype vẫn là giao diện lập trình duy nhất; erp2 làm màn của mình trên cùng các hàm. Quyền ERPNext: chỉ System Manager (đọc, sửa, tạo, xoá, email, in, chia sẻ); hàm whitelist còn kiểm quyền ghi trên `Bank Transaction` (`:60`, `_refuse()`).

| fieldname                        | Label ERPNext            | Nhãn tiếng Việt           | Kiểu     | Options          | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`                        | Chỉ đọc / tự tính                                                                                             | GĐ  |
| -------------------------------- | ------------------------ | ------------------------- | -------- | ---------------- | -------- | -------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --- |
| `company`                        | Company                  | Công ty                   | Link     | Company          |          |          |                                                              | một công ty: giá trị cố định, ẩn                                                                              | 2   |
| `bank_account`                   | Bank Account             | Tài khoản ngân hàng       | Link     | Bank Account     |          |          |                                                              | đây là doctype đơn (không có bản ghi); erp2 lưu lựa chọn theo người dùng trên màn hình, không có bảng         | 2   |
| `bank_statement_from_date`       | From Date                | Từ ngày                   | Date     |                  |          |          | dep: eval: doc.bank_account && !doc.filter_by_reference_date | chỉ hiện khi đã chọn tài khoản và không lọc theo ngày tham chiếu                                              | 2   |
| `bank_statement_to_date`         | To Date                  | Đến ngày                  | Date     |                  |          |          | dep: eval: doc.bank_account && !doc.filter_by_reference_date | như trên                                                                                                      | 2   |
| `account_opening_balance`        | Account Opening Balance  | Số dư đầu kỳ tài khoản    | Currency | account_currency |          |          | dep: eval: doc.bank_statement_from_date                      | chỉ đọc; `get_account_opening_balance` (`:134`): số dư sổ cái trước ngày bắt đầu                              | 2   |
| `bank_statement_closing_balance` | Closing Balance          | Số dư cuối kỳ theo sao kê | Currency | account_currency |          |          | dep: eval: doc.bank_statement_to_date                        | người dùng nhập; đọc sẵn từ `bank_account_balance` theo ngày (`get_closing_balance_as_per_statement`, `:197`) | 2   |
| `from_reference_date`            | From Reference Date      | Từ ngày tham chiếu        | Date     |                  |          |          | dep: eval:doc.filter_by_reference_date                       | chỉ hiện khi lọc theo ngày tham chiếu (ngày séc)                                                              | 2   |
| `to_reference_date`              | To Reference Date        | Đến ngày tham chiếu       | Date     |                  |          |          | dep: eval:doc.filter_by_reference_date                       | như trên                                                                                                      | 2   |
| `filter_by_reference_date`       | Filter by Reference Date | Lọc theo ngày tham chiếu  | Check    |                  |          | `0`      |                                                              | đổi khoảng lọc chứng từ gợi ý từ ngày ghi sổ sang ngày tham chiếu                                             | 2   |
| `account_currency`               | Account Currency         | Tiền tệ tài khoản         | Link     | Currency         |          |          |                                                              | ẩn; chỉ để định dạng số                                                                                       | 2   |

#### Luật kiểm và tính tự động (các hàm whitelist, `bank_reconciliation_tool.py`)

Các hàm dưới đây thành **API** của erp2 (đề xuất đường dẫn `/api/accounting/bank/…`), mỗi hàm một route, kiểm quyền và `Idempotency-Key` như mọi ghi khác ([architecture.md](../../../.agents/rules/architecture.md), mục 5).

| Hàm ERPNext                               | Dòng                      | Việc                                                                                                          | Route đề xuất                               |
| ----------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `get_bank_transactions`                   | `:60`                     | liệt kê giao dịch `Unreconciled` đã duyệt của tài khoản trong khoảng ngày; lọc theo ngày hoặc ngày tham chiếu | `GET /transactions`                         |
| `get_account_balance`                     | `:105`                    | số dư sổ cái đến ngày                                                                                         | `GET /balance`                              |
| `get_account_opening_balance`             | `:134`                    | số dư sổ cái ngay trước ngày bắt đầu                                                                          | `GET /balance` (cùng route)                 |
| `update_bank_transaction`                 | `:142`                    | sửa `reference_number`, `party_type`, `party`                                                                 | `PATCH /transactions/:id`                   |
| `get_linked_payments`                     | `:1266`                   | gợi ý chứng từ để ghép (mục 4.2)                                                                              | `GET /transactions/:id/suggestions`         |
| `reconcile_vouchers`                      | `:1227`                   | ghép giao dịch với danh sách chứng từ (mục 4.2)                                                               | `POST /transactions/:id/reconcile`          |
| `create_payment_entry_bts`                | `:338`                    | lập phiếu thu hoặc chi từ giao dịch rồi ghép (mục 4.4)                                                        | `POST /transactions/:id/payment`            |
| `create_journal_entry_bts`                | `:172`                    | lập phiếu kế toán hai dòng từ giao dịch rồi ghép (mục 4.3)                                                    | `POST /transactions/:id/journal`            |
| `create_bank_entry_and_reconcile`         | `:772`                    | lập phiếu kế toán (loại Bank Entry hoặc Credit Card Entry) từ **danh sách dòng cho sẵn** rồi ghép (mục 4.6)   | `POST /transactions/:id/bank-entry`         |
| `create_bulk_bank_entry_and_reconcile`    | `:673`                    | phiếu hai dòng cho nhiều giao dịch với một tài khoản đối ứng                                                  | `POST /transactions/bulk-bank-entry`        |
| `create_payment_entry_and_reconcile`      | `:980`                    | lưu, duyệt và ghép một phiếu thanh toán **đã dựng sẵn** (mục 4.6)                                             | `POST /transactions/:id/payment-entry`      |
| `create_bulk_payment_entry_and_reconcile` | `:878`                    | phiếu thu chi cho nhiều giao dịch với cùng một đối tượng và tài khoản                                         | `POST /transactions/bulk-payment`           |
| `create_internal_transfer`                | `:570`                    | lập phiếu chuyển tiền nội bộ giữa hai tài khoản ngân hàng (mục 4.5)                                           | `POST /transactions/:id/transfer`           |
| `create_bulk_internal_transfer`           | `:520`                    | như trên cho nhiều cặp                                                                                        | `POST /transactions/bulk-transfer`          |
| `search_for_transfer_transaction`         | `:1049`                   | tìm giao dịch đối ứng cho chuyển nội bộ                                                                       | `GET /transactions/:id/transfer-candidates` |
| `auto_reconcile_vouchers`                 | `:1108`                   | tự ghép theo `reference_no` trùng (mục 7.2)                                                                   | `POST /auto-reconcile`                      |
| `get_older_unreconciled_transactions`     | `:425`                    | giao dịch cũ chưa đối chiếu, để nhắc                                                                          | `GET /older-unreconciled`                   |
| `update_clearance_date`                   | `:458`                    | ghi ngày tiền về cho chứng từ đã ghép                                                                         | trong `reconcile`                           |
| `clear_clearing_date`                     | `:495`                    | xoá ngày tiền về                                                                                              | trong `unreconcile`                         |
| `unreconcile_transaction`                 | `bank_transaction.py:374` | bỏ ghép (mục 2.1.3)                                                                                           | `POST /transactions/:id/unreconcile`        |

### 4.2 Gợi ý chứng từ (`get_linked_payments`, `:1266`) và luật xếp hạng

`get_linked_payments(bank_transaction_name, document_types, from_date, to_date, filter_by_reference_date, from_reference_date, to_reference_date)` (`:1266`) chạy `_get_linked_payments` (`:1297`): với **mỗi loại chứng từ** được chọn trong bốn loại,
chạy truy vấn tương ứng (`get_queries`, `:1415`; `get_matching_queries`, `:1455`), trừ đi số đã phân bổ ở giao dịch khác (`subtract_allocations`, `:1344`), tính **hạng** (`check_matching`, `:1369`), rồi sắp theo `rank` **giảm dần**.

**Luật xếp hạng.** Mỗi loại cộng một điểm nền 1 rồi cộng thêm 1 cho từng điều kiện trùng; **tập điều kiện khác nhau theo loại** (cột "Cách tính hạng" dưới đây). Hạng chỉ dùng để **sắp xếp** (`rank` giảm dần,
`check_matching`, `:1369`; sắp ổn định nên cùng hạng giữ thứ tự loại rồi thứ tự truy vấn): mọi chứng từ qua điều kiện lọc đều hiện, không bị loại theo hạng. Hạng cao nhất là 4 với phiếu thanh toán, 3 với phiếu kế toán và hoá đơn mua, 4 với hoá đơn bán, 5 với giao dịch ngân hàng khác.

**Hai chế độ số tiền.** Danh sách `document_types` có thể chứa giá trị đặc biệt `exact_match`: khi có, chứng từ phải có số tiền **bằng đúng** `unallocated_amount` của giao dịch; khi không có, mọi chứng từ có số tiền `> 0` đều hiện (để ghép một phần, tách, gộp).
Cờ `frappe.flags.auto_reconcile_vouchers` (đặt khi tự đối chiếu, mục 7.2) thêm điều kiện `reference_no` của chứng từ **trùng đúng** `reference_number` của giao dịch, cho phiếu thanh toán, phiếu kế toán và hoá đơn bán.

**Điều kiện chung của bốn loại chứng từ:** đã duyệt (`docstatus = 1`), **chưa có `clearance_date`**, và đúng tài khoản sổ cái ngân hàng của giao dịch. Chỉ **phiếu thanh toán và phiếu kế toán** có lọc theo **khoảng ngày** (ngày hạch toán, hoặc ngày tham chiếu `reference_date` / `cheque_date` khi `filter_by_reference_date`);
hoá đơn mua, hoá đơn bán và giao dịch ngân hàng khác **không lọc theo ngày**.

| Loại                         | Hàm                     | Dòng    | Số tiền so sánh                                                                                                                              | Cách tính hạng (điểm nền 1, cộng thêm)                                                                    | Điều kiện riêng                                                                                                                                                                                    |
| ---------------------------- | ----------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phiếu thanh toán             | `get_pe_matching_query` | `:1559` | `received_amount_after_tax` nếu giao dịch là tiền vào, `paid_amount_after_tax` nếu tiền ra                                                   | `reference_no` trùng, số tiền bằng, đối tượng trùng (cả loại và mã, và đối tượng không rỗng)              | `payment_type` là Receive (tiền vào) hoặc Pay (tiền ra) **hoặc Internal Transfer**; `paid_to` (tiền vào) hay `paid_from` (tiền ra) là tài khoản ngân hàng                                          |
| Phiếu kế toán                | `get_je_matching_query` | `:1623` | tổng `credit_in_account_currency` của các dòng đúng tài khoản ngân hàng (giao dịch tiền ra) hoặc tổng `debit_in_account_currency` (tiền vào) | `cheque_no` trùng, số tiền bằng (**không có điểm đối tượng**)                                             | không phải `Opening Entry`; gộp theo phiếu; tổng `> 0`                                                                                                                                             |
| Hoá đơn bán, dòng thanh toán | `get_si_matching_query` | `:1692` | `amount` của dòng                                                                                                                            | `reference_no` của dòng trùng, khách trùng, số tiền bằng                                                  | chỉ khi giao dịch là **tiền vào**; tiền tệ hoá đơn bằng tiền tệ tài khoản ngân hàng; **Không làm** (POS)                                                                                           |
| Hoá đơn mua đã trả ngay      | `get_pi_matching_query` | `:1736` | `paid_amount`                                                                                                                                | nhà cung cấp trùng, số tiền bằng (**không có điểm tham chiếu**, hoá đơn không có số tham chiếu ngân hàng) | chỉ khi giao dịch là **tiền ra**; `is_paid = 1`, `cash_bank_account` là tài khoản; tiền tệ như trên                                                                                                |
| Giao dịch ngân hàng khác     | `get_bt_matching_query` | `:1515` | `deposit` nếu giao dịch này là tiền ra, ngược lại `withdrawal`                                                                               | `reference_number` trùng, số tiền bằng `unallocated_amount`, `unallocated_amount` trùng, đối tượng trùng  | **cùng** tài khoản ngân hàng; đã duyệt; trạng thái khác `Reconciled`; khác chính nó. Giao dịch ngược dấu **cùng tài khoản** (khoản hoàn tiền), khác với chuyển nội bộ giữa hai tài khoản (mục 4.5) |

**Ghép (`reconcile_vouchers`, `:1227`, `_reconcile_vouchers`, `:1251`).** Nhận danh sách `{payment_doctype, payment_name, amount}`; quyền ghi trên giao dịch và đọc trên từng chứng từ (`get_writable_linked_vouchers`, `:1191`).
Gọi lần lượt `add_payment_entries`, `validate_duplicate_references`, `allocate_payment_entries`, `update_allocated_amount`, `set_status`, rồi lưu (mục 2.1). Cho phép ghép **nhiều chứng từ với một giao dịch** (tách) hoặc **nhiều giao dịch với một chứng từ** (gộp), vì phân bổ tính theo số.

### 4.3 Lập phiếu kế toán từ giao dịch (`create_journal_entry_bts`, `:172`)

Nhận `reference_number, reference_date, posting_date, entry_type, second_account, mode_of_payment, party_type, party, allow_edit`. Lập một phiếu **hai dòng**: dòng `second_account` đối ứng và dòng tài khoản sổ cái ngân hàng của giao dịch
(`bank_account` được ghi vào dòng ngân hàng). Nợ Có theo chiều tiền: **tiền vào** thì Nợ tài khoản ngân hàng, Có tài khoản đối ứng; **tiền ra** thì ngược lại. Tài khoản đối ứng là phải thu hoặc phải trả thì **bắt buộc có đối tượng**
(`:203`). Nhánh nhiều tiền tệ (`multi_currency`) khi tiền tệ giao dịch, tiền tệ tài khoản ngân hàng hoặc tiền tệ tài khoản đối ứng khác tiền tệ công ty: quy đổi theo tỷ giá ngày hạch toán; erp2 một tiền tệ ở GĐ2 nên chưa có nhánh này, cột `exchange_rate` giữ ở GĐ3 (B17).
Bộ phận lấy mặc định của công ty cho cả hai dòng. `allow_edit` thì trả phiếu **chưa lưu** cho màn hình sửa tay; ngược lại lưu, **duyệt**, rồi ghép với `reconciliation_type = Voucher Created` (`:316-334`, qua `_reconcile_vouchers`, `:1251`).

**Ví dụ.** Tiền ra 55 000 phí dịch vụ ngân hàng ngày 05/03; tài khoản sổ cái ngân hàng `1121`; tài khoản đối ứng `6427` (chi phí dịch vụ ngân hàng); loại phiếu Bank Entry:

| Dòng | Tài khoản                                         |     Nợ |     Có |
| ---- | ------------------------------------------------- | -----: | -----: |
| 1    | 6427 Chi phí dịch vụ ngân hàng (đối ứng)          | 55 000 |        |
| 2    | 1121 Tiền gửi ngân hàng (tài khoản của giao dịch) |        | 55 000 |

Phiếu duyệt xong thì giao dịch có một dòng ghép `Journal Entry` 55 000 `Voucher Created`; số chưa phân bổ 0; trạng thái `Reconciled`; phiếu nhận `clearance_date = 05/03`.

### 4.4 Lập phiếu thu hoặc chi từ giao dịch (`create_payment_entry_bts`, `:338`)

Nhận `reference_number, reference_date, party_type, party, posting_date, mode_of_payment, project, cost_center, company_bank_account, allow_edit`. `payment_type = Receive` khi `deposit > 0`, ngược lại `Pay`.
Tài khoản đối tượng lấy từ `get_party_account` theo loại và đối tượng; số tiền là `unallocated_amount` (không phải toàn bộ giao dịch: nếu đã ghép một phần thì phiếu mới chỉ bù phần còn lại).
Phiếu **không gắn hoá đơn**: ghi nhận khoản thu hoặc chi chưa phân bổ (tạm ứng của đối tượng), người dùng đối trừ với hoá đơn sau ([so-va-thanh-toan.md](so-va-thanh-toan.md), đối trừ). Lưu, duyệt, ghép `Voucher Created` như trên.

**Ví dụ.** Giao dịch tiền vào 12 000 000 ngày 10/03 từ khách A, số tham chiếu "CK0310":

| Dòng sổ | Tài khoản                         |         Nợ |         Có |
| ------- | --------------------------------- | ---------: | ---------: |
| 1       | 1121 Tiền gửi ngân hàng           | 12 000 000 |            |
| 2       | 131 Phải thu khách hàng (khách A) |            | 12 000 000 |

Phiếu thu `reference_no = CK0310`; phiếu thu nhận `clearance_date = 10/03` khi ghép xong; số tiền này là tạm ứng của A chờ đối trừ.

### 4.5 Chuyển tiền nội bộ (`create_internal_transfer`, `:570`, `search_for_transfer_transaction`, `:1049`)

Một khoản chuyển giữa hai tài khoản ngân hàng của công ty hiện **hai giao dịch** (một ra, một vào, cùng số tiền). `search_for_transfer_transaction` tìm giao dịch đối ứng: **đúng một** giao dịch `Unreconciled`, cùng số tiền, ngược chiều,
khác tài khoản, trong khoảng `transfer_match_days` ngày (cài đặt, mặc định 3; [khai-bao.md](khai-bao.md)). Có đúng một thì đề xuất; không có hoặc nhiều hơn một thì không đề xuất, người dùng chọn tay.
`create_internal_transfer` (`:570`) lập một phiếu thanh toán loại **Internal Transfer** với số tiền bằng `unallocated_amount` của giao dịch đang xử lý (tỷ giá mục tiêu 1; ERPNext ghi `TODO` cho nhiều tiền tệ): giao dịch là tiền ra thì `paid_from` là tài khoản
sổ cái của giao dịch và `paid_to` là tài khoản đối diện; tiền vào thì ngược lại. Phiếu được lưu, duyệt, ghép với giao dịch ấy (`Voucher Created`), rồi nếu có `mirror_transaction_name` thì **ghép giao dịch đối ứng vào cùng phiếu** (`Matched`).
Bản hàng loạt `create_bulk_internal_transfer` (`:520`) nhận danh sách giao dịch **cùng một tài khoản đối diện** (`bank_account`) và lập từng phiếu, số tham chiếu là `reference_number` (hoặc mô tả, cắt 140 ký tự).

**Ví dụ.** Giao dịch A: tiền ra 5 000 000 ngày 12/03 ở `1121`; giao dịch B: tiền vào 5 000 000 ngày 13/03 ở `1122`. Phiếu Internal Transfer: Nợ `1122` 5 000 000, Có `1121` 5 000 000, ngày hạch toán 12/03, ghép với A (`Voucher Created`) rồi với B (`Matched`).
Phiếu có một `clearance_date`, ghi khi cả hai dòng sổ ngân hàng của phiếu đã được phân bổ hết (sau lần ghép B): 13/03, là ngày lớn hơn của hai giao dịch.

### 4.6 Lập chứng từ từ danh sách dòng, và hàng loạt

Bốn hàm này **không đọc luật**: máy chủ nhận dòng đã dựng sẵn, còn việc tính dòng từ luật (mục 7.1) làm ở giao diện `/banking` (mã đã đóng gói, không đọc được; xem "Chỗ chưa chắc").

- `create_bank_entry_and_reconcile` (`:772`): nhận `entries` (mỗi dòng: tài khoản, nợ, có, đối tượng, ghi chú, bộ phận…), `voucher_type` (mặc định Bank Entry), `cheque_no`, `cheque_date`, `posting_date`, `user_remark`, `dimensions`.
  Mỗi dòng thuộc tài khoản lãi lỗ (`report_type = Profit and Loss`) mà không có bộ phận thì được **bộ phận mặc định của công ty** (`:830`). Lưu, duyệt, ghép `Voucher Created` với số tiền bằng tiền vào hoặc tiền ra của giao dịch.
- `create_bulk_bank_entry_and_reconcile` (`:673`): với từng giao dịch dựng **hai dòng**: dòng tài khoản ngân hàng (tiền ra thì Có, tiền vào thì Nợ) và dòng tài khoản đối ứng `account` ngược chiều, số tiền là `unallocated_amount`; `cheque_no` là số tham chiếu (hoặc mô tả), cắt 140 ký tự;
  ngày hạch toán và ngày séc là ngày giao dịch; loại phiếu là `Credit Card Entry` khi tài khoản là thẻ tín dụng (`is_credit_card`, [khai-bao.md](khai-bao.md)), ngược lại `Bank Entry`.
- `create_payment_entry_and_reconcile` (`:980`): nhận một phiếu thanh toán đã dựng sẵn, `set_multi_currency_amounts` (`:1021`) đặt tỷ giá thật khi tiền tệ tài khoản ngân hàng khác tiền tệ đối tượng, lưu, duyệt, ghép.
- `create_bulk_payment_entry_and_reconcile` (`:878`): với từng giao dịch lập phiếu `Pay` (tiền ra) hoặc `Receive` (tiền vào) cho cùng `party_type`, `party`, `account`, `mode_of_payment`; số tiền `unallocated_amount`; ngày và số tham chiếu như trên.

Mọi bản hàng loạt lặp **mỗi giao dịch một transaction**, không có savepoint chung: giao dịch đã làm xong ở lần lặp trước **giữ nguyên** nếu một lần lặp sau lỗi, và hàm trả danh sách đã xử lý. Hàm `reconcile_vouchers` (`:1227`) còn cho phép ghép giao dịch này với một **giao dịch khác** (loại chứng từ `Bank Transaction`).

**Erp2.** Server làm luôn phần tính dòng từ luật: một hàm `buildEntriesFromRule(rule, transaction)` trả danh sách dòng (đã tính công thức), nút "Lập theo luật" ở màn đối chiếu gọi nó rồi gọi cùng hàm lập chứng từ. Bộ tính công thức **không** dùng `eval`: một trình phân tích biểu thức nhỏ chỉ hiểu token ở mục 7.1.
Đây là lệch có ghi (ERPNext làm ở trình duyệt): để một chỗ tính duy nhất, kiểm được bằng test.

### 4.7 Việc nền của công cụ

`auto_reconcile_vouchers` (`:1108`): hơn 10 giao dịch thì xếp việc nền hàng "long" lô 1 000; `start_auto_reconcile` (`:1151`) **chỉ ghép khi `reference_no` trùng** (cờ `frappe.flags.auto_reconcile_vouchers` đặt để
`get_linked_payments` bỏ qua bước xếp hạng). Erp2: chạy trên jobs service (mục 7.2). Phần còn lại của công cụ (lập chứng từ, ghép tay) chạy ngay trong yêu cầu.

#### Quyền

ERPNext: System Manager cho doctype, hàm whitelist kiểm quyền ghi giao dịch và quyền đọc các chứng từ. Đề xuất erp2: `doc.bankTransaction` (sửa) cho ghép; lập chứng từ cần thêm `doc.paymentEntry` hoặc `doc.journalEntry` (tạo, duyệt).

---

## 5. Ngày tiền về (`bank_clearance`)

### 5.1 `bank_clearance` — Công cụ ngày tiền về (Bank Clearance)

Doctype đơn: màn hình cũ, nhẹ hơn công cụ đối chiếu, cho người **không dùng giao dịch ngân hàng** (không nhập sao kê) nhập tay ngày ngân hàng xác nhận cho từng chứng từ. Không có bản ghi.

| fieldname                    | Label ERPNext              | Nhãn tiếng Việt           | Kiểu  | Options               | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                      | GĐ        |
| ---------------------------- | -------------------------- | ------------------------- | ----- | --------------------- | -------- | -------- | ------------------------------------- | -------------------------------------------------------------------------------------- | --------- |
| `account`                    | Account                    | Tài khoản                 | Link  | Account               | có       |          |                                       | bắt buộc; ERPNext lấy từ tài khoản ngân hàng                                           | 2         |
| `account_currency`           | Account Currency           | Tiền tệ tài khoản         | Link  | Currency              |          |          |                                       | ẩn                                                                                     | 2         |
| `from_date`                  | From Date                  | Từ ngày                   | Date  |                       | có       |          |                                       | bắt buộc                                                                               | 2         |
| `to_date`                    | To Date                    | Đến ngày                  | Date  |                       | có       |          |                                       | bắt buộc                                                                               | 2         |
| `bank_account`               | Bank Account               | Tài khoản ngân hàng       | Link  | Bank Account          |          |          |                                       | chọn thì điền tài khoản sổ cái                                                         | 2         |
| `include_reconciled_entries` | Include Reconciled Entries | Gồm chứng từ đã đối chiếu | Check |                       |          | `0`      |                                       | mặc định tắt: chỉ chứng từ chưa có ngày tiền về                                        | 2         |
| `include_pos_transactions`   | Include POS Transactions   | Gồm giao dịch POS         | Check |                       |          | `0`      |                                       | Không làm: erp2 không có POS; cột giữ ở giao diện cho đúng bảng nhưng không có dữ liệu | Không làm |
| `payment_entries`            | Payment Entries            | Chứng từ                  | Table | Bank Clearance Detail |          |          |                                       | bảng con; nút "Lấy chứng từ" điền vào (`get_payment_entries`, `:43`)                   | 2         |

#### Luật kiểm và tính tự động (`bank_clearance.py`)

- `get_payment_entries` (`:43`) gọi `get_payment_entries_for_bank_clearance` (`:256`): chứng từ **đã duyệt** có dòng sổ trên tài khoản đã chọn trong khoảng `from_date` đến `to_date` (theo ngày hạch toán):
  Journal Entry (không đầu kỳ), Payment Entry, Purchase Invoice `is_paid = 1`, và (POS) Sales Invoice. Mặc định chỉ lấy **chưa có `clearance_date`**; `include_reconciled_entries` lấy luôn cả đã có.
- `update_clearance_date` (`:98`): với mỗi dòng có ngày: ghi `clearance_date` lên chứng từ gốc bằng `db_set` (không qua lưu đầy đủ), ghi bình luận "Clearance date changed from X to Y via Bank Clearance Tool"; dòng bỏ trống thì xoá ngày.
- `validate_clearance_date` (`:184`) cho mỗi dòng: chứng từ phải **đã duyệt**; ngày tiền về **không trước** ngày hạch toán hoặc ngày séc (`cheque_date`); không đổi nếu chứng từ **đã được đối chiếu** với giao dịch ngân hàng (chỉ còn đổi ở công cụ đối chiếu, `has_clearance_date_changed`, `:242`).
- Chứng từ đã ghép với giao dịch ngân hàng thì ngày tiền về do `bank_transaction` điều khiển (mục 2.1.1); công cụ này chỉ dành cho chứng từ chưa ghép.
- Ngày tiền về **không chặn chứng từ khi sửa**: phiếu kế toán đặt `clearance_date = None` mỗi lần lưu (`journal_entry.py:158`), nên không sửa phiếu đã duyệt để giữ ngày.

#### 5.1.1 `bank_clearance_detail` — Chứng từ chờ ngày tiền về (Bank Clearance Detail)

Bảng con, mỗi dòng một chứng từ.

| fieldname          | Label ERPNext    | Nhãn tiếng Việt   | Kiểu         | Options          | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                          | GĐ  |
| ------------------ | ---------------- | ----------------- | ------------ | ---------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------ | --- |
| `payment_document` | Payment Document | Loại chứng từ     | Link         | DocType          |          |          |                                       | Journal Entry, Payment Entry, Purchase Invoice (`is_paid`), Sales Invoice (POS: Không làm) | 2   |
| `payment_entry`    | Payment Entry    | Chứng từ          | Dynamic Link | payment_document |          |          |                                       | khoá chứng từ theo loại                                                                    | 2   |
| `against_account`  | Against Account  | Tài khoản đối ứng | Data         |                  |          |          |                                       | chỉ đọc                                                                                    | 2   |
| `amount`           | Amount           | Số tiền           | Data         |                  |          |          |                                       | chỉ đọc; Data trong ERPNext, erp2 lưu số                                                   | 2   |
| `posting_date`     | Posting Date     | Ngày hạch toán    | Date         |                  |          |          |                                       | chỉ đọc                                                                                    | 2   |
| `cheque_number`    | Cheque Number    | Số séc            | Data         |                  |          |          |                                       | chỉ đọc; từ `cheque_no` hoặc `reference_no` của chứng từ                                   | 2   |
| `cheque_date`      | Cheque Date      | Ngày séc          | Date         |                  |          |          |                                       | chỉ đọc                                                                                    | 2   |
| `clearance_date`   | Clearance Date   | Ngày tiền về      | Date         |                  |          |          |                                       | người dùng nhập; bỏ trống = xoá ngày; kiểm ở `validate_clearance_date` (`:184`)            | 2   |

#### Bút toán sinh ra

Không có. Ngày tiền về là một cột trên chứng từ; không đổi bút toán.

#### Việc nền

Không có.

#### Quyền

ERPNext: chỉ vai trò **Accounts User** (đọc, sửa, tạo, chia sẻ; không xoá, không duyệt). Đề xuất erp2: hành động `clear` trên quyền `doc.paymentEntry`, `doc.journalEntry`, `doc.purchaseInvoice` (sửa ngày tiền về) hoặc một quyền `accounting.bankClearance`;
cho kế toán viên (không riêng quản lý).

---

## 6. Số dư theo sao kê, loại tài khoản ngân hàng

### 6.1 `bank_account_balance` — Số dư tài khoản ngân hàng theo sao kê (Bank Account Balance)

Màn hình nhập, GĐ2, không submit. Số dư **ghi trên sao kê** theo ngày, một dòng cho một tài khoản và một ngày. Nơi dùng: ô `bank_statement_closing_balance` của công cụ đối chiếu (`bank_account/bank_account.py:197` `get_closing_balance_as_per_statement`, chọn số dư
gần nhất **không sau** ngày chọn, trả `{balance, date}` hoặc `{0, null}`) và `_set_closing_balance_as_per_statement` (`bank_account.py:225`) khi nhập sao kê xong; ngoài ra là thông tin cho người đối chiếu so với số dư sổ cái.

| fieldname      | Label ERPNext | Nhãn tiếng Việt     | Kiểu     | Options      | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                             | GĐ  |
| -------------- | ------------- | ------------------- | -------- | ------------ | -------- | -------- | ------------------------------------- | --------------------------------------------- | --- |
| `bank_account` | Bank Account  | Tài khoản ngân hàng | Link     | Bank Account | có       |          |                                       | chỉ tài khoản công ty                         | 2   |
| `date`         | Date          | Ngày                | Date     |              | có       |          |                                       | duy nhất cùng tài khoản (`on_doctype_update`) | 2   |
| `balance`      | Balance       | Số dư               | Currency |              | có       |          |                                       | số dư theo sao kê                             | 2   |
| `company`      | Company       | Công ty             | Link     | Company      |          |          |                                       | một công ty: giá trị cố định, ẩn; chỉ đọc     | 2   |

#### Luật kiểm và tính tự động

- `validate` (`bank_account_balance.py`): `bank_account` phải là tài khoản **của công ty** (`is_company_account = 1`); đã có số dư cùng tài khoản cùng ngày thì chặn "A closing balance already exists…". Cũng có chỉ mục duy nhất (`bank_account`, `date`) (`on_doctype_update`).
- `set_closing_balance_as_per_statement` (`bank_account/bank_account.py:215`, cần quyền ghi trên tài khoản ngân hàng) và `_set_closing_balance_as_per_statement` (`:225`): đã có dòng cùng ngày thì **sửa số dư** của dòng đó, chưa có thì tạo.
- Không có bút toán. Không phụ thuộc số dư sổ cái.

#### Quyền

ERPNext: System Manager, Accounts User, Accounts Manager đọc, sửa, tạo, xoá; **Auditor** chỉ đọc, in, xuất. Đề xuất erp2: `doc.bankAccountBalance` (đọc, tạo, sửa, xoá) cho kế toán; kiểm toán chỉ đọc.

### 6.2 `bank_account_type` — Loại tài khoản ngân hàng (Bank Account Type)

Danh mục, không submit. ERPNext: `autoname = field:account_type`. Quyền: System Manager, Accounts Manager, Accounts User đọc, sửa, tạo, xoá.

| fieldname      | Label ERPNext | Nhãn tiếng Việt          | Kiểu | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính               | GĐ  |
| -------------- | ------------- | ------------------------ | ---- | ------- | -------- | -------- | ------------------------------------- | ------------------------------- | --- |
| `account_type` | Account Type  | Loại tài khoản ngân hàng | Data |         |          |          |                                       | tên bản ghi; duy nhất; danh mục | 2   |

Ghi chú: `bank_account.account_type` trỏ vào đây ([khai-bao.md](khai-bao.md)); không có bút toán, không có luật riêng. ERPNext **không** gieo dữ liệu mẫu cho danh mục này.

### 6.3 `bank_account_subtype` — Loại con tài khoản ngân hàng (Bank Account Subtype)

Danh mục, không submit. ERPNext: `autoname = field:account_subtype`. Quyền như `bank_account_type`.

| fieldname         | Label ERPNext   | Nhãn tiếng Việt              | Kiểu | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính               | GĐ  |
| ----------------- | --------------- | ---------------------------- | ---- | ------- | -------- | -------- | ------------------------------------- | ------------------------------- | --- |
| `account_subtype` | Account Subtype | Loại con tài khoản ngân hàng | Data |         |          |          |                                       | tên bản ghi; duy nhất; danh mục | 2   |

Ghi chú: như mục 6.2; `bank_account.account_subtype` trỏ vào đây. Hai danh mục đứng riêng nhau (không phân cấp giữa loại và loại con).

---

## 7. Luật tự khớp và việc tự đối chiếu

### 7.1 `bank_transaction_rule` — Luật giao dịch ngân hàng (Bank Transaction Rule)

Danh mục, không submit. ERPNext: `autoname = field:rule_name`. Luật **dò mô tả** một giao dịch chưa ghép để **gợi ý** cách phân loại (phiếu ngân hàng, phiếu thu chi, chuyển nội bộ) kèm tài khoản, đối tượng và công thức nợ có.
**Điểm cần rõ:** bản mã ERPNext này chỉ **gắn nhãn** luật khớp lên giao dịch (`matched_transaction_rule`, `is_rule_evaluated`). Không có mã Python nào **tự lập chứng từ** theo luật khi chạy luật; phần "Gợi ý lập một …" nằm ở giao diện `/banking`
(`public/banking/assets/*.js`), người dùng bấm thì mới gọi `create_bank_entry_and_reconcile` hay `create_payment_entry_and_reconcile` (mục 4.6). Erp2 làm giống: chạy luật chỉ gắn nhãn, nút "Lập theo luật" ở màn đối chiếu.

| fieldname           | Label ERPNext     | Nhãn tiếng Việt      | Kiểu         | Options                                      | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                       | GĐ  |
| ------------------- | ----------------- | -------------------- | ------------ | -------------------------------------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------- | --- |
| `rule_name`         | Rule Name         | Tên luật             | Data         |                                              | có       |          |                                       | duy nhất; tên bản ghi                                                                                   | 2   |
| `transaction_type`  | Transaction Type  | Loại giao dịch       | Select       | Any / Withdrawal / Deposit                   | có       | `Any`    |                                       | Any, Withdrawal, Deposit; mặc định Any                                                                  | 2   |
| `min_amount`        | Min Amount        | Số tiền nhỏ nhất     | Currency     |                                              |          |          |                                       | so với số tiền giao dịch (`evaluate_rule`, `:176`)                                                      | 2   |
| `max_amount`        | Max Amount        | Số tiền lớn nhất     | Currency     |                                              |          |          |                                       | như trên                                                                                                | 2   |
| `rule_description`  | Rule Description  | Mô tả luật           | Small Text   |                                              |          |          |                                       | ghi chú                                                                                                 | 2   |
| `description_rules` | Description Rules | Điều kiện mô tả      | Table        | Bank Transaction Rule Description Conditions | có       |          |                                       | bắt buộc ít nhất một dòng; bất kỳ điều kiện nào đúng là khớp                                            | 2   |
| `classify_as`       | Classify As       | Phân loại thành      | Select       | Bank Entry / Payment Entry / Transfer        | có       |          |                                       | Bank Entry, Payment Entry, Transfer                                                                     | 2   |
| `account`           | Account           | Tài khoản            | Link         | Account                                      |          |          |                                       | bắt buộc với Payment Entry và Bank Entry một tài khoản (`validate`, `:101`)                             | 2   |
| `party_type`        | Party Type        | Loại đối tượng       | Link         | DocType                                      |          |          |                                       | bắt buộc với Payment Entry                                                                              | 2   |
| `party`             | Party             | Đối tượng            | Dynamic Link | party_type                                   |          |          |                                       | bắt buộc với Payment Entry                                                                              | 2   |
| `priority`          | Priority          | Ưu tiên              | Int          |                                              | có       |          |                                       | `before_insert` (`:87`): cao nhất + 1; xoá luật thì xếp lại (`after_delete`, `:164`); số nhỏ chạy trước | 2   |
| `company`           | Company           | Công ty              | Link         | Company                                      | có       |          |                                       | một công ty: giá trị cố định, ẩn                                                                        | 2   |
| `bank_entry_type`   | Bank Entry Type   | Kiểu phiếu ngân hàng | Select       | Single Account / Multiple Accounts           |          |          |                                       | Single Account hay Multiple Accounts; chỉ khi phân loại Bank Entry                                      | 2   |
| `accounts`          | Accounts          | Tài khoản            | Table        | Bank Transaction Rule Accounts               |          |          |                                       | bảng con; chỉ khi nhiều tài khoản                                                                       | 2   |

#### Luật kiểm và tính tự động (`bank_transaction_rule.py`)

- `before_insert` (`:87`): `priority = ưu tiên cao nhất cùng công ty + 1`. Mọi luật có một thứ tự duy nhất; sắp lại được bằng kéo thả. `after_delete` (`:164`) xếp lại hạng. `on_trash` (`:156`): gỡ nhãn luật khỏi các giao dịch đang gắn.
- `validate` (`:101`):
  - kiểu **Payment Entry** phải có `party_type`, `party`, `account`;
  - kiểu **Bank Entry** một tài khoản phải có `account`;
  - kiểu **Bank Entry** nhiều tài khoản: **dòng cuối cùng không có nợ và có**, các dòng còn lại phải có công thức nợ hoặc có hợp lệ (`validate_amount_formula`, `:29`): chỉ gồm token `transaction_amount`, số, phép `+ - * / % ^` và ngoặc.
- `evaluate_rule` (`:176`) trả đúng hay sai cho một giao dịch: cùng công ty; loại giao dịch khớp (`Any`, hoặc Withdrawal khi có tiền ra, Deposit khi có tiền vào); số tiền nằm trong `[min_amount, max_amount]` nếu có;
  và **bất kỳ** một điều kiện mô tả đúng (`Contains`, `Starts With`, `Ends With` hay `Regex`) là khớp; so chuỗi **không phân biệt hoa thường**. Luật đầu tiên khớp (theo `priority` tăng dần) thắng.
- Ví dụ công thức: giao dịch tiền ra 110 000, luật nhiều tài khoản gồm dòng 1: tài khoản `6427`, nợ `transaction_amount / 1.1`; dòng 2: tài khoản `1331` (thuế GTGT được khấu trừ), nợ `transaction_amount - transaction_amount / 1.1`;
  dòng 3: tài khoản ngân hàng, bỏ trống nợ và có. Phiếu sinh ra: Nợ `6427` 100 000, Nợ `1331` 10 000, Có `1121` 110 000 (dòng cuối nhận phần còn lại để cân).

#### 7.1.1 `bank_transaction_rule_accounts` — Tài khoản của luật (Bank Transaction Rule Accounts)

| fieldname     | Label ERPNext | Nhãn tiếng Việt    | Kiểu         | Options    | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                          | GĐ  |
| ------------- | ------------- | ------------------ | ------------ | ---------- | -------- | -------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --- |
| `account`     | Account       | Tài khoản          | Link         | Account    | có       |          |                                       | bắt buộc                                                                                                   | 2   |
| `party_type`  | Party Type    | Loại đối tượng     | Link         | Party Type |          |          |                                       | chỉ với tài khoản phải thu, phải trả                                                                       | 2   |
| `party`       | Party         | Đối tượng          | Dynamic Link | party_type |          |          |                                       | như trên                                                                                                   | 2   |
| `debit`       | Debit         | Nợ                 | Data         |            |          |          |                                       | công thức, kiểu Data; token `transaction_amount`, số, `+ - * / % ^ ( )` (`validate_amount_formula`, `:29`) | 2   |
| `credit`      | Credit        | Có                 | Data         |            |          |          |                                       | như trên; dòng cuối để trống cả nợ và có (phần còn lại)                                                    | 2   |
| `user_remark` | User Remark   | Ghi chú người dùng | Small Text   |            |          |          |                                       | chép sang dòng phiếu kế toán                                                                               | 2   |

#### 7.1.2 `bank_transaction_rule_description_conditions` — Điều kiện mô tả (Bank Transaction Rule Description Conditions)

| fieldname | Label ERPNext | Nhãn tiếng Việt | Kiểu       | Options                                    | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                   | GĐ  |
| --------- | ------------- | --------------- | ---------- | ------------------------------------------ | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------- | --- |
| `check`   | Check         | Kiểu kiểm       | Select     | Contains / Starts With / Ends With / Regex | có       |          |                                       | Contains, Starts With, Ends With, Regex; không phân biệt hoa thường | 2   |
| `value`   | Value         | Giá trị         | Small Text |                                            | có       |          |                                       | chuỗi hoặc biểu thức chính quy                                      | 2   |

#### Việc chạy luật

- `run_rule_evaluation(force_evaluate)` (`:235`): xếp việc nền `_run_rule_evaluation` (`:240`).
- `_run_rule_evaluation`: lấy các giao dịch **đã duyệt, trạng thái Unreconciled**; nếu không `force_evaluate` thì chỉ giao dịch `is_rule_evaluated = 0`; với mỗi giao dịch chạy các luật theo `priority`, ghi `matched_transaction_rule` (hoặc trống) và `is_rule_evaluated = 1`.
- **Lịch tự chạy:** `scheduler_run_rule_evaluation` (`:225`) ở `hourly_maintenance` (`hooks.py:541`) **chỉ khi** cài đặt `automatically_run_rules_on_unreconciled_transactions` bật ([khai-bao.md](khai-bao.md)). Cũng chạy sau khi nhập sao kê xong (mục 3.4).
- **Erp2:** việc lặp mỗi giờ dùng `ScheduleExecutor` của jobs service ([nocobase-app-plugin-scheduler](../../../.agents/skills/nocobase-app-plugin-scheduler/SKILL.md): việc không cần giao diện cho quản trị viên **không** dùng Scheduler plugin; quy tắc lịch và việc nền ở
  [architecture.md](../../../.agents/rules/architecture.md), mục 6). Hai điều kiện phải giữ: **idempotent** (cờ `is_rule_evaluated` và khoá theo mã giao dịch; chạy hai lần cho cùng giao dịch cho cùng kết quả) và **không chạy trùng giữa hai tiến trình**
  (jobs backend Redis chia việc; lịch không chạy trùng). Xử lý theo lô (ví dụ 500 giao dịch mỗi lô, mỗi lô một transaction), mỗi lô gọi `tick`.

#### Quyền

ERPNext: System Manager, Accounts User, Accounts Manager: đọc, sửa, tạo, xoá, email, in, xuất, báo cáo, chia sẻ. Đề xuất erp2: `doc.bankTransactionRule` (đọc, tạo, sửa, xoá) cho kế toán.

### 7.2 Tự đối chiếu theo số tham chiếu

Ngoài luật, ERPNext có **tự ghép** (`auto_reconcile_vouchers`, `bank_reconciliation_tool.py:1108`): ghép giao dịch với chứng từ khi `reference_no` của chứng từ **trùng đúng** `reference_number` và số tiền vừa với phần còn lại (`start_auto_reconcile`, `:1151`).
Không có cài đặt riêng; người dùng bấm nút ở màn đối chiếu. Hơn 10 giao dịch thì chạy nền (hàng "long", lô 1 000). Erp2: nút gọi `POST /api/accounting/bank/auto-reconcile`; **dưới 10** giao dịch thì chạy ngay trong yêu cầu, từ 10 trở lên thì xếp một việc
trên jobs service (job `erp2/bank-auto-reconcile`), tiến độ vào thanh tiến độ của khung Excel; idempotent vì chứng từ đã ghép không còn gợi ý.

### 7.3 Cài đặt liên quan (đã có ở khai-bao.md)

`enable_party_matching`, `enable_fuzzy_matching` (mục 2.1.2), `transfer_match_days` (mục 4.5), `automatically_run_rules_on_unreconciled_transactions` (mục 7.1), `auto_reconciliation_job_trigger` và `reconciliation_queue_size`
(thuộc đối trừ tự động phần 1, **không** phải tự đối chiếu ngân hàng; xem [gd2-so-ky-chieu.md](gd2-so-ky-chieu.md) mục 7).

---

## 8. Báo cáo ngân hàng

Hai báo cáo, quyền ERPNext: **Accounts User, Accounts Manager, Auditor** (đọc). Erp2 ánh xạ vào `accounting.reports`. Cả hai nằm trong danh sách báo cáo S5 của [accounting-completion-plan.md](../accounting-completion-plan.md); bảng dưới là đặc tả của việc build B15.

### 8.1 Đối chiếu ngân hàng (Bank Reconciliation Statement)

Nguồn: `accounts/report/bank_reconciliation_statement/bank_reconciliation_statement.py`. Cho biết **số dư theo sao kê tính ra** từ số dư sổ cái, để so với sao kê thật.

**Bộ lọc:**

| fieldname                  | Nhãn              | Kiểu                                                 | Bắt buộc | Mặc định                                 |
| -------------------------- | ----------------- | ---------------------------------------------------- | -------- | ---------------------------------------- |
| `company`                  | Công ty           | Link                                                 | có       | cố định (một công ty)                    |
| `account`                  | Tài khoản         | Link (Account, loại Bank hoặc Cash, không phải nhóm) | có       | tài khoản ngân hàng mặc định của công ty |
| `report_date`              | Đến ngày          | Date                                                 | có       | hôm nay                                  |
| `include_pos_transactions` | Gồm giao dịch POS | Check                                                |          | tắt; **Không làm** (không có POS)        |

**Cột** (`get_columns`, `:65`): `posting_date` (Ngày hạch toán, Date), `payment_document` (Loại chứng từ, Link DocType), `payment_entry` (Chứng từ, Dynamic Link), `debit` (Nợ, Currency),
`credit` (Có, Currency), `against_account` (Tài khoản đối ứng, Link Account), `reference_no` (Số tham chiếu, Data), `ref_date` (Ngày tham chiếu, Date), `clearance_date` (Ngày tiền về, Date), `account_currency` (Tiền tệ, Link Currency).

**Dữ liệu** (`get_entries`, `:116`, sắp theo ngày hạch toán): chứng từ **đã duyệt**, ngày hạch toán `<= report_date`, và **chưa có `clearance_date` hoặc `clearance_date > report_date`**:

- Phiếu kế toán (`get_journal_entries`, `:142`): các dòng đúng tài khoản; không đầu kỳ; không sổ tài chính riêng (`finance_book` trống); Nợ Có là `debit_in_account_currency`, `credit_in_account_currency`; số tham chiếu là `cheque_no`, ngày tham chiếu là `cheque_date`.
- Phiếu thanh toán (`get_payment_entries`, `:175`): Nợ là `received_amount_after_tax` khi `paid_to` là tài khoản, Có là `paid_amount_after_tax` khi `paid_from` là tài khoản; đối ứng là đối tượng (hoặc tài khoản bên kia).
- Hoá đơn mua đã trả ngay (`get_purchase_invoices`, `:209`): `is_paid = 1`, `cash_bank_account` là tài khoản; số tiền `paid_amount` âm thì Nợ, dương thì Có; số tham chiếu là `bill_no`.
- Hoá đơn bán POS (`get_pos_entries`, `:242`): **Không làm**.

**Công thức** (`:40-41`):

```text
số dư theo sao kê tính ra
  = số dư sổ cái đến report_date
  − tổng Nợ của các dòng chưa tiền về
  + tổng Có của các dòng chưa tiền về
  + số tiền "đã tiền về sai"
```

"Đã tiền về sai" (`get_amounts_not_reflected_in_system`, `:274`, `:286`): chứng từ có **ngày hạch toán sau `report_date`** nhưng **`clearance_date <= report_date`** (ngân hàng đã báo trước khi chứng từ vào sổ). Số tiền cộng:
phiếu kế toán `Σ(debit − credit)` dòng đúng tài khoản; phiếu thanh toán `+received_amount_after_tax` khi `paid_to` là tài khoản, `−paid_amount_after_tax` khi `paid_from`; hoá đơn mua `−paid_amount`. Báo cáo con
**Cheques and Deposits incorrectly cleared** (`cheques_and_deposits_incorrectly_cleared`, cột `payment_document`, `payment_entry`, `debit`, `credit`, `posting_date`, `clearance_date`) liệt kê chính các chứng từ ấy.

**Dòng tổng kết** cuối báo cáo: "Bank Statement balance as per General Ledger" (số dư sổ cái), một dòng trống, "Outstanding Cheques and Deposits to clear" (tổng Nợ và tổng Có chưa tiền về),
"Cheques and Deposits incorrectly cleared" (số tiền trên), một dòng trống, "Calculated Bank Statement balance" (kết quả). Số dương dán nhãn Nợ, số âm dán nhãn Có (`get_balance_row`, `:359`).

**Ví dụ.** Tài khoản 1121, `report_date = 31/03`. Số dư sổ cái 500 000 000 (Nợ). Chưa tiền về: phiếu chi PC-12 Có 30 000 000 (ngày hạch toán 28/03, chưa có ngày tiền về); phiếu thu PT-15 Nợ 20 000 000
(ngày hạch toán 30/03, ngày tiền về 02/04, tức sau `report_date`, vẫn tính là chưa về). Đã tiền về sai: PT-20 Nợ 5 000 000, ngày hạch toán 02/04, ngày tiền về 30/03 (ngân hàng báo trước kỳ).
Số dư theo sao kê tính ra = 500 000 000 − 20 000 000 + 30 000 000 + 5 000 000 = **515 000 000**. So với số dư thật trên sao kê (ghi ở `bank_account_balance`): lệch thì còn khoản chưa ghi sổ.

### 8.2 Tóm tắt ngày tiền về (Bank Clearance Summary)

Nguồn: `accounts/report/bank_clearance_summary/bank_clearance_summary.py`. Liệt kê chứng từ ngân hàng trong một khoảng ngày cùng ngày tiền về của chúng (để soát chứng từ chưa về).

**Bộ lọc:** `from_date` (Từ ngày, mặc định đầu năm tài chính, bắt buộc), `to_date` (Đến ngày, mặc định hôm nay, bắt buộc), `account` (Tài khoản, Link Account loại Bank hoặc Cash, bắt buộc, mặc định tài khoản ngân hàng mặc định của công ty).

**Cột** (`get_columns`, `:23`): `payment_document_type` (Loại chứng từ, Link DocType), `payment_entry` (Chứng từ, Dynamic Link), `posting_date` (Ngày hạch toán), `cheque_no` (Số séc hoặc tham chiếu, Data),
`clearance_date` (Ngày tiền về, Date), `against` (Đối ứng, Link Account), `amount` (Số tiền, Currency theo tiền tệ tài khoản).

**Dữ liệu** (`get_entries_for_bank_clearance_summary`, `:73`): **lọc theo ngày hạch toán** (không theo ngày tiền về), chứng từ đã duyệt, **kể cả đã và chưa có ngày tiền về**; sắp theo ngày hạch toán giảm dần.
Số tiền: phiếu kế toán `debit − credit` của dòng đúng tài khoản (không đầu kỳ); phiếu thanh toán `−paid_amount_after_tax` khi `paid_from` là tài khoản, `received_amount_after_tax` khi `paid_to`; hoá đơn mua đã trả ngay `−paid_amount`
(`:137`, đổi theo tiền tệ ngân hàng); hoá đơn bán POS **Không làm**. Dòng chưa có `clearance_date` hiện trống ở cột ngày tiền về.

**Ví dụ.** `from_date = 01/03`, `to_date = 31/03`, tài khoản 1121: PT-15 ngày 30/03 `+20 000 000` ngày tiền về 02/04; PC-12 ngày 28/03 `−30 000 000` ngày tiền về trống; PC-08 ngày 10/03 `−4 500 000` ngày tiền về 11/03.
Báo cáo hiện ba dòng, mới nhất trước; người soát thấy PC-12 vẫn chưa về.

---

## 9. Các trường GĐ2 đã ghi sẵn trong ba bảng trường GĐ1 cho phần ngân hàng

Các trường sau đã có ở GĐ1 với giai đoạn 2 và **trỏ vào doctype của phần này**; việc build B15 chỉ cần bảo đảm khoá ngoại và luật khớp mục tương ứng:

| Bảng GĐ1                                                      | Trường                                                                                                                          | Trỏ vào                                                          | Mục         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------- |
| phiếu thanh toán ([so-va-thanh-toan.md](so-va-thanh-toan.md)) | `clearance_date`, `payment_order`, `payment_order_status`                                                                       | ngày tiền về (mục 2.1.1, 5); lệnh thanh toán xem "Chỗ chưa chắc" | 2.1.1, 5    |
| phiếu kế toán                                                 | `clearance_date`, `payment_order`                                                                                               | như trên                                                         | 2.1.1, 5    |
| hoá đơn mua                                                   | `clearance_date`                                                                                                                | như trên (chỉ hoá đơn đã trả ngay `is_paid`)                     | 2.1.1, 5, 8 |
| hoá đơn bán                                                   | dòng thanh toán `clearance_date`                                                                                                | **Không làm** (dòng thanh toán POS)                              | 4.2         |
| `bank`                                                        | `bank_transaction_mapping`                                                                                                      | ánh xạ cột của nhập sao kê                                       | 3.2         |
| `bank_account`                                                | `account_type`, `account_subtype`, `statement_password`                                                                         | hai danh mục ở 6.2, 6.3; mật khẩu PDF (mục 3.4)                  | 1           |
| cài đặt kế toán                                               | `enable_party_matching`, `enable_fuzzy_matching`, `transfer_match_days`, `automatically_run_rules_on_unreconciled_transactions` | mục 2.1.2, 4.5, 7.1                                              | 7.3         |

---

## 10. Thứ tự build và phụ thuộc

**B15: ngân hàng** (mục 2 đến 8). Một việc lớn, nên chia theo lát nhỏ giao tuần tự; mỗi lát có kiểm trình duyệt ở 4 bề rộng:

1. **Danh mục và số dư** (mục 6): `bankAccountTypes`, `bankAccountSubtypes`, `bankAccountBalances`; thêm hai cột vào `bankAccounts`. Không phụ thuộc gì, làm trước để gỡ chỗ "Không làm" của khai-bao.md.
2. **Giao dịch ngân hàng và ghép tay** (mục 2, 4.2, 4.3, 4.4): `bankTransactions`, `bankTransactionPayments`; cột `clearanceDate` cho phiếu thanh toán, phiếu kế toán, hoá đơn mua (GĐ1 đã chừa); hàm ghép và bỏ ghép; công cụ đối chiếu (màn hình); lập phiếu từ giao dịch.
   Phụ thuộc: bảng giao dịch trước, rồi các hàm; **sổ cái không đổi**.
3. **Ngày tiền về** (mục 5) và hai báo cáo (mục 8): màn "Ngày tiền về" và báo cáo đối chiếu, tóm tắt. Phụ thuộc lát 2 (cùng cột `clearanceDate`).
4. **Nhập sao kê** (mục 3): bộ đọc sao kê (CSV, xlsx, MT940), kế hoạch xem trước, bước ghi vào khung Excel; `bankStatementImportLogs`. Phụ thuộc lát 2 (bảng giao dịch) và khung Excel đã có.
5. **Luật và tự khớp** (mục 7): `bankTransactionRules` (+ tài khoản, điều kiện), việc chạy luật theo giờ, nút "Lập theo luật", tự đối chiếu, chuyển nội bộ (mục 4.5), tự đặt đối tượng (mục 2.1.2). Phụ thuộc lát 2 và 4.

Phụ thuộc ngoài phần ngân hàng: **không** phụ thuộc B10 đến B12 (kỳ, chiều, thuế), nhưng B10 buộc khoá kỳ cho phiếu thu chi lập từ giao dịch (đường ghi sổ chung), nên không cần việc riêng.
Phiếu thu chi và phiếu kế toán được lập bằng **dịch vụ chứng từ sẵn có** của GĐ1, không viết đường ghi sổ mới. Làm B15 song song B13 và B14 được; cạnh tranh tệp: B15 sửa `server/accounting/banking.ts`
(đã có, của GĐ1) và thêm bảng `accountSettings` cột nào còn thiếu; chạy tuần tự với việc B13 về `settings.ts`.

Việc nền cần: một lịch giờ (chạy luật), một việc theo yêu cầu (tự đối chiếu), và dùng lại khung Excel (nhập sao kê). **Không** dùng Scheduler plugin (không cần giao diện cho quản trị viên).

---

## 11. Ảnh hưởng tới phần GĐ1 đã build

### 11.1 Bảng phải thêm cột

| Bảng                                                   | Cột thêm                                                                                                                                                                                                   | Việc      |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `bankAccounts`                                         | `accountType` (khoá `bankAccountTypes`), `accountSubtype` (khoá `bankAccountSubtypes`)                                                                                                                     | B15 lát 1 |
| `paymentEntries`, `journalEntries`, `purchaseInvoices` | `clearanceDate` (nếu chưa có; GĐ1 đã chừa cột), `paymentOrder` (khoá chuỗi, chưa có bảng đích)                                                                                                             | B15 lát 2 |
| `accountSettings`                                      | `enablePartyMatching`, `enableFuzzyMatching`, `transferMatchDays` (mặc định 3), `automaticallyRunRulesOnUnreconciledTransactions` (nếu chưa có)                                                            | B15 lát 2 |
| Mới tạo (không có ở GĐ1)                               | `bankTransactions`, `bankTransactionPayments`, `bankStatementImportLogs` (+ ánh xạ cột), `bankTransactionRules` (+ tài khoản, điều kiện), `bankAccountBalances`, `bankAccountTypes`, `bankAccountSubtypes` | B15       |

Sổ cái (`glEntries`) và sổ công nợ **không đổi**; phần ngân hàng không ghi dòng sổ cái nào.

### 11.2 Đường ghi sổ đổi gì

Không đổi. Giao dịch ngân hàng không ghi sổ; phiếu thu chi và phiếu kế toán lập từ giao dịch đi qua đường ghi sổ sẵn có, kèm các guard sẵn có (kỳ kế toán, ngày khoá sổ).
Chỗ **mới ở phía chứng từ**: phiếu kế toán đặt `clearance_date = null` mỗi lần lưu ([so-va-thanh-toan.md](so-va-thanh-toan.md), dòng "Luật"); đã có ở GĐ1, giữ nguyên.
**Huỷ** chứng từ đã ghép với giao dịch ngân hàng: ERPNext **không chặn**; `remove_from_bank_transaction` (`bank_transaction.py:575`) gỡ dòng ghép trỏ vào chứng từ khỏi mọi giao dịch chưa huỷ và lưu lại giao dịch (số chưa phân bổ và trạng thái tính lại).
Hàm được gọi ở `AccountsController.on_cancel` (`controllers/accounts_controller.py:1341-1349`), tức mọi chứng từ huỷ đều chạy nó. Erp2 làm giống: huỷ chứng từ thì tự gỡ dòng ghép, ghi chú vào dòng thời gian của giao dịch.

### 11.3 Báo cáo đổi

| Báo cáo                                             | Đổi                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| mới: Đối chiếu ngân hàng, Tóm tắt ngày tiền về      | mục 8; thêm vào danh sách báo cáo kế toán, quyền `accounting.reports`        |
| `generalLedger`                                     | không đổi                                                                    |
| danh sách phiếu thu chi, phiếu kế toán, hoá đơn mua | thêm cột và bộ lọc "Ngày tiền về" (đã có hoặc chưa), bộ lọc "Chưa đối chiếu" |

---

## 12. Chỗ chưa chắc

Chỉ những điều mã ERPNext không trả lời được:

1. **Khớp mờ tên đối tượng (mục 2.1.2).** ERPNext dùng `rapidfuzz.token_set_ratio`; Node không có thư viện tương đương trong dự án. Việc build tự chọn gói hoặc viết hàm so tập từ; ngưỡng 80 và luật "điểm cao nhất trùng điểm thứ hai thì bỏ" giữ nguyên.
   Kết quả có thể **không trùng từng con số** với ERPNext ở các chuỗi sát ngưỡng; cần chủ dự án chấp nhận độ lệch này (không kiểm được bằng mã).
2. **Sao kê PDF (mục 3.4).** `pdfplumber` không có tương đương trong dự án. Cần quyết định thêm gói đọc PDF hay hoãn. Hiện **Không làm**: cột `pdf_tables` bỏ, `statement_password` giữ cột nhưng chưa dùng.
3. **MT940 (mục 3.2).** ERPNext dùng thư viện Python `mt940`; erp2 viết trình đọc thẻ `:61:` và `:86:` riêng. Các biến thể ngân hàng (mã loại giao dịch, nhiều dòng `:86:`) có thể khác; chưa có tệp mẫu để thử.
4. **Doctype Payment Order (Lệnh thanh toán ngân hàng).** `payment_order` và `payment_order_status` đã có cột ở GĐ1 (phiếu thanh toán, phiếu kế toán) và ở yêu cầu thanh toán, nhưng **Payment Order và Payment Order Reference không nằm trong danh sách S4** (10 và 9 trường).
   Cột có, bảng đích chưa có. Cần điều phối quyết định có thêm việc S4c cho hai doctype này (và `payment_order.py`: tạo phiếu thanh toán từ lệnh, `make_payment_order` trong `payment_request.py:1535`) hay giữ "chưa làm" (cột chuỗi, không dùng).
5. **`Settled` trong trạng thái giao dịch.** Có trong danh sách chọn nhưng không có mã nào đặt; giữ giá trị trong danh sách cho đúng bảng, không có luồng nào dùng.
6. **Giao diện `/banking` (SPA).** Logic gợi ý "Suggest creating a …" và việc tính dòng phiếu từ công thức của luật nằm ở `public/banking/assets/*.js` đã đóng gói (minify), không đọc hết được. Mục 4.6 và 7.1 dựa vào mã Python (máy chủ nhận dòng dựng sẵn, không có tự lập chứng từ);
   cách SPA xử lý công thức (ví dụ làm tròn, thứ tự dòng, xử lý dòng cuối không có nợ có) suy ra từ `validate_amount_formula` và từ chuỗi hiển thị, chưa đối chiếu được. Có thể SPA gọi thêm hàm whitelist ngoài danh sách ở mục 4.1.
7. **Số dòng trích `file:dòng`** lấy từ bản ERPNext ở `/root/jobs/erpnext`; tôi **chỉ đọc mã, không chạy ERPNext**, nên các ví dụ số là số tính tay theo luật ở mã, chưa đối chiếu với kết quả ERPNext chạy thật. Nâng cấp ERPNext thì dòng lệch.

### Quyết định của điều phối (2026-11-28)

Các mục được chốt theo ERPNext. Không mục nào là chủ dự án chọn cắt.

1. **Khớp mờ.** B15 viết hàm `token_set_ratio` cho erp2, cho ra cùng kết quả với `rapidfuzz`, hoặc dùng một gói so chuỗi nhỏ. Giữ ngưỡng 80 và luật bỏ khi hai điểm cao nhất bằng nhau.
2. **Sao kê PDF.** Làm như ERPNext: đọc bảng từ PDF có chữ, không OCR, mở được PDF có mật khẩu bằng `statement_password`. `pdf_tables` chuyển sang GĐ2. B15 thêm gói đọc PDF vào `dependencies` của server và làm phần này ở bước cuối của B15.
3. **Payment Order.** Lệnh chi (`payment_order`, `payment_order_reference`) nằm ngoài danh sách S4. Đầu việc B15 phải viết bổ sung bảng trường cho hai doctype này theo cùng mẫu, rồi mới build.
