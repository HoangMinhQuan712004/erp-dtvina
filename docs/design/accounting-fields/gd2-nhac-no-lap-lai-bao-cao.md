# Giai đoạn 2, phần 2b: nhắc nợ, yêu cầu thanh toán, mẫu phiếu kế toán, lặp định kỳ, thuê bao, khuôn báo cáo tài chính

Trạng thái: **tài liệu đặc tả trường, chưa có mã.** Việc S4b của [accounting-completion-plan.md](../accounting-completion-plan.md). Đọc cùng
[accounting.md](../accounting.md) (mục 4 chứng từ, mục 6 phần nâng cao, mục 7 báo cáo, mục 10 quyền, mục 13 giai đoạn) và [báo cáo tìm hiểu](../../research/erpnext-ke-toan.md). Nguồn: mã ERPNext tại
`erpnext/accounts/doctype/<tên>/<tên>.json` (mảng `fields`, đã bỏ trường bố cục Section Break, Column Break, Tab Break, HTML, Button, Heading, Fold), tệp `.py` và `.js` cạnh nó; riêng Auto Repeat nằm ở Frappe
(`frappe/automation/doctype/auto_repeat/`). Đường dẫn `file:dòng` bên dưới tính từ `erpnext/accounts/doctype/<doctype>/` (trừ khi ghi khác), số dòng theo bản mã đang có ở `/root/jobs/erpnext`
và `.../frappe/automation/doctype/auto_repeat/auto_repeat.py`. Tôi chỉ đọc mã, không chạy ERPNext; riêng cờ `allow_auto_repeat` của từng doctype tôi hỏi bản ERPNext đang chạy ở :8090 (chỉ đọc).

Mục đích như các bảng trường trước: mỗi màn hình nhập liệu có đúng và đủ trường như ERPNext, mỗi trường một giai đoạn, để việc build làm đủ, không tự bớt, không tự thêm.
Ngân hàng nằm ở [gd2-ngan-hang.md](gd2-ngan-hang.md).

Bốn doctype ngoài danh sách S4 nhưng **phải có** để các doctype trong danh sách chạy được, nên tôi đếm và ghi ở đây: `payment_reference` (bảng con của yêu cầu thanh toán), `process_subscription`
(việc chạy lập hoá đơn thuê bao), `auto_repeat_user` (bảng con người được giao của lặp định kỳ, **Không làm**), `account_category` (nhóm tài khoản mà dòng khuôn báo cáo lọc theo).

## Tóm tắt số trường theo giai đoạn

Đếm theo `fieldname` (đã bỏ trường bố cục), kiểm lại bằng `python3 -I` trên các tệp JSON: tổng và danh sách `fieldname` của mỗi bảng dưới đây khớp từng chữ với tệp JSON.
Cột "GĐ3 (lưu từ GĐ2)" là số trường đã tính ở cột GĐ3 nhưng phải tạo cột ngay ở GĐ2.

| Doctype                          | Số trường |     GĐ2 | GĐ3 (lưu từ GĐ2) |   Kho | Không làm |
| -------------------------------- | --------: | ------: | ---------------: | ----: | --------: |
| `dunning`                        |        35 |      31 |                2 |     0 |         2 |
| `dunning_type`                   |         8 |       8 |                0 |     0 |         0 |
| `dunning_letter_text`            |         4 |       4 |                0 |     0 |         0 |
| `overdue_payment`                |        14 |      14 |                0 |     0 |         0 |
| `payment_request`                |        42 |      35 |                0 |     0 |         7 |
| `payment_reference`              |         6 |       6 |                0 |     0 |         0 |
| `payment_gateway_account`        |         7 |       0 |                0 |     0 |         7 |
| `journal_entry_template`         |         7 |       6 |                1 |     0 |         0 |
| `journal_entry_template_account` |         5 |       5 |                0 |     0 |         0 |
| `auto_repeat`                    |        21 |      19 |                0 |     0 |         2 |
| `auto_repeat_day`                |         1 |       1 |                0 |     0 |         0 |
| `auto_repeat_user`               |         1 |       0 |                0 |     0 |         1 |
| `subscription`                   |        27 |      27 |                0 |     0 |         0 |
| `subscription_plan`              |        11 |       9 |                0 |     0 |         2 |
| `subscription_plan_detail`       |         2 |       2 |                0 |     0 |         0 |
| `subscription_invoice`           |         2 |       0 |                0 |     0 |         2 |
| `subscription_settings`          |         3 |       3 |                0 |     0 |         0 |
| `process_subscription`           |         3 |       2 |                0 |     0 |         1 |
| `financial_report_template`      |         5 |       4 |                0 |     0 |         1 |
| `financial_report_row`           |        15 |      15 |                0 |     0 |         0 |
| `account_category`               |         3 |       3 |                0 |     0 |         0 |
| **Cộng**                         |   **222** | **194** |            **3** | **0** |    **25** |

## Quy ước đọc bảng

Như [so-va-thanh-toan.md, "Quy ước đọc bảng"](so-va-thanh-toan.md#quy-ước-đọc-bảng) và [gd2-so-ky-chieu.md](gd2-so-ky-chieu.md#quy-ước-đọc-bảng): cột `fieldname`, nhãn ERPNext,
nhãn tiếng Việt, kiểu, options (Link thì là doctype đích, Select thì là các giá trị), bắt buộc, mặc định, `depends_on` / `mandatory_depends_on`, chỉ đọc hoặc tự tính, giai đoạn.
Giai đoạn là một trong 2, 3, Kho, Không làm. Trường chỉ phục vụ giai đoạn sau nhưng cột phải tạo ngay ghi "3 (lưu từ GĐ2)". Trường Không làm luôn kèm lý do ở cột "Chỉ đọc / tự tính".

Bốn điểm riêng của phần này:

- **Một công ty.** Mọi trường `company` là giá trị cố định, ẩn, như các bảng trước.
- **Trường nội bộ Frappe.** `naming_series` dùng mẫu đánh số theo điều kiện đã có của erp2 ([numbering.md](../../../.agents/rules/numbering.md)); `amended_from` **Không làm** (erp2 không có "sửa từ", chứng từ sai thì huỷ và lập lại);
  `spacer` là trường bố cục lọt vào JSON, **Không làm**.
- **Việc dài chạy nền.** Mọi việc theo lịch hoặc mất thời gian (lặp định kỳ, lập hoá đơn thuê bao, gửi email hàng loạt) đi qua `@nocobase/jobs`, **idempotent**, không `setInterval`,
  không để hai tiến trình cùng chạy một lịch ([architecture.md](../../../.agents/rules/architecture.md), [redis-plugins.md](../../../.agents/rules/redis-plugins.md)). Mục 4.3 và 5.6 nói cụ thể.
- **Quyền.** ERPNext phân quyền theo vai trò đứng trên từng doctype. Erp2 theo [accounting.md mục 10](../accounting.md#10-quyền): `doc.<loại>` cho chứng từ và danh mục, `accounting.settings` cho cài đặt,
  `accounting.reports` cho báo cáo. Mỗi doctype dưới đây ghi quyền ERPNext và đề xuất ánh xạ. Không vai trò ERPNext nào có `import` trên các doctype ở đây.

---

## 1. Nhắc nợ

Nhắc nợ là thư đòi tiền khách khi hoá đơn bán quá hạn, có thể kèm **lãi chậm trả** và **phí nhắc nợ**. Phiếu nhắc nợ **không ghi sổ cái**: phí và lãi chỉ vào sổ khi khách trả, qua một dòng khấu trừ
âm của phiếu thu (mục 1.5). Bốn doctype: loại nhắc nợ (danh mục), nội dung thư (bảng con của loại), khoản quá hạn (bảng con của phiếu), và phiếu nhắc nợ.

### 1.1 `dunning_type` — Loại nhắc nợ (Dunning Type)

Danh mục (không duyệt). Tên bản ghi `<tên loại> - <ký hiệu công ty>` (autoname, `dunning_type.py`). Mỗi công ty có tối đa một loại mặc định.

| fieldname             | Label ERPNext               | Nhãn tiếng Việt    | Kiểu     | Options             | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                | GĐ  |
| --------------------- | --------------------------- | ------------------ | -------- | ------------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------ | --- |
| `dunning_type`        | Dunning Type                | Tên loại nhắc nợ   | Data     |                     | có       |          |                                       | duy nhất; tên bản ghi `<loại> - <ký hiệu công ty>` (`dunning_type.py`, autoname)                 | 2   |
| `dunning_fee`         | Dunning Fee                 | Phí nhắc nợ        | Currency |                     |          |          |                                       | số tiền cố định                                                                                  | 2   |
| `dunning_letter_text` |                             | Nội dung thư       | Table    | Dunning Letter Text |          |          |                                       | bảng con, mỗi ngôn ngữ một dòng; không trùng ngôn ngữ, không quá một dòng mặc định, Jinja hợp lệ | 2   |
| `rate_of_interest`    | Rate of Interest (%) Yearly | Lãi suất năm (%)   | Float    |                     |          |          |                                       | nạp vào phiếu nhắc nợ                                                                            | 2   |
| `is_default`          | Is Default                  | Mặc định           | Check    |                     |          | `0`      |                                       | bật thì tắt cờ của loại khác cùng công ty                                                        | 2   |
| `income_account`      | Income Account              | Tài khoản thu nhập | Link     | Account             |          |          |                                       | đúng công ty, không tắt, không là tài khoản nhóm, gốc Income                                     | 2   |
| `cost_center`         | Cost Center                 | Bộ phận            | Link     | Cost Center         |          |          |                                       | đúng công ty, không tắt, không là nhóm                                                           | 2   |
| `company`             | Company                     | Công ty            | Link     | Company             | có       |          |                                       | một công ty: giá trị cố định, ẩn                                                                 | 2   |

#### Luật kiểm và tính tự động

- Tài khoản thu nhập: đúng công ty, không tắt, không phải tài khoản nhóm, `root_type = Income` (`dunning_type.py`, `validate`). Bộ phận: đúng công ty, không tắt, không phải nhóm.
- `is_default` bật thì tắt cờ của loại khác cùng công ty (`set_default_dunning_type`, `dunning_type.py:157`).
- `dunning_letter_text` (bảng con, mục 1.2): mỗi ngôn ngữ một dòng, không quá một dòng `is_default_language`, nội dung Jinja phải biên dịch được.
  Erp2 không có Jinja: nội dung thư dùng biến thay thế của plugin thông báo/mẫu in (xem "Chỗ chưa chắc" 1).

#### Bút toán, việc nền

Không có.

#### Quyền

ERPNext: System Manager, Accounts Manager, Administrator: đọc, sửa, tạo, xoá, xuất, báo cáo (không duyệt, không có `import`). Đề xuất erp2: danh mục `doc.dunningType` (đọc cho kế toán, sửa cho kế toán trưởng),
hoặc gộp vào `accounting.settings` nếu chỉ vài bản ghi; chọn `doc.dunningType` để khớp cách các danh mục khác ở [khai-bao.md](khai-bao.md).

### 1.2 `dunning_letter_text` — Nội dung thư nhắc nợ (Dunning Letter Text)

Bảng con của loại nhắc nợ.

| fieldname             | Label ERPNext       | Nhãn tiếng Việt   | Kiểu        | Options  | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                         | GĐ  |
| --------------------- | ------------------- | ----------------- | ----------- | -------- | -------- | -------- | ------------------------------------- | --------------------------------------------------------- | --- |
| `language`            | Language            | Ngôn ngữ          | Link        | Language |          |          |                                       | không trùng trong cùng loại                               | 2   |
| `is_default_language` | Is Default Language | Ngôn ngữ mặc định | Check       |          |          | `0`      |                                       | dùng khi phiếu không có ngôn ngữ khớp; không quá một dòng | 2   |
| `body_text`           | Body Text           | Nội dung          | Text Editor |          |          |          |                                       | HTML có biến Jinja (`doc`)                                | 2   |
| `closing_text`        | Closing Text        | Lời kết           | Text Editor |          |          |          |                                       | như trên                                                  | 2   |

Luật: `get_dunning_letter_text` (`dunning.py:395`) lấy dòng theo `language` của phiếu; không có thì lấy dòng `is_default_language`; render `body_text` và `closing_text` với biến `doc` (phiếu nhắc nợ),
ghi vào `body_text` và `closing_text` của phiếu.

### 1.3 `overdue_payment` — Khoản quá hạn (Overdue Payment)

Bảng con của phiếu nhắc nợ: mỗi dòng là **một dòng lịch thanh toán** của một hoá đơn bán đã quá hạn.

| fieldname           | Label ERPNext     | Nhãn tiếng Việt        | Kiểu       | Options         | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                              | GĐ  |
| ------------------- | ----------------- | ---------------------- | ---------- | --------------- | -------- | -------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `payment_term`      | Payment Term      | Điều khoản thanh toán  | Link       | Payment Term    |          |          |                                       | chỉ đọc; copy từ dòng lịch thanh toán                                                                                                                          | 2   |
| `description`       | Description       | Mô tả                  | Small Text |                 |          |          |                                       | chỉ đọc; lấy từ điều khoản                                                                                                                                     | 2   |
| `due_date`          | Due Date          | Hạn thanh toán         | Date       |                 |          |          |                                       | chỉ đọc; phải nhỏ hơn ngày lập phiếu nhắc nợ                                                                                                                   | 2   |
| `mode_of_payment`   | Mode of Payment   | Phương thức thanh toán | Link       | Mode of Payment |          |          |                                       | chỉ đọc                                                                                                                                                        | 2   |
| `invoice_portion`   | Invoice Portion   | Tỷ lệ hoá đơn          | Percent    |                 |          |          |                                       | chỉ đọc                                                                                                                                                        | 2   |
| `payment_amount`    | Payment Amount    | Số tiền phải trả       | Currency   | currency        |          |          |                                       | chỉ đọc                                                                                                                                                        | 2   |
| `outstanding`       | Outstanding       | Còn nợ                 | Currency   | currency        |          |          |                                       | chỉ đọc; `> 0`, không vượt dư nợ của dòng lịch hoặc hoá đơn (`validate_overdue_payment_references`, `:133`; FIFO ở `get_payment_schedule_outstanding`, `:435`) | 2   |
| `paid_amount`       | Paid Amount       | Đã trả                 | Currency   | currency        |          |          | dep: paid_amount                      | `depends_on` chính nó nên ẩn khi 0                                                                                                                             | 2   |
| `discounted_amount` | Discounted Amount | Đã chiết khấu          | Currency   |                 |          | `0`      | dep: discounted_amount                | mặc định 0; chỉ đọc; ẩn khi 0                                                                                                                                  | 2   |
| `sales_invoice`     | Sales Invoice     | Hoá đơn bán            | Link       | Sales Invoice   | có       |          |                                       | chỉ đọc; bắt buộc; hoá đơn đã duyệt, không phải hàng trả, cùng khách, công ty, tiền tệ                                                                         | 2   |
| `payment_schedule`  | Payment Schedule  | Dòng lịch thanh toán   | Data       |                 |          |          |                                       | chỉ đọc; Data trong ERPNext, khoá dòng lịch của hoá đơn                                                                                                        | 2   |
| `overdue_days`      | Overdue Days      | Số ngày quá hạn        | Data       |                 |          |          |                                       | chỉ đọc; `ngày lập − hạn thanh toán`                                                                                                                           | 2   |
| `dunning_level`     | Dunning Level     | Cấp nhắc nợ            | Int        |                 |          | `1`      |                                       | chỉ đọc; mặc định 1; `set_dunning_level` (`:300`): `1 + số phiếu nhắc nợ đã duyệt trước cho cùng dòng lịch`                                                    | 2   |
| `interest`          | Interest          | Lãi                    | Currency   | currency        |          |          |                                       | chỉ đọc; `còn nợ × (lãi suất / 100 / 365) × số ngày quá hạn`                                                                                                   | 2   |

#### Luật kiểm và tính tự động

- `validate_overdue_payment_references` (`dunning.py:133`): hoá đơn đã duyệt, không phải hàng trả, cùng khách, công ty, tiền tệ với phiếu; `due_date` nhỏ hơn ngày lập; `outstanding > 0` và không vượt dư nợ hiện tại của dòng lịch.
  Dư nợ của dòng lịch tính theo thứ tự trả trước (FIFO) trên hoá đơn: `get_payment_schedule_outstanding` (`:435`), `get_current_outstanding` (`:602`).
- `set_dunning_level` (`:300`): `dunning_level = 1 + số phiếu nhắc nợ đã duyệt trước đó cho cùng dòng lịch`.
- Lãi mỗi dòng: `interest = outstanding × (lãi suất năm / 100 / 365) × overdue_days`; `overdue_days = ngày lập − due_date`.

### 1.4 `dunning` — Phiếu nhắc nợ (Dunning)

Màn hình nhập, GĐ2, **có duyệt**. `autoname = naming_series:`, `title_field = customer_name`.

| fieldname                 | Label ERPNext                     | Nhãn tiếng Việt                | Kiểu        | Options                                   | Bắt buộc | Mặc định          | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                           | GĐ             |
| ------------------------- | --------------------------------- | ------------------------------ | ----------- | ----------------------------------------- | -------- | ----------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `company`                 | Company                           | Công ty                        | Link        | Company                                   | có       |                   |                                       | một công ty: giá trị cố định, ẩn                                                                                                            | 2              |
| `naming_series`           | Series                            | Mẫu đánh số                    | Select      | DUNN-.MM.-.YY.-                           |          | `DUNN-.MM.-.YY.-` |                                       | Trường nội bộ Frappe; erp2 dùng mẫu đánh số theo điều kiện đã có (tiền tố NN); mặc định ERPNext `DUNN-.MM.-.YY.-`                           | 2              |
| `customer_name`           | Customer Name                     | Tên khách hàng                 | Data        |                                           |          |                   |                                       | chỉ đọc; lấy từ khách; tên hiển thị của bản ghi (`title_field`)                                                                             | 2              |
| `posting_date`            | Date                              | Ngày lập                       | Date        |                                           | có       | `Today`           |                                       | mặc định hôm nay; mọi hạn thanh toán của dòng phải nhỏ hơn ngày này (`validate_overdue_payment_references`, `dunning.py:133`)               | 2              |
| `dunning_type`            | Dunning Type                      | Loại nhắc nợ                   | Link        | Dunning Type                              |          |                   |                                       | lấy loại mặc định của công ty khi tạo từ hoá đơn (`mapper.py:602`); đổi loại thì nạp lại phí, lãi, tài khoản thu nhập, bộ phận              | 2              |
| `dunning_fee`             | Dunning Fee                       | Phí nhắc nợ                    | Currency    | currency                                  |          |                   |                                       | nạp từ loại; `set_dunning_fee` (`:113`)                                                                                                     | 2              |
| `language`                | Print Language                    | Ngôn ngữ in                    | Link        | Language                                  |          |                   |                                       | chọn đoạn văn theo ngôn ngữ (`get_dunning_letter_text`, `:395`)                                                                             | 2              |
| `letter_head`             | Letter Head                       | Đầu thư                        | Link        | Letter Head                               |          |                   |                                       | chỉ để in; chờ phần in (như `letter_head` của phiếu thanh toán)                                                                             | 2              |
| `amended_from`            | Amended From                      | Sửa từ                         | Link        | Dunning                                   |          |                   |                                       | không sao chép; chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa                                                                   | Không làm      |
| `body_text`               | Body Text                         | Nội dung thư                   | Text Editor |                                           |          |                   |                                       | đoạn văn Jinja đã render từ loại nhắc nợ                                                                                                    | 2              |
| `closing_text`            | Closing Text                      | Lời kết thư                    | Text Editor |                                           |          |                   |                                       | như trên                                                                                                                                    | 2              |
| `posting_time`            | Posting Time                      | Giờ lập                        | Time        |                                           |          |                   |                                       | ERPNext không dùng ở chỗ nào khác ngoài lưu                                                                                                 | 2              |
| `rate_of_interest`        | Rate of Interest (%) Yearly       | Lãi suất năm (%)               | Float       |                                           |          | `0`               |                                       | nạp từ loại; `lãi = còn nợ × (lãi suất / 100 / 365) × số ngày quá hạn`                                                                      | 2              |
| `address_display`         | Address                           | Địa chỉ khách                  | Text Editor |                                           |          |                   |                                       | chỉ đọc; chuỗi hiển thị lấy từ địa chỉ khách                                                                                                | 2              |
| `contact_display`         | Contact                           | Liên hệ                        | Small Text  |                                           |          |                   |                                       | chỉ đọc                                                                                                                                     | 2              |
| `contact_mobile`          | Mobile No                         | Điện thoại liên hệ             | Small Text  | Phone                                     |          |                   |                                       | chỉ đọc                                                                                                                                     | 2              |
| `company_address_display` | Company Address Display           | Địa chỉ công ty                | Text Editor |                                           |          |                   |                                       | chỉ đọc                                                                                                                                     | 2              |
| `contact_email`           | Contact Email                     | Email liên hệ                  | Data        | Email                                     |          |                   |                                       | chỉ đọc; để in và gửi thư                                                                                                                   | 2              |
| `customer`                | Customer                          | Khách hàng                     | Link        | Customer                                  | có       |                   |                                       | bắt buộc; mọi dòng hoá đơn phải cùng khách                                                                                                  | 2              |
| `grand_total`             | Grand Total                       | Tổng cộng                      | Currency    | currency                                  |          | `0`               |                                       | chỉ đọc; `tổng còn nợ + số tiền nhắc nợ` (`validate_totals`, `:268`)                                                                        | 2              |
| `status`                  | Status                            | Trạng thái                     | Select      | Draft / Resolved / Unresolved / Cancelled |          | `Draft`           |                                       | chỉ đọc; sửa được sau duyệt; `Draft`, `Unresolved` (duyệt, `before_submit`, `:107`), `Resolved`, `Cancelled`; `set_dunning_status` (`:547`) | 2              |
| `superseded_by`           | Superseded By                     | Được thay bởi                  | Link        | Dunning                                   |          |                   |                                       | không sao chép; chỉ đọc, ẩn; phiếu nhắc nợ cấp cao hơn thay phiếu này (`update_superseded_dunnings`, `:540`)                                | 2              |
| `income_account`          | Income Account                    | Tài khoản thu nhập             | Link        | Account                                   |          |                   |                                       | nạp từ loại; bắt buộc khi `dunning_amount > 0` lúc duyệt (`:107`); tài khoản của dòng khấu trừ ở phiếu thu                                  | 2              |
| `overdue_payments`        | Overdue Payments                  | Khoản quá hạn                  | Table       | Overdue Payment                           |          |                   |                                       | bảng con `overdue_payment`                                                                                                                  | 2              |
| `total_interest`          | Total Interest                    | Tổng lãi                       | Currency    | currency                                  |          | `0`               |                                       | chỉ đọc; tổng `interest` các dòng                                                                                                           | 2              |
| `total_outstanding`       | Total Outstanding                 | Tổng còn nợ                    | Currency    | currency                                  |          |                   |                                       | chỉ đọc; tổng `outstanding` các dòng                                                                                                        | 2              |
| `customer_address`        | Customer Address                  | Địa chỉ khách                  | Link        | Address                                   |          |                   |                                       | chọn địa chỉ để in                                                                                                                          | 2              |
| `contact_person`          | Contact Person                    | Người liên hệ                  | Link        | Contact                                   |          |                   |                                       | chọn liên hệ để in                                                                                                                          | 2              |
| `dunning_amount`          | Dunning Amount                    | Số tiền nhắc nợ                | Currency    | currency                                  |          | `0`               |                                       | chỉ đọc; `tổng lãi + phí nhắc nợ`                                                                                                           | 2              |
| `cost_center`             | Cost Center                       | Bộ phận                        | Link        | Cost Center                               |          |                   |                                       | nạp từ loại; bộ phận của dòng khấu trừ ở phiếu thu                                                                                          | 2              |
| `spacer`                  | Spacer                            | Trường đệm                     | Data        |                                           |          |                   |                                       | chỉ đọc; ẩn; Không làm: trường bố cục                                                                                                       | Không làm      |
| `company_address`         | Company Address                   | Địa chỉ công ty                | Link        | Address                                   |          |                   |                                       | chọn địa chỉ để in                                                                                                                          | 2              |
| `currency`                | Currency                          | Tiền tệ                        | Link        | Currency                                  |          |                   |                                       | phải bằng tiền tệ hoá đơn (`validate_currency`, `:87`)                                                                                      | 2              |
| `conversion_rate`         | Conversion Rate                   | Tỷ giá                         | Float       |                                           |          |                   |                                       | lấy từ hoá đơn; một tiền tệ thì bằng 1                                                                                                      | 3 (lưu từ GĐ2) |
| `base_dunning_amount`     | Dunning Amount (Company Currency) | Số tiền nhắc nợ (tiền công ty) | Currency    | Company:company:default_currency          |          | `0`               |                                       | chỉ đọc; `dunning_amount × conversion_rate`                                                                                                 | 3 (lưu từ GĐ2) |

#### Luật kiểm và tính tự động

- `validate` (`dunning.py:75`): `validate_currency` (`:87`: tiền tệ phiếu bằng tiền tệ hoá đơn), `validate_overdue_payments` (`:261`: ít nhất một dòng; mọi hoá đơn cùng khách), `validate_overdue_payment_references` (`:133`),
  `set_dunning_fee` (`:113`: nạp phí từ loại; nếu tiền tệ khác thì phí = phí gốc / tỷ giá), `set_party_details` (`:275`: địa chỉ, liên hệ), `validate_totals` (`:268`).
- Tổng: `total_outstanding = Σ outstanding`; `total_interest = Σ interest`; `dunning_amount = total_interest + dunning_fee`; `grand_total = total_outstanding + dunning_amount`.
- `before_submit` (`:107`): nếu `dunning_amount > 0` mà không có `income_account` thì chặn "Income Account is required to collect dunning fees or interest."; đặt `status = Unresolved`, `superseded_by = null`.
- `before_cancel` (`:374`): `status = Cancelled`. `on_cancel` (`:378`) bỏ qua các liên kết sổ cái và hàng đợi ghi lại khi kiểm tham chiếu (phiếu không có bút toán).
- **Trạng thái** (`set_dunning_status`, `:547`): `Draft` → `Unresolved` khi duyệt; `Resolved` khi mọi khoản quá hạn đã trả hết (hoặc bị phiếu cấp cao hơn thay); `Cancelled` khi huỷ.
  Cập nhật khi phiếu thu hoặc hoá đơn đổi: `update_linked_dunnings` (`:452`), `update_dunnings_linked_to_payment` (`:522`); và bấm "Resolve" tay (sửa được sau duyệt).
  `update_superseded_dunnings` (`:540`) có trong mã nhưng **không có nơi gọi** trong `hooks.py`: cột `superseded_by` có, việc đặt tự động chưa chạy ở ERPNext; erp2 giữ cột, chưa dựng việc nền cho nó (xem "Chỗ chưa chắc" 2).
- **Tạo từ hoá đơn**: nút "Dunning" trên hoá đơn bán quá hạn gọi `mapper.py:602` (`create_dunning`): lấy loại nhắc nợ mặc định của công ty, nạp các dòng lịch quá hạn còn nợ, tính lãi, ghi phí.

#### 1.5 Bút toán sinh ra

Phiếu nhắc nợ **không ghi sổ**. Phí và lãi vào sổ khi khách trả, qua phiếu thu có dòng khấu trừ trỏ về phiếu nhắc nợ:

- `get_payment_entry` (`payment_entry.py:2979`) thêm một dòng khấu trừ **âm** `-(unpaid dunning amount)`, mô tả "Interest and/or dunning fee", `dunning = <phiếu>`, `account = income_account` của phiếu.
- `validate_dunning_deductions` (`payment_entry.py:209`): phiếu nhắc nợ đã duyệt; phiếu thu loại "Thu" từ khách hàng; cùng khách và công ty; tài khoản dòng khấu trừ **đúng** `income_account` của phiếu; số tiền **âm**;
  không được trả qua phiếu nhắc nợ đã được phiếu cấp cao hơn thanh toán (`get_settled_successor`, `dunning.py:325`).
- `update_linked_dunnings` (`payment_entry.py:279`, gọi ở `on_submit` và `on_cancel`) cập nhật trạng thái phiếu nhắc nợ.

**Ví dụ.** Hoá đơn bán 100 000 000 quá hạn 30 ngày; loại nhắc nợ: lãi 12 %/năm, phí 100 000, tài khoản thu nhập 515.
Lãi = 100 000 000 × (12 / 100 / 365) × 30 = **986 301** (làm tròn). `dunning_amount` = 986 301 + 100 000 = **1 086 301**; `grand_total` = 100 000 000 + 1 086 301 = **101 086 301**.
Khách trả 101 086 301 vào tài khoản ngân hàng 1121. Phiếu thu có một dòng tham chiếu 100 000 000 (hoá đơn) và một dòng khấu trừ −1 086 301 (tài khoản 515, dunning = phiếu):

| Dòng                                                   |          Nợ |          Có |
| ------------------------------------------------------ | ----------: | ----------: |
| 1121 Tiền gửi ngân hàng                                | 101 086 301 |             |
| 131 Phải thu khách hàng (đối tượng: khách)             |             | 100 000 000 |
| 515 Doanh thu hoạt động tài chính (lãi và phí nhắc nợ) |             |   1 086 301 |

Sau khi duyệt phiếu thu: hoá đơn hết nợ, phiếu nhắc nợ `Resolved`.

#### Việc nền

Không có việc theo lịch (xem trên về `update_superseded_dunnings`). Gửi thư: nút "Gửi email" trên phiếu dùng plugin thông báo (mục 2 cùng cách); erp2 không tự gửi hàng loạt.

#### Quyền

ERPNext: System Manager: đọc, sửa, tạo, xoá, duyệt, huỷ, sửa đổi, xuất, báo cáo; Accounts Manager: như vậy trừ sửa đổi; **Accounts User: đọc, sửa, tạo, xoá, xuất, báo cáo, không duyệt, không huỷ**.
Đề xuất erp2: `doc.dunning` (đọc, tạo, sửa cho kế toán viên; duyệt và huỷ cho kế toán trưởng). Dòng khấu trừ ở phiếu thu dùng quyền của phiếu thu.

---

## 2. Yêu cầu thanh toán

### 2.1 `payment_request` — Yêu cầu thanh toán (Payment Request)

Màn hình nhập, GĐ2, **có duyệt**. Yêu cầu thanh toán là thư đề nghị thanh toán một hoá đơn (hoặc một phần, hoặc từng đợt theo lịch), gửi kèm thông tin ngân hàng; khi tiền về thì tạo phiếu thu hoặc phiếu chi.
Loại `Inward` (ta thu) và `Outward` (ta trả). **Cổng thanh toán Không làm** (mục 2.3): chỉ phần email và tạo phiếu.

Chứng từ gốc erp2 nhận: **hoá đơn bán và hoá đơn mua** (`ALLOWED_DOCTYPES_FOR_PAYMENT_REQUEST`, `payment_request.py:25`, trừ Sales Order, Purchase Order, POS Invoice, Fees: erp2 không có hoặc không làm).

| fieldname                 | Label ERPNext           | Nhãn tiếng Việt               | Kiểu         | Options                                                                                      | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`                                 | Chỉ đọc / tự tính                                                                                                                                                          | GĐ        |
| ------------------------- | ----------------------- | ----------------------------- | ------------ | -------------------------------------------------------------------------------------------- | -------- | -------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `payment_request_type`    | Payment Request Type    | Loại yêu cầu                  | Select       | Outward / Inward                                                                             | có       | `Inward` |                                                                       | Outward (ta trả) hay Inward (ta thu); mặc định Inward                                                                                                                      | 2         |
| `transaction_date`        | Transaction Date        | Ngày giao dịch                | Date         |                                                                                              |          |          |                                                                       | ngày lập yêu cầu                                                                                                                                                           | 2         |
| `naming_series`           | Series                  | Mẫu đánh số                   | Select       | ACC-PRQ-.YYYY.-                                                                              | có       |          |                                                                       | không sao chép; đặt một lần; Trường nội bộ Frappe; erp2 dùng mẫu đánh số theo điều kiện đã có (tiền tố YCTT); mặc định ERPNext `ACC-PRQ-.YYYY.-`                           | 2         |
| `mode_of_payment`         | Mode of Payment         | Phương thức thanh toán        | Link         | Mode of Payment                                                                              |          |          |                                                                       | nạp từ chứng từ gốc                                                                                                                                                        | 2         |
| `party_type`              | Party Type              | Loại đối tượng                | Link         | DocType                                                                                      |          |          |                                                                       | Customer hoặc Supplier; phải là trường có trên chứng từ gốc (`validate_party`, `payment_request.py:168`)                                                                   | 2         |
| `party`                   | Party                   | Đối tượng                     | Dynamic Link | party_type                                                                                   |          |          |                                                                       | nạp từ hoá đơn gốc                                                                                                                                                         | 2         |
| `reference_doctype`       | Reference Doctype       | Loại chứng từ gốc             | Link         | DocType                                                                                      |          |          |                                                                       | không sao chép; chỉ đọc; erp2 chỉ nhận hoá đơn bán và hoá đơn mua (`ALLOWED_DOCTYPES_FOR_PAYMENT_REQUEST`, `:25`); Sales Order, Purchase Order, POS Invoice, Fees không có | 2         |
| `reference_name`          | Reference Name          | Chứng từ gốc                  | Dynamic Link | reference_doctype                                                                            |          |          |                                                                       | không sao chép; chỉ đọc; hoá đơn đã duyệt                                                                                                                                  | 2         |
| `grand_total`             | Amount                  | Số tiền                       | Currency     | currency                                                                                     | có       |          |                                                                       | bắt buộc; chỉ đọc khi có dòng lịch (`payment_reference`); không vượt số còn có thể yêu cầu (`validate_payment_request_amount`, `:279`)                                     | 2         |
| `is_a_subscription`       | Is a Subscription       | Là thuê bao                   | Check        |                                                                                              |          | `0`      |                                                                       | bật thì dùng `subscription_plans` (`validate_subscription_details`, `:313`)                                                                                                | 2         |
| `currency`                | Transaction Currency    | Tiền tệ giao dịch             | Link         | Currency                                                                                     |          |          |                                                                       | chỉ đọc; lấy từ chứng từ gốc                                                                                                                                               | 2         |
| `subscription_plans`      | Subscription Plans      | Gói thuê bao                  | Table        | Subscription Plan Detail                                                                     |          |          |                                                                       | bảng con `subscription_plan_detail`; chỉ khi là thuê bao                                                                                                                   | 2         |
| `bank_account`            | Bank Account            | Tài khoản ngân hàng           | Link         | Bank Account                                                                                 |          |          |                                                                       | ngân hàng nhận tiền (Inward) hay của đối tượng (Outward); `validate_bank_account` (`:194`)                                                                                 | 2         |
| `bank`                    | Bank                    | Ngân hàng                     | Link         | Bank                                                                                         |          |          |                                                                       | chỉ đọc; lấy từ tài khoản ngân hàng                                                                                                                                        | 2         |
| `bank_account_no`         | Bank Account No         | Số tài khoản                  | Read Only    |                                                                                              |          |          |                                                                       | chỉ đọc; lấy từ tài khoản ngân hàng                                                                                                                                        | 2         |
| `account`                 | Account                 | Tài khoản sổ cái              | Read Only    |                                                                                              |          |          |                                                                       | chỉ đọc; lấy từ tài khoản ngân hàng                                                                                                                                        | 2         |
| `iban`                    | IBAN                    | IBAN                          | Read Only    | IBAN                                                                                         |          |          |                                                                       | chỉ đọc                                                                                                                                                                    | 2         |
| `branch_code`             | Branch Code             | Mã chi nhánh                  | Read Only    |                                                                                              |          |          |                                                                       | chỉ đọc                                                                                                                                                                    | 2         |
| `swift_number`            | SWIFT Number            | Mã SWIFT                      | Read Only    |                                                                                              |          |          |                                                                       | chỉ đọc; lấy từ ngân hàng                                                                                                                                                  | 2         |
| `cost_center`             | Cost Center             | Bộ phận                       | Link         | Cost Center                                                                                  |          |          |                                                                       | nạp từ chứng từ gốc; chuyển sang dòng chênh lệch của phiếu thu                                                                                                             | 2         |
| `project`                 | Project                 | Dự án                         | Link         | Project                                                                                      |          |          |                                                                       | danh mục `projects` (B11)                                                                                                                                                  | 2         |
| `print_format`            | Print Format            | Mẫu in                        | Select       |                                                                                              |          |          | dep: eval: doc.payment_channel == "Email" \|\| (!doc.payment_channel) | đính kèm thư; chờ phần in                                                                                                                                                  | 2         |
| `email_to`                | To                      | Gửi tới                       | Data         |                                                                                              |          |          |                                                                       | địa chỉ nhận email                                                                                                                                                         | 2         |
| `subject`                 | Subject                 | Tiêu đề thư                   | Data         |                                                                                              |          |          | dep: eval: doc.payment_channel == "Email" \|\| (!doc.payment_channel) | nạp mặc định khi lập                                                                                                                                                       | 2         |
| `payment_gateway_account` | Payment Gateway Account | Tài khoản cổng thanh toán     | Link         | Payment Gateway Account                                                                      |          |          | dep: eval: doc.payment_request_type == 'Inward'                       | Không làm: cổng chưa chọn nhà cung cấp, như hoá đơn điện tử (mục 5.3)                                                                                                      | Không làm |
| `status`                  | Status                  | Trạng thái                    | Select       | Draft / Requested / Initiated / Partially Paid / Payment Ordered / Paid / Failed / Cancelled |          | `Draft`  |                                                                       | chỉ đọc, ẩn; Draft, Requested, Initiated, Partially Paid, Payment Ordered, Paid, Failed, Cancelled; `get_payment_request_status` (`:1480`)                                 | 2         |
| `make_sales_invoice`      | Make Sales Invoice      | Lập hoá đơn bán               | Check        |                                                                                              |          | `0`      | dep: eval:doc.reference_doctype=="Sales Order"                        | chỉ đọc; ẩn; Không làm: chỉ dùng khi chứng từ gốc là Sales Order; erp2 không nhận Sales Order                                                                              | Không làm |
| `message`                 | Message                 | Nội dung thư                  | Text         |                                                                                              |          |          | dep: eval: doc.payment_channel == "Email" \|\| (!doc.payment_channel) | mặc định lấy từ tài khoản cổng; erp2 dùng nội dung của mẫu thông báo                                                                                                       | 2         |
| `mute_email`              | Mute Email              | Không gửi email               | Check        |                                                                                              |          | `0`      |                                                                       | chỉ đọc, ẩn; không chép khi nhân bản; bật khi lập từ nơi khác đã tự gửi                                                                                                    | 2         |
| `payment_url`             | Payment URL             | Đường dẫn thanh toán          | Data         | URL                                                                                          |          |          |                                                                       | chỉ đọc; Không làm: do cổng thanh toán sinh                                                                                                                                | Không làm |
| `payment_gateway`         | Payment Gateway         | Cổng thanh toán               | Read Only    |                                                                                              |          |          |                                                                       | Không làm: lấy từ tài khoản cổng                                                                                                                                           | Không làm |
| `payment_account`         | Payment Account         | Tài khoản thanh toán của cổng | Read Only    |                                                                                              |          |          |                                                                       | chỉ đọc; Không làm: lấy từ tài khoản cổng                                                                                                                                  | Không làm |
| `payment_channel`         | Payment Channel         | Kênh thanh toán               | Select       | Email / Phone / Other                                                                        |          |          | dep: eval: doc.payment_channel=="Phone"                               | chỉ đọc; Không làm: lấy từ tài khoản cổng; erp2 luôn gửi bằng email                                                                                                        | Không làm |
| `payment_order`           | Payment Order           | Lệnh thanh toán               | Link         | Payment Order                                                                                |          |          |                                                                       | chỉ đọc; trỏ doctype Payment Order (ngoài danh sách S4); cột có, chưa có bảng đích: xem "Chỗ chưa chắc"                                                                    | 2         |
| `amended_from`            | Amended From            | Sửa từ                        | Link         | Payment Request                                                                              |          |          |                                                                       | không sao chép; chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa                                                                                                  | Không làm |
| `failed_reason`           | Reason for Failure      | Lý do thất bại                | Data         |                                                                                              |          |          |                                                                       | không sao chép; chỉ đọc, ẩn; do cổng ghi; trạng thái `Failed` chỉ đặt tay (không có cổng)                                                                                  | 2         |
| `outstanding_amount`      | Outstanding Amount      | Còn phải trả                  | Currency     | party_account_currency                                                                       |          |          | dep: eval: doc.docstatus === 1                                        | chỉ đọc; hiện sau duyệt; `get_requested_amount_in_party_account_currency` (`:338`, `before_submit`)                                                                        | 2         |
| `company`                 | Company                 | Công ty                       | Link         | Company                                                                                      |          |          |                                                                       | một công ty: giá trị cố định, ẩn; chỉ đọc                                                                                                                                  | 2         |
| `party_account_currency`  | Party Account Currency  | Tiền tệ tài khoản đối tượng   | Link         | Currency                                                                                     |          |          |                                                                       | chỉ đọc                                                                                                                                                                    | 2         |
| `party_name`              | Party Name              | Tên đối tượng                 | Data         |                                                                                              |          |          |                                                                       | chỉ đọc                                                                                                                                                                    | 2         |
| `phone_number`            | Phone Number            | Số điện thoại                 | Data         |                                                                                              |          |          |                                                                       | ERPNext dùng khi kênh là Phone (cổng); giữ để in và gọi                                                                                                                    | 2         |
| `payment_reference`       | Payment Reference       | Dòng lịch thanh toán          | Table        | Payment Reference                                                                            |          |          |                                                                       | chỉ đọc; bảng con `payment_reference`; nạp từ lịch thanh toán của chứng từ gốc khi bật `fetch_payment_schedule_in_payment_request`                                         | 2         |

#### Luật kiểm và tính tự động

- `validate` (`payment_request.py:151`): `validate_reference_document` (`:244`: chứng từ gốc đã duyệt), `validate_reference_company` (`:267`), `validate_party` (`:168`: chứng từ gốc phải có trường đối tượng tương ứng và đối tượng ghi trên yêu cầu phải là đối tượng của chứng từ gốc),
  `validate_bank_account` (`:194`: tài khoản ngân hàng thuộc công ty (Inward) hoặc thuộc đối tượng (Outward)), `validate_against_payment_reference` (`:226`: khi có dòng lịch, tổng dòng = số tiền),
  `validate_payment_request_amount` (`:279`: số tiền khác 0; tổng các yêu cầu còn hiệu lực cộng yêu cầu này không vượt số còn có thể thu của chứng từ gốc, `get_amount`, `:1222`), `validate_currency` (`:306`), `validate_subscription_details` (`:313`), `validate_print_format` (`:255`).
- `before_submit` (`:338`): `outstanding_amount = get_requested_amount_in_party_account_currency(self)` (`:1371`); Outward → `status = Initiated`; Inward → `status = Requested`. Nếu có cổng thì sinh đường dẫn và gửi email (**Không làm** ở erp2).
- **Trạng thái** (`get_payment_request_status`, `:1480`): nếu còn phải trả (`outstanding_amount`) vẫn bằng tổng đã yêu cầu thì giữ `Requested` (Inward) hoặc `Initiated` (Outward); còn phải trả `<= 0` thì `Paid`; ở giữa thì `Partially Paid`. `Failed` đặt tay; `Cancelled` khi huỷ (`on_cancel`, `:535`;
  `check_if_payment_entry_exists`, `:755`: yêu cầu đã `Paid` mà vẫn còn phiếu thu chưa huỷ thì chặn huỷ "Payment Entry already exists").
  `outstanding_amount` lúc duyệt đổi sang tiền tệ tài khoản đối tượng theo tỷ lệ với tổng hoá đơn (`get_requested_amount_in_party_account_currency`, `:1371`).
  Cập nhật khi phiếu thu duyệt hoặc huỷ: `update_payment_requests_as_per_pe_references` (`:1405`), gọi từ `payment_entry.update_payment_requests`.
- **Gửi email** (`send_email`, `:708`; `resend_payment_email`, `:692`): chủ đề và nội dung từ `subject` và `message`, đính kèm mẫu in. **Khác ERPNext có ghi (lệch có ghi):** ERPNext chỉ tự gửi khi có cổng thanh toán (`before_submit`, `:338`);
  không có cổng thì phiếu chỉ được lập, người dùng gửi tay. Erp2 không có cổng, nên thêm nút **"Gửi email"** rõ ràng trên phiếu đã duyệt (dùng plugin thông báo/mail; nội dung dùng mẫu thông báo đăng ký ở nguồn, xem
  [notification-templates.md](../../../.agents/rules/notification-templates.md)), và nút **"Tạo phiếu thu"** (hoặc "Tạo phiếu chi" cho Outward) trên phiếu `Requested`/`Initiated`.
- **Tạo phiếu thu từ yêu cầu** (`create_payment_entry`, `:615`): lấy phiếu từ chứng từ gốc (`get_payment_entry`) với `party_amount = outstanding_amount`; `reference_no = <tên yêu cầu>` (tránh lỗi thiếu số tham chiếu),
  `reference_date = hôm nay`, `remarks = "Payment Entry against <loại> <chứng từ> via Payment Request <tên>"`, `mode_of_payment`, `cost_center`, `project` và các chiều lấy từ yêu cầu; mỗi dòng tham chiếu của phiếu thu gắn `payment_request`
  (`_allocate_payment_request_to_pe_references`, `:789`). Phiếu được lưu và duyệt luôn nếu `submit = True`.

#### Bút toán sinh ra

Yêu cầu thanh toán **không ghi sổ**. Bút toán đến từ phiếu thu hoặc phiếu chi tạo ra (xem [so-va-thanh-toan.md](so-va-thanh-toan.md)).

**Ví dụ.** Hoá đơn bán 60 000 000, chia hai đợt (điều khoản thanh toán 50 % và 50 %). Yêu cầu thanh toán đợt 1 (30 000 000): `payment_reference` một dòng; `outstanding_amount` = 30 000 000; `Requested`.
Khách chuyển 30 000 000: phiếu thu Dr 1121 / Cr 131 30 000 000, tham chiếu hoá đơn kèm `payment_request`. Yêu cầu chuyển sang `Paid`; đợt 2 lập yêu cầu mới 30 000 000.

#### Việc nền

Không có. Việc gửi email đi qua hàng đợi thông báo của plugin ([notifications.md](../../../.agents/rules/notifications.md)).

#### Quyền

ERPNext: **Accounts User**: đọc, sửa, tạo, xoá, xuất, báo cáo (không duyệt); **Accounts Manager**: đủ, gồm duyệt, huỷ, sửa đổi. Đề xuất erp2: `doc.paymentRequest` (kế toán viên: đọc, tạo, sửa; duyệt, huỷ cho kế toán trưởng).
Nút "Tạo phiếu thu" cần thêm `doc.paymentEntry` tạo.

### 2.2 `payment_reference` — Dòng lịch thanh toán của yêu cầu (Payment Reference)

Bảng con của yêu cầu thanh toán. Ngoài danh sách S4 nhưng yêu cầu thanh toán cần: một dòng cho mỗi dòng lịch thanh toán của hoá đơn gốc được chọn (`get_selected_payment_schedules`, `:1165`; `set_payment_references`, `:1185`).

| fieldname          | Label ERPNext    | Nhãn tiếng Việt       | Kiểu       | Options          | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                      | GĐ  |
| ------------------ | ---------------- | --------------------- | ---------- | ---------------- | -------- | -------- | ------------------------------------- | -------------------------------------------------------------------------------------- | --- |
| `payment_term`     | Payment Term     | Điều khoản thanh toán | Link       | Payment Term     |          |          |                                       | từ dòng lịch của hoá đơn                                                               | 2   |
| `description`      | Description      | Mô tả                 | Small Text |                  |          |          |                                       | từ dòng lịch                                                                           | 2   |
| `due_date`         | Due Date         | Hạn thanh toán        | Date       |                  |          |          |                                       | từ dòng lịch                                                                           | 2   |
| `amount`           | Amount           | Số tiền               | Currency   | currency         |          |          |                                       | số cần trả của dòng lịch                                                               | 2   |
| `currency`         | Currency         | Tiền tệ               | Link       | Currency         |          |          |                                       | chỉ đọc, ẩn                                                                            | 2   |
| `payment_schedule` | Payment Schedule | Dòng lịch thanh toán  | Link       | Payment Schedule |          |          |                                       | chỉ đọc; sửa được sau duyệt; khoá dòng lịch của hoá đơn gốc (`payment_request.py:789`) | 2   |

Luật: dòng chỉ lấy khi cài đặt `fetch_payment_schedule_in_payment_request` bật ([khai-bao.md](khai-bao.md), cài đặt kế toán); `amount` đồng thời là số tiền yêu cầu; sau khi duyệt, `payment_schedule`
còn được phiếu thu dùng để gắn yêu cầu với đúng dòng lịch (`payment_request.py:789`).

### 2.3 `payment_gateway_account` — Tài khoản cổng thanh toán (Payment Gateway Account)

**Cả bảng Không làm** (7 trường): cổng cụ thể chưa chọn nhà cung cấp, giống hoá đơn điện tử. Chỉ ghi phần trường để khi chọn cổng thì không phải tra lại.

| fieldname         | Label ERPNext                   | Nhãn tiếng Việt           | Kiểu       | Options               | Bắt buộc | Mặc định                                              | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                      | GĐ        |
| ----------------- | ------------------------------- | ------------------------- | ---------- | --------------------- | -------- | ----------------------------------------------------- | ------------------------------------- | -------------------------------------- | --------- |
| `payment_gateway` | Payment Gateway                 | Cổng thanh toán           | Link       | Payment Gateway       | có       |                                                       |                                       | Không làm: cổng chưa chọn nhà cung cấp | Không làm |
| `is_default`      | Is Default                      | Mặc định                  | Check      |                       |          | `0`                                                   |                                       | Không làm: như trên                    | Không làm |
| `payment_account` | Payment Account                 | Tài khoản thanh toán      | Link       | Account               | có       |                                                       |                                       | Không làm: như trên                    | Không làm |
| `currency`        | Currency                        | Tiền tệ                   | Read Only  |                       |          |                                                       |                                       | chỉ đọc; Không làm: như trên           | Không làm |
| `message`         | Default Payment Request Message | Nội dung yêu cầu mặc định | Small Text |                       |          | `Please click on the link below to make your payment` |                                       | Không làm: như trên                    | Không làm |
| `payment_channel` | Payment Channel                 | Kênh thanh toán           | Select     | Email / Phone / Other |          | `Email`                                               |                                       | Không làm: như trên                    | Không làm |
| `company`         | Company                         | Công ty                   | Link       | Company               | có       |                                                       |                                       | Không làm: như trên                    | Không làm |

Những chỗ khác bị kéo theo: `payment_request.payment_gateway_account`, `payment_url`, `payment_gateway`, `payment_account`, `payment_channel`, `make_sales_invoice` (**Không làm**, xem bảng mục 2.1),
và `subscription_plan.payment_gateway` (**Không làm**).

---

## 3. Mẫu phiếu kế toán

### 3.1 `journal_entry_template` — Mẫu phiếu kế toán (Journal Entry Template)

Danh mục các mẫu bút toán hay lặp (ví dụ trích khấu hao, chuyển tiền ngân hàng sang tiền mặt). `autoname = field:template_title`, không duyệt.

| fieldname        | Label ERPNext      | Nhãn tiếng Việt    | Kiểu   | Options                                                                                                                                                                                                                               | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                       | GĐ             |
| ---------------- | ------------------ | ------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `voucher_type`   | Journal Entry Type | Loại phiếu kế toán | Select | Journal Entry / Inter Company Journal Entry / Bank Entry / Cash Entry / Credit Card Entry / Debit Note / Credit Note / Contra Entry / Excise Entry / Write Off Entry / Opening Entry / Depreciation Entry / Exchange Rate Revaluation | có       |          |                                       | 13 giá trị như phiếu kế toán; chọn Bank Entry hoặc Cash Entry thì tự thêm dòng tài khoản ngân hàng hoặc tiền mặt mặc định (`journal_entry_template.js`) | 2              |
| `company`        | Company            | Công ty            | Link   | Company                                                                                                                                                                                                                               | có       |          |                                       | một công ty: giá trị cố định, ẩn                                                                                                                        | 2              |
| `is_opening`     | Is Opening         | Là bút toán đầu kỳ | Select | No / Yes                                                                                                                                                                                                                              |          | `No`     |                                       | mặc định No                                                                                                                                             | 2              |
| `accounts`       | Accounting Entries | Dòng bút toán      | Table  | Journal Entry Template Account                                                                                                                                                                                                        |          |          |                                       | bảng con; đúng công ty (`validate`)                                                                                                                     | 2              |
| `naming_series`  | Series             | Mẫu đánh số        | Select |                                                                                                                                                                                                                                       | có       |          |                                       | không sao chép; đặt một lần; nạp sang phiếu tạo từ mẫu (`get_naming_series`); Trường nội bộ Frappe, erp2 dùng mẫu đánh số theo điều kiện đã có          | 2              |
| `template_title` | Template Title     | Tên mẫu            | Data   |                                                                                                                                                                                                                                       | có       |          |                                       | duy nhất; tên bản ghi và tiêu đề                                                                                                                        | 2              |
| `multi_currency` | Multi Currency     | Nhiều tiền tệ      | Check  |                                                                                                                                                                                                                                       |          | `0`      |                                       | nạp sang phiếu; một tiền tệ thì luôn tắt                                                                                                                | 3 (lưu từ GĐ2) |

#### Luật kiểm và tính tự động

- `validate` (`journal_entry_template.py:46`): `validate_account_company` (`:50`: mọi tài khoản đúng công ty) và `validate_party` (`:63`: `party_type` chỉ cho tài khoản `Receivable` hoặc `Payable`; có `party` thì phải có `party_type`).
- `journal_entry_template.js`: chọn `voucher_type = Bank Entry` hoặc `Cash Entry` thì tự thêm dòng tài khoản ngân hàng hoặc tiền mặt mặc định của công ty; bộ lọc tài khoản ẩn tài khoản nhóm và (khi không nhiều tiền tệ) tài khoản khác tiền tệ công ty.
- **Dùng mẫu** (`journal_entry.js:109`): chọn "Từ mẫu" (`from_template`) trên phiếu kế toán thì **xoá hết dòng hiện có**, rồi nạp `company`, `voucher_type`, `naming_series`, `is_opening`, `multi_currency` từ mẫu và các dòng tài khoản
  (`update_jv_details`). Mẫu không có số tiền: người dùng nhập số.

#### 3.2 `journal_entry_template_account` — Dòng tài khoản của mẫu

| fieldname     | Label ERPNext | Nhãn tiếng Việt | Kiểu         | Options     | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                        | GĐ  |
| ------------- | ------------- | --------------- | ------------ | ----------- | -------- | -------- | ------------------------------------- | ---------------------------------------- | --- |
| `account`     | Account       | Tài khoản       | Link         | Account     | có       |          |                                       | bắt buộc; đúng công ty                   | 2   |
| `party_type`  | Party Type    | Loại đối tượng  | Link         | DocType     |          |          |                                       | chỉ khi tài khoản phải thu hoặc phải trả | 2   |
| `party`       | Party         | Đối tượng       | Dynamic Link | party_type  |          |          |                                       | có `party` thì phải có `party_type`      | 2   |
| `cost_center` | Cost Center   | Bộ phận         | Link         | Cost Center |          |          |                                       | lấy mặc định như dòng phiếu kế toán      | 2   |
| `project`     | Project       | Dự án           | Link         | Project     |          |          |                                       | danh mục `projects` (B11)                | 2   |

#### Bút toán sinh ra, việc nền

Mẫu không ghi sổ; chỉ có phiếu kế toán tạo từ mẫu mới ghi sổ. Không có việc nền.

**Ví dụ.** Mẫu "Trích khấu hao tháng", loại Journal Entry, hai dòng: 6424 Chi phí khấu hao TSCĐ; 2141 Hao mòn TSCĐ. Người dùng chọn mẫu, nhập 12 000 000 vào hai dòng:
Dr 6424 12 000 000 / Cr 2141 12 000 000. Số liệu trên là phiếu kế toán thường, đi qua toàn bộ luật của [so-va-thanh-toan.md](so-va-thanh-toan.md).

#### Quyền

ERPNext: Accounts User và Accounts Manager: đọc, sửa, tạo, xoá, xuất, báo cáo; Auditor: đọc, xuất, báo cáo. Đề xuất erp2: danh mục `doc.journalEntryTemplate` (kế toán viên: đọc, tạo, sửa; kiểm toán viên: đọc).
`from_template` trên phiếu kế toán chỉ cần quyền tạo phiếu kế toán và quyền đọc mẫu.

---

## 4. Lặp định kỳ (Auto Repeat)

### 4.1 `auto_repeat` — Lặp định kỳ (Auto Repeat)

Doctype của **Frappe**, không phải ERPNext. Bản ghi giữ lịch, và tạo một bản sao của chứng từ mẫu mỗi kỳ. `autoname = format:AUT-AR-{#####}`.

| fieldname                                       | Label ERPNext                                 | Nhãn tiếng Việt                    | Kiểu              | Options                                                                   | Bắt buộc | Mặc định                                                 | `depends_on` / `mandatory_depends_on`                                                                           | Chỉ đọc / tự tính                                                                                                        | GĐ        |
| ----------------------------------------------- | --------------------------------------------- | ---------------------------------- | ----------------- | ------------------------------------------------------------------------- | -------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------- |
| `reference_doctype`                             | Reference Document Type                       | Loại chứng từ lặp                  | Link              | DocType                                                                   | có       |                                                          |                                                                                                                 | erp2 cho lặp: hoá đơn bán, hoá đơn mua, phiếu thanh toán, phiếu kế toán (mục 3.2)                                        | 2         |
| `reference_document`                            | Reference Document                            | Chứng từ mẫu                       | Dynamic Link      | reference_doctype                                                         | có       |                                                          |                                                                                                                 | bắt buộc; không sao chép; một chứng từ chỉ có một lặp đang chạy (`update_auto_repeat_id`, `auto_repeat.py:218`)          | 2         |
| `start_date`                                    | Start Date                                    | Từ ngày                            | Date              |                                                                           | có       | `Today`                                                  |                                                                                                                 | mặc định hôm nay; `validate_dates` (`:176`)                                                                              | 2         |
| `end_date`                                      | End Date                                      | Đến ngày                           | Date              |                                                                           |          |                                                          |                                                                                                                 | không trước từ ngày; bỏ trống = lặp mãi                                                                                  | 2         |
| `disabled`                                      | Disabled                                      | Tắt                                | Check             |                                                                           |          | `0`                                                      |                                                                                                                 | không sao chép; bật thì trạng thái Disabled                                                                              | 2         |
| `frequency`                                     | Frequency                                     | Tần suất                           | Select            | Daily / Weekly / Fortnightly / Monthly / Quarterly / Half-yearly / Yearly | có       |                                                          |                                                                                                                 | Daily, Weekly, Fortnightly, Monthly, Quarterly, Half-yearly, Yearly (`get_next_schedule_date`, `:377`)                   | 2         |
| `repeat_on_day`                                 | Repeat on Day                                 | Lặp vào ngày                       | Int               |                                                                           |          |                                                          | dep: eval: in_list(["Monthly", "Quarterly", "Half-yearly", "Yearly"], doc.frequency) && !doc.repeat_on_last_day | chỉ khi Monthly, Quarterly, Half-yearly, Yearly và không lặp vào ngày cuối tháng                                         | 2         |
| `next_schedule_date`                            | Next Schedule Date                            | Ngày lập kế tiếp                   | Date              |                                                                           |          |                                                          |                                                                                                                 | chỉ đọc; không sao chép; `set_dates` (`:119`)                                                                            | 2         |
| `notify_by_email`                               | Notify by Email                               | Báo bằng email                     | Check             |                                                                           |          | `0`                                                      |                                                                                                                 | bật thì cần người nhận (`validate_email_id`, `:194`)                                                                     | 2         |
| `recipients`                                    | Recipients                                    | Người nhận                         | Small Text        |                                                                           |          |                                                          | dep: notify_by_email                                                                                            | danh sách email                                                                                                          | 2         |
| `template`                                      | Template                                      | Mẫu thư                            | Link              | Email Template                                                            |          |                                                          | dep: eval: doc.notify_by_email                                                                                  | Email Template; erp2 dùng mẫu thông báo của plugin thông báo                                                             | 2         |
| `subject`                                       | Subject                                       | Tiêu đề thư                        | Data              |                                                                           |          |                                                          | dep: eval: doc.notify_by_email                                                                                  | chỉ khi báo bằng email                                                                                                   | 2         |
| `message`                                       | Message                                       | Nội dung thư                       | Text              |                                                                           |          | `Please find attached {{ doc.doctype }} #{{ doc.name }}` | dep: eval: doc.notify_by_email                                                                                  | mặc định "Please find attached {{ doc.doctype }} #{{ doc.name }}"                                                        | 2         |
| `print_format`                                  | Print Format                                  | Mẫu in                             | Link              | Print Format                                                              |          |                                                          | dep: eval: doc.notify_by_email && doc.attach_print                                                              | đính kèm; chờ phần in                                                                                                    | 2         |
| `status`                                        | Status                                        | Trạng thái                         | Select            | Active / Disabled / Completed                                             |          |                                                          |                                                                                                                 | chỉ đọc, ẩn; Active, Disabled, Completed (`update_status`, `:228`)                                                       | 2         |
| `repeat_on_last_day`                            | Repeat on Last Day of the Month               | Lặp vào ngày cuối tháng            | Check             |                                                                           |          | `0`                                                      | dep: eval:doc.frequency === 'Monthly'                                                                           | chỉ khi Monthly                                                                                                          | 2         |
| `repeat_on_days`                                | Repeat on Days                                | Lặp vào các thứ                    | Table             | Auto Repeat Day                                                           |          |                                                          | dep: eval:doc.frequency==='Weekly';                                                                             | bảng con `auto_repeat_day`; chỉ khi Weekly; phải có ít nhất một thứ và không trùng (`validate_auto_repeat_days`, `:206`) | 2         |
| `submit_on_creation`                            | Submit on Creation                            | Duyệt khi lập                      | Check             |                                                                           |          | `0`                                                      |                                                                                                                 | bật thì chứng từ mới tự duyệt (`make_new_document`, `:303`)                                                              | 2         |
| `generate_separate_documents_for_each_assignee` | Generate Separate Documents For Each Assignee | Lập riêng cho từng người được giao | Check             |                                                                           |          | `0`                                                      |                                                                                                                 | Không làm: dựa trên việc giao (assignment) của Frappe; erp2 không có                                                     | Không làm |
| `assignee`                                      | Assignee                                      | Người được giao                    | Table MultiSelect | Auto Repeat User                                                          |          |                                                          |                                                                                                                 | Không làm: như trên                                                                                                      | Không làm |
| `attach_print`                                  | Attach Print                                  | Đính kèm bản in                    | Check             |                                                                           |          | `1`                                                      | dep: eval: doc.notify_by_email                                                                                  | mặc định 1; chờ phần in                                                                                                  | 2         |

#### 4.1.1 Bảng con

`auto_repeat_day` — Thứ trong tuần (chỉ khi `frequency = Weekly`):

| fieldname | Label ERPNext | Nhãn tiếng Việt | Kiểu   | Options                                                              | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính | GĐ  |
| --------- | ------------- | --------------- | ------ | -------------------------------------------------------------------- | -------- | -------- | ------------------------------------- | ----------------- | --- |
| `day`     | Day           | Thứ             | Select | Monday / Tuesday / Wednesday / Thursday / Friday / Saturday / Sunday | có       |          |                                       | Monday đến Sunday | 2   |

`auto_repeat_user` — Người được giao, **Không làm** (cùng `assignee` và `generate_separate_documents_for_each_assignee`: dựa trên cơ chế giao việc `assignment` của Frappe, erp2 không có):

| fieldname | Label ERPNext | Nhãn tiếng Việt | Kiểu | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                          | GĐ        |
| --------- | ------------- | --------------- | ---- | ------- | -------- | -------- | ------------------------------------- | ------------------------------------------ | --------- |
| `user`    | User          | Người dùng      | Link | User    | có       |          |                                       | Không làm: dùng cho `assignee` (không làm) | Không làm |

### 4.2 Doctype kế toán nào cho lặp

Một doctype cho lặp khi cờ DocType `allow_auto_repeat = 1` (`validate_reference_doctype`, `auto_repeat.py:131`; `get_auto_repeat_doctypes`, `:656`). Tôi kiểm trên ERPNext đang chạy (:8090):

| Doctype          | `allow_auto_repeat` |     Có trường `auto_repeat`      |     Có mã `on_recurring`     |
| ---------------- | :-----------------: | :------------------------------: | :--------------------------: |
| Journal Entry    |          1          |                có                |          không cần           |
| Payment Entry    |          1          |                có                |          không cần           |
| Sales Invoice    |        **0**        | có (cùng `from_date`, `to_date`) | có, và `shift_service_dates` |
| Purchase Invoice |        **0**        |                có                |              có              |

Hai hoá đơn có cờ tắt nhưng vẫn có đủ trường, mã `on_recurring` và test. Theo cách ERPNext làm (cờ tắt mặc định, bật được bằng Customize Form), **erp2 cho lặp phiếu kế toán và phiếu thanh toán ở GĐ2, và cho lặp cả hai loại hoá đơn** vì
đây là việc kế toán lặp phổ biến nhất (tiền thuê, dịch vụ hằng tháng) và các cột đã có từ GĐ1 ([hoa-don.md](hoa-don.md): `auto_repeat`, `from_date`, `to_date`). Việc cho lặp hoá đơn là điều ERPNext cho phép chứ không bật sẵn:
ghi ở "Chỗ chưa chắc" 3. Mọi doctype khác **Không làm** (nằm ngoài kế toán hoặc cần Kho).

### 4.3 Luật, lịch chạy và cách erp2 làm

- **Validate** (`auto_repeat.py:82`): `validate_reference_doctype` (`:131`), `validate_dates` (`:176`: `end_date` không trước `start_date`; Weekly phải có ít nhất một thứ, `validate_auto_repeat_days`, `:206`), `validate_email_id` (`:194`),
  `validate_submit_on_creation` (`:146`: chỉ khi doctype duyệt được), `validate_attach_print` (`:154`), `update_auto_repeat_id` (`:218`: ghi `auto_repeat` lên chứng từ mẫu; một chứng từ chỉ thuộc một lặp đang chạy).
- **Lịch** (`get_next_schedule_date`, `:377`; `get_auto_repeat_schedule`, `:240`): `Daily` +1 ngày; `Weekly` ngày kế trong `repeat_on_days`; `Fortnightly` +14 ngày; `Monthly` +1 tháng; `Quarterly` +3; `Half-yearly` +6; `Yearly` +12.
  Với tháng trở lên: nếu `repeat_on_last_day` thì chốt ngày cuối tháng; nếu `repeat_on_day` thì chốt ngày đó (cắt xuống ngày cuối nếu tháng ngắn hơn).
- **Tạo chứng từ** (`make_new_document`, `:303`): sao chép chứng từ mẫu (`copy_doc`, giữ trường chép được), đặt `docstatus = 0`; `set_posting_time = 1`; chép `naming_series`, `remarks`, `user_remark`, `posting_time`;
  mọi trường Date **bắt buộc** gán `next_schedule_date` (nên ngày lập hoá đơn = ngày lặp); `set_auto_repeat_period` (`:359`) đặt `from_date`/`to_date` của hoá đơn theo kỳ; sau đó chạy `on_recurring` (hoá đơn dùng để dịch ngày dịch vụ và lịch thanh toán);
  lưu; nếu `submit_on_creation` thì duyệt. Gửi email kèm bản in (`send_notification`, `:446`).
- **Lỗi**: mọi ngoại lệ trong `create_documents` (`:268`) ghi nhật ký lỗi, **tắt lặp** (`disable_auto_repeat`, `:533`) và báo người dùng (`notify_error_to_user`, `:536`).
- **Chạy hằng ngày** (`hooks.py:379`: `scheduler_events.daily` của Frappe → `make_auto_repeat_entry`, `auto_repeat.py:589` → `create_repeated_entries`, `:599`): lấy mọi lặp `Active` có `next_schedule_date <= hôm nay` và (`end_date >= next_schedule_date` hoặc không có `end_date`),
  nhưng **chỉ tạo khi `next_schedule_date == hôm nay`** (`:607`): nếu một ngày bị lỡ (máy tắt) thì lặp đó **kẹt** ở ngày quá khứ, không bao giờ khớp lại. Sau khi tạo, đặt `next_schedule_date` kế tiếp; hết hạn thì `Completed` (`is_completed`, `:236`).

**Erp2 làm bằng jobs, theo `.agents/rules/architecture.md` (lệch có ghi):**

1. Bảng `autoRepeat` trong một migration (mục 8.1 liệt kê); không tạo cột lúc chạy.
2. Một **lịch hằng ngày** (ScheduleExecutor của `@nocobase/jobs`, cron một lần mỗi ngày; không `setInterval`) và một **JobExecutor** `erp2/auto-repeat`. Lịch chỉ **xếp** việc, không tạo chứng từ trực tiếp.
3. **Idempotent theo khoá (`autoRepeatId`, `scheduleDate`)**: việc kiểm bảng ghi nhận (hoặc cột `lastRunDate` của lặp, cập nhật cùng giao dịch với chứng từ vừa tạo) rồi mới tạo; chạy lại cùng ngày không sinh bản sao thứ hai, hai tiến trình cùng nhận việc cũng vậy.
4. **Sửa chỗ kẹt của ERPNext (lệch có ghi):** chọn mọi lặp có `next_schedule_date <= hôm nay` và tạo **bù từng kỳ lỡ**, mỗi kỳ ghi theo ngày kỳ đó (tối đa N kỳ mỗi lần chạy), thay vì chỉ khớp đúng hôm nay. Lý do: erp2 chạy nhiều tiến trình, một lần xếp việc lỡ không được làm kẹt lặp mãi.
   Với lặp lỗi giữ nguyên hành vi ERPNext: tắt lặp và gửi thông báo cho người tạo.
5. Việc theo lịch **cần quản trị viên thấy** (ngày kế, lỗi gần nhất) thì đăng ký qua plugin Scheduler ([nocobase-app-plugin-scheduler](../../../.agents/skills/nocobase-app-plugin-scheduler/SKILL.md)); màn hình Lặp định kỳ trong **Cài đặt hệ thống** của kế toán đã thấy được trạng thái từng lặp, nên GĐ2 chỉ cần màn hình đó, không cần thêm Scheduler cho mục đích khác.
   Gửi email dùng plugin thông báo (mẫu thông báo, không dùng Email Template của Frappe; xem "Chỗ chưa chắc" 4).

#### Bút toán sinh ra

Tự lặp **không ghi sổ**; chứng từ mới sinh ra ghi sổ theo luật của loại đó. **Ví dụ**: phiếu kế toán tiền thuê nhà 20 000 000 (Dr 6422 / Cr 3388 hoặc 1121), lặp Monthly vào ngày 5, `submit_on_creation = 1`:
mỗi ngày 5 một phiếu mới, đã duyệt, Dr 6422 20 000 000 / Cr 1121 20 000 000, ngày lập = ngày 5; trường `auto_repeat` của phiếu mới trỏ về lặp.

#### Quyền

ERPNext: System Manager, Accounts Manager, Accounts User: đọc, sửa, tạo, xoá (không có duyệt, không có `import`). Đề xuất erp2: `doc.autoRepeat`: cùng quyền với việc tạo chứng từ mẫu (một người không tạo được phiếu kế toán thì không đặt lặp phiếu kế toán).
Việc nền chạy nhân danh chủ sở hữu của lặp; mất quyền đọc chứng từ mẫu thì lỗi "Auto repeat skipped. The owner cannot access the reference document." (`auto_repeat.py:270`), lặp bị tắt.

---

## 5. Thuê bao

### 5.1 `subscription` — Thuê bao (Subscription)

Thuê bao là hợp đồng thu hoặc trả tiền định kỳ theo gói. Doctype không duyệt, `autoname = ACC-SUB-.YYYY.-.#####`. **Erp2 làm cả phía khách (Customer, hoá đơn bán) và nhà cung cấp (Supplier, hoá đơn mua).**

| fieldname                             | Label ERPNext                        | Nhãn tiếng Việt                       | Kiểu         | Options                                                                                          | Bắt buộc | Mặc định                        | `depends_on` / `mandatory_depends_on`                                                                                                             | Chỉ đọc / tự tính                                                                                                                                  | GĐ  |
| ------------------------------------- | ------------------------------------ | ------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------ | -------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `status`                              | Status                               | Trạng thái                            | Select       | Trialing / Active / Grace Period / Cancelled / Unpaid / Completed / Refunded                     |          |                                 |                                                                                                                                                   | chỉ đọc; không sao chép; Trialing, Active, Grace Period, Cancelled, Unpaid, Completed, Refunded (`set_subscription_status`, `subscription.py:277`) | 2   |
| `cancelation_date`                    | Cancelation Date                     | Ngày huỷ                              | Date         |                                                                                                  |          |                                 |                                                                                                                                                   | chỉ đọc                                                                                                                                            | 2   |
| `trial_period_start`                  | Trial Period Start Date              | Ngày bắt đầu dùng thử                 | Date         |                                                                                                  |          |                                 |                                                                                                                                                   | đặt một lần; sửa được sau lưu                                                                                                                      | 2   |
| `trial_period_end`                    | Trial Period End Date                | Ngày hết dùng thử                     | Date         |                                                                                                  |          |                                 | dep: eval:doc.trial_period_start                                                                                                                  | đặt một lần; có ngày bắt đầu dùng thử thì bắt buộc có ngày này, không trước ngày bắt đầu dùng thử (`validate_trial_period`, `:410`)                | 2   |
| `current_invoice_start`               | Current Invoice Start                | Đầu kỳ hoá đơn hiện tại               | Date         |                                                                                                  |          |                                 |                                                                                                                                                   | chỉ đọc; không sao chép; `get_current_invoice_start` (`:164`)                                                                                      | 2   |
| `current_invoice_end`                 | Current Invoice End                  | Cuối kỳ hoá đơn hiện tại              | Date         |                                                                                                  |          |                                 |                                                                                                                                                   | chỉ đọc; không sao chép                                                                                                                            | 2   |
| `next_billing_period_start`           | Next Billing Period Start            | Đầu kỳ lập hoá đơn kế tiếp            | Date         |                                                                                                  |          |                                 |                                                                                                                                                   | chỉ đọc; không sao chép                                                                                                                            | 2   |
| `next_billing_period_end`             | Next Billing Period End              | Cuối kỳ lập hoá đơn kế tiếp           | Date         |                                                                                                  |          |                                 |                                                                                                                                                   | chỉ đọc; không sao chép                                                                                                                            | 2   |
| `days_until_due`                      | Days Until Due                       | Số ngày đến hạn                       | Int          |                                                                                                  |          | `0`                             |                                                                                                                                                   | mặc định 0; hạn thanh toán của hoá đơn sinh ra = ngày lập + số ngày; lịch thanh toán một dòng 100%                                                 | 2   |
| `cancel_at_period_end`                | Cancel When Period Ends              | Huỷ khi hết kỳ                        | Check        |                                                                                                  |          | `0`                             |                                                                                                                                                   | bật thì khi hết kỳ hiện tại thuê bao huỷ                                                                                                           | 2   |
| `plans`                               | Plans                                | Gói                                   | Table        | Subscription Plan Detail                                                                         | có       |                                 |                                                                                                                                                   | bắt buộc; bảng con `subscription_plan_detail`; sửa được sau lưu                                                                                    | 2   |
| `apply_additional_discount`           | Apply Additional Discount On         | Áp giảm giá thêm lên                  | Select       | Grand Total / Net Total                                                                          |          |                                 |                                                                                                                                                   | Grand Total hay Net Total                                                                                                                          | 2   |
| `additional_discount_percentage`      | Additional Discount Percentage       | Giảm giá thêm (%)                     | Percent      |                                                                                                  |          |                                 |                                                                                                                                                   | chép sang hoá đơn sinh ra                                                                                                                          | 2   |
| `additional_discount_amount`          | Additional Discount Amount           | Giảm giá thêm (số tiền)               | Currency     |                                                                                                  |          |                                 |                                                                                                                                                   | như trên                                                                                                                                           | 2   |
| `party_type`                          | Party Type                           | Loại đối tượng                        | Link         | DocType                                                                                          | có       |                                 |                                                                                                                                                   | bắt buộc; đặt một lần; Customer hoặc Supplier                                                                                                      | 2   |
| `party`                               | Party                                | Đối tượng                             | Dynamic Link | party_type                                                                                       | có       |                                 |                                                                                                                                                   | bắt buộc; đặt một lần; `validate_party_billing_currency` (`:380`)                                                                                  | 2   |
| `sales_tax_template`                  | Sales Taxes and Charges Template     | Mẫu thuế bán                          | Link         | Sales Taxes and Charges Template                                                                 |          |                                 | dep: eval:doc.party_type === 'Customer'                                                                                                           | chỉ khi Customer                                                                                                                                   | 2   |
| `purchase_tax_template`               | Purchase Taxes and Charges Template  | Mẫu thuế mua                          | Link         | Purchase Taxes and Charges Template                                                              |          |                                 | dep: eval:doc.party_type === 'Supplier'                                                                                                           | chỉ khi Supplier                                                                                                                                   | 2   |
| `follow_calendar_months`              | Follow Calendar Months               | Theo tháng lịch                       | Check        |                                                                                                  |          | `0`                             |                                                                                                                                                   | đặt một lần; `validate_to_follow_calendar_months` (`:439`): bắt buộc có ngày kết thúc và đơn vị chu kỳ của gói là Month                            | 2   |
| `generate_new_invoices_past_due_date` | Bill Even If Previous Invoice Unpaid | Lập hoá đơn dù hoá đơn trước chưa trả | Check        |                                                                                                  |          | `0`                             |                                                                                                                                                   | tắt thì chỉ lập tiếp khi hoá đơn trước không quá hạn (`can_generate_new_invoice`, `:688`)                                                          | 2   |
| `end_date`                            | Subscription End Date                | Ngày kết thúc                         | Date         |                                                                                                  |          |                                 |                                                                                                                                                   | đặt một lần; phải sau ngày bắt đầu cộng một chu kỳ của gói (`validate_end_date`, `:424`)                                                           | 2   |
| `start_date`                          | Subscription Start Date              | Ngày bắt đầu                          | Date         |                                                                                                  |          |                                 |                                                                                                                                                   | đặt một lần                                                                                                                                        | 2   |
| `cost_center`                         | Cost Center                          | Bộ phận                               | Link         | Cost Center                                                                                      |          |                                 |                                                                                                                                                   | chép sang hoá đơn sinh ra; nếu để trống lấy từ gói                                                                                                 | 2   |
| `company`                             | Company                              | Công ty                               | Link         | Company                                                                                          |          |                                 |                                                                                                                                                   | một công ty: giá trị cố định, ẩn                                                                                                                   | 2   |
| `submit_invoice`                      | Submit Generated Invoices            | Duyệt hoá đơn sinh ra                 | Check        |                                                                                                  |          | `1`                             |                                                                                                                                                   | mặc định 1                                                                                                                                         | 2   |
| `generate_invoice_at`                 | Generate Invoice At                  | Lập hoá đơn vào lúc                   | Select       | Postpaid (bill at period end) / Prepaid (bill at period start) / Bill N days before period start | có       | `Postpaid (bill at period end)` |                                                                                                                                                   | bắt buộc; mặc định cuối kỳ; 3 giá trị (cuối kỳ, đầu kỳ, N ngày trước đầu kỳ)                                                                       | 2   |
| `number_of_days`                      | Number of Days                       | Số ngày                               | Int          |                                                                                                  |          |                                 | dep: eval:doc.generate_invoice_at === "Bill N days before period start"; mand: eval:doc.generate_invoice_at === "Bill N days before period start" | chỉ và bắt buộc khi chọn "N ngày trước đầu kỳ"                                                                                                     | 2   |

#### Luật kiểm và tính tự động

- `before_insert` (`subscription.py:109`) / `after_insert` (`:113`): đặt chu kỳ hoá đơn đầu tiên; **lập bù hoá đơn** cho mọi kỳ đã qua từ ngày bắt đầu đến nay (`generate_invoices_till_date`, `:122`),
  dừng sớm khi không còn gì đến hạn, khi thuê bao bị huỷ, hoặc khi còn hoá đơn chưa trả mà `generate_new_invoices_past_due_date` tắt.
- `validate` (`:367`): `validate_trial_period` (`:410`: ngày hết dùng thử không trước ngày bắt đầu dùng thử; có ngày bắt đầu dùng thử thì phải có ngày hết; ngày bắt đầu dùng thử không sau ngày bắt đầu thuê bao), `validate_end_date` (`:424`: `end_date` phải sau ngày bắt đầu cộng một chu kỳ của gói),
  `validate_to_follow_calendar_months` (`:439`: theo tháng lịch thì bắt buộc có `end_date` và đơn vị chu kỳ của gói phải là Month),
  `validate_party_billing_currency` (`:380`: tiền tệ tài khoản công nợ của đối tượng trùng tiền tệ gói), `validate_plans_billing_cycle` (`:225`: mọi gói cùng đơn vị và số đơn vị chu kỳ).
- **Ngày kỳ** (`get_current_invoice_start`, `:164`; `get_current_invoice_end`, `:183`): `current_invoice_start` là ngày bắt đầu kỳ chứa ngày xét; `current_invoice_end` là ngày cuối kỳ (cộng chu kỳ của gói, trừ 1 ngày; nếu `follow_calendar_months` thì chốt cuối tháng lịch, và `end_date` chặn kỳ cuối);
  `next_billing_period_start`/`end` là kỳ kế sẽ lập.
- **Lúc nào lập hoá đơn** (`_invoice_date_for_period`, `:144`): `generate_invoice_at` có ba giá trị: cuối kỳ (`End of the current subscription period`, mặc định) lập ngày cuối kỳ; đầu kỳ lập ngày đầu kỳ;
  "N ngày trước đầu kỳ" lập `đầu kỳ − number_of_days`.
- **`process`** (`:651`): nếu kỳ hiện tại **chưa có hoá đơn** và được phép lập (`can_generate_new_invoice`, `:688`) thì lập (`generate_invoice`, `:451`), rồi dời `next_billing_period_*` sang kỳ sau; nếu `end_date` sắp tới thì huỷ nếu `cancel_at_period_end`, không thì đổi trạng thái; luôn cập nhật trạng thái rồi lưu.
  `can_generate_new_invoice`: không lập khi đã có `cancelation_date`; khi còn hoá đơn chưa trả và `generate_new_invoices_past_due_date` tắt; khi chưa đến ngày kích hoạt; khi ngày xử lý vượt quá **một chu kỳ** sau cuối kỳ (không lập bù nhiều năm một lần).
  `is_current_invoice_generated` (`:711`) so `from_date` của hoá đơn gần nhất với đầu kỳ: **khoá chống lập trùng**.
- **Trạng thái** (`set_subscription_status`, `:277`): `Cancelled` (giữ nguyên); `Trialing` khi đang dùng thử; `Refunded` khi hoá đơn đã hoàn đủ nhưng còn hoá đơn chưa trả; `Completed` khi quá `end_date` mà hết nợ;
  `Unpaid` hoặc `Cancelled` khi quá ân hạn (theo `cancel_after_grace` của cài đặt, mục 5.5); `Grace Period` khi hoá đơn hiện tại quá hạn mà chưa quá ân hạn; `Active` khi không còn hoá đơn chưa trả.
- **Huỷ** (`cancel_subscription`, `:817`): đặt `Cancelled`, `cancelation_date = hôm nay`; nếu đang `Active` và lập vào cuối kỳ thì **lập hoá đơn lẻ** từ đầu kỳ đến ngày huỷ (tính theo tỷ lệ nếu `prorate`).
  **Khởi động lại** (`restart_subscription`, `:839`): chỉ khi `Cancelled`; thành `Active`, xoá `cancelation_date`, đặt lại kỳ từ hôm nay.
- **Tỷ lệ theo ngày** (`get_prorata_factor`, `:995`): `(nowdate() − đầu kỳ + 1) / (cuối kỳ − đầu kỳ + 1)`; tiền trả trước (`is_prepaid`) thì luôn 1. **Lưu ý**: hàm dùng `nowdate()` chứ không dùng ngày huỷ truyền vào:
  chạy bù cho quá khứ cho ra hệ số của hôm nay. Erp2 làm theo ý định (tính theo ngày huỷ hoặc ngày xử lý) và ghi vào "Chỗ chưa chắc" 5.
- **Gắn với hoá đơn**: hoá đơn sinh ra có `subscription`, `from_date`, `to_date` của kỳ (trường `subscription` của hoá đơn **chuyển từ Không làm sang GĐ2**, mục 11); mọi hoá đơn của thuê bao tìm theo `subscription`.
  Hook `trigger_invoice_update_for_subscriptions` (`hooks.py:678` liệt kê `Sales Invoice`, `Purchase Invoice`, `Payment Request`, `POS Invoice`) chạy khi hoá đơn đổi trạng thái hoặc phiếu thu duyệt: cập nhật trạng thái thuê bao
  (`force_fetch_subscription_updates`, `:854`).

**Sinh hoá đơn** (`create_invoice`, `:460`, và các hàm `_...`): hoá đơn bán (khách) hoặc hoá đơn mua (nhà cung cấp), `posting_date` = ngày xử lý (`_invoice_posting_date`, `:499`); đối tượng và tiền tệ (`_set_invoice_party`, `_set_invoice_currency`);
chiều kế toán và bộ phận từ thuê bao và gói; dòng hàng từ các gói (`get_items_from_plans`, `:590`: mỗi gói một dòng, `qty` từ chi tiết, `rate` từ `get_plan_rate`, mặc định bộ phận và chiều từ `get_plan_dimensions`, `:1009`);
thuế theo mẫu thuế bán hoặc mua (`_apply_taxes`, `:531`); lịch thanh toán **một dòng 100 %** hạn `ngày lập + days_until_due` khi `days_until_due > 0` (`_apply_payment_schedule`, `:545`); giảm giá thêm (`_apply_discounts`, `:557`);
duyệt luôn nếu `submit_invoice` (`_finalize_invoice`, `:571`).

**Ví dụ.** Gói "Phí quản trị hằng tháng", `Fixed Rate` 5 000 000, kỳ 1 tháng; thuê bao bắt đầu 01/01/2026, lập hoá đơn cuối kỳ, hạn 15 ngày; thuế bán 10 %.
Ngày 31/01/2026 job chạy: kỳ 01/01 đến 31/01 chưa có hoá đơn → lập hoá đơn bán 5 500 000 (net 5 000 000, thuế 500 000), `from_date = 01/01`, `to_date = 31/01`, hạn 15/02, đã duyệt. Bút toán (theo luật hoá đơn bán, [hoa-don.md](hoa-don.md)):
Dr 131 5 500 000 / Cr 511 5 000 000 / Cr 3331 500 000. `next_billing_period` = 01/02 đến 28/02.
Nếu khách huỷ ngày 10/03 giữa kỳ 01/03 đến 31/03 (thuê bao đang `Active`, lập cuối kỳ, bật `prorate`): hoá đơn lẻ = 5 000 000 × 10 / 31 = **1 612 903** (làm tròn), không lập tiếp.

#### Việc nền

Xem mục 5.6.

#### Quyền

ERPNext: System Manager, Accounts Manager, Accounts User: đọc, sửa, tạo, xoá, xuất, báo cáo (không duyệt). Đề xuất erp2: `doc.subscription` (kế toán viên: đọc, tạo, sửa); huỷ và khởi động lại dùng quyền sửa.
Hoá đơn sinh ra chịu luật quyền của hoá đơn; việc nền chạy nhân danh người tạo thuê bao.

### 5.2 `subscription_plan_detail` — Gói trong thuê bao (Subscription Plan Detail)

| fieldname | Label ERPNext | Nhãn tiếng Việt | Kiểu | Options           | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                             | GĐ  |
| --------- | ------------- | --------------- | ---- | ----------------- | -------- | -------- | ------------------------------------- | --------------------------------------------- | --- |
| `qty`     | Quantity      | Số lượng        | Int  |                   | có       |          |                                       | bắt buộc                                      | 2   |
| `plan`    | Plan          | Gói             | Link | Subscription Plan | có       |          |                                       | bắt buộc; không trùng gói trong cùng thuê bao | 2   |

### 5.3 `subscription_plan` — Gói thuê bao (Subscription Plan)

Danh mục, `autoname = field:plan_name`.

| fieldname                | Label ERPNext               | Nhãn tiếng Việt       | Kiểu     | Options                                         | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`                                      | Chỉ đọc / tự tính                                                                          | GĐ        |
| ------------------------ | --------------------------- | --------------------- | -------- | ----------------------------------------------- | -------- | -------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------- |
| `plan_name`              | Plan Name                   | Tên gói               | Data     |                                                 | có       |          |                                                                            | duy nhất; tên bản ghi                                                                      | 2         |
| `currency`               | Currency                    | Tiền tệ               | Link     | Currency                                        | có       |          |                                                                            | bắt buộc                                                                                   | 2         |
| `item`                   | Item                        | Mặt hàng hoặc dịch vụ | Link     | Item                                            | có       |          |                                                                            | bắt buộc; mặt hàng hay dịch vụ trong danh mục mặt hàng                                     | 2         |
| `price_determination`    | Subscription Price Based On | Cách tính giá         | Select   | Fixed Rate / Based On Price List / Monthly Rate | có       |          |                                                                            | Fixed Rate, Based On Price List, Monthly Rate; `get_plan_rate` (`subscription_plan.py:46`) | 2         |
| `cost`                   | Cost                        | Đơn giá               | Currency | currency                                        |          |          | dep: eval:['Fixed Rate', 'Monthly Rate'].includes(doc.price_determination) | chỉ khi Fixed Rate hoặc Monthly Rate                                                       | 2         |
| `price_list`             | Price List                  | Bảng giá              | Link     | Price List                                      |          |          | dep: eval:doc.price_determination=="Based On Price List"                   | chỉ khi Based On Price List; lấy giá bán hoặc mua theo bảng giá                            | 2         |
| `billing_interval`       | Billing Interval            | Đơn vị chu kỳ         | Select   | Day / Week / Month / Year                       | có       | `Day`    |                                                                            | Day, Week, Month, Year; mặc định Day                                                       | 2         |
| `billing_interval_count` | Billing Interval Count      | Số đơn vị mỗi chu kỳ  | Int      |                                                 | có       | `1`      |                                                                            | bắt buộc, mặc định 1, `>= 1` (`validate_interval_count`)                                   | 2         |
| `payment_gateway`        | Payment Gateway             | Cổng thanh toán       | Link     | Payment Gateway Account                         |          |          |                                                                            | Không làm: cổng chưa chọn nhà cung cấp; trỏ `payment_gateway_account` (không làm)          | Không làm |
| `cost_center`            | Cost Center                 | Bộ phận               | Link     | Cost Center                                     |          |          |                                                                            | bộ phận của dòng hoá đơn                                                                   | 2         |
| `product_price_id`       | Product Price ID            | Mã giá sản phẩm       | Data     |                                                 |          |          |                                                                            | Không làm: mã giá của nhà cung cấp cổng (Stripe)                                           | Không làm |

#### Luật kiểm và tính tự động

- `validate_interval_count` (`subscription_plan.py:40`): `billing_interval_count >= 1`.
- **Đơn giá** (`get_plan_rate`, `:46`): `Fixed Rate` lấy `cost`; `Based On Price List` lấy giá theo bảng giá (bán hoặc mua tuỳ thuê bao) của mặt hàng, nhân số lượng; `Monthly Rate` lấy `cost × số tháng trọn trong kỳ (từ ngày đầu đến ngày cuối, tính cả tháng lẻ)`; nếu `prorate` của cài đặt bật thì **trừ** `cost × get_prorate_factor` (`:96`) để bù phần tháng lẻ.
  `Fixed Rate` và `Based On Price List` nhân thẳng `prorate_factor` do thuê bao truyền vào (1 khi kỳ trọn).
- Đơn vị chu kỳ: `Day`, `Week`, `Month`, `Year`.

#### Quyền

ERPNext: System Manager, Accounts Manager, Accounts User: đọc, sửa, tạo, xoá, xuất, báo cáo. Đề xuất erp2: danh mục `doc.subscriptionPlan`.

### 5.4 `subscription_invoice` — Hoá đơn của thuê bao (Subscription Invoice)

**Cả bảng Không làm** (2 trường): đây là doctype **di sản** của ERPNext (`document_type`, `invoice`), không còn nơi nào ghi bản ghi mới; hoá đơn gắn thuê bao qua trường `subscription` của chính hoá đơn (xem `subscription.invoices`, `:759`).

| fieldname       | Label ERPNext | Nhãn tiếng Việt | Kiểu         | Options       | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                          | GĐ        |
| --------------- | ------------- | --------------- | ------------ | ------------- | -------- | -------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------- |
| `document_type` | Document Type | Loại chứng từ   | Link         | DocType       |          |          |                                       | không sao chép; chỉ đọc; Không làm: doctype di sản của ERPNext, hoá đơn gắn thuê bao qua trường `subscription` của hoá đơn | Không làm |
| `invoice`       | Invoice       | Hoá đơn         | Dynamic Link | document_type |          |          |                                       | không sao chép; chỉ đọc; Không làm: như trên                                                                               | Không làm |

### 5.5 `subscription_settings` — Cài đặt thuê bao (Subscription Settings)

Cài đặt đơn (`issingle`), thuộc **quyền `accounting.settings`**, nằm ở Cài đặt hệ thống kế toán.

| fieldname            | Label ERPNext                          | Nhãn tiếng Việt | Kiểu  | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                      | GĐ  |
| -------------------- | -------------------------------------- | --------------- | ----- | ------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------ | --- |
| `grace_period`       | Grace Period                           | Số ngày ân hạn  | Int   |         |          | `1`      |                                       | mặc định 1                                                                                             | 2   |
| `cancel_after_grace` | Cancel Subscription After Grace Period | Huỷ sau ân hạn  | Check |         |          | `0`      |                                       | mặc định 0; bật thì thuê bao quá ân hạn thành Cancelled thay vì Unpaid                                 | 2   |
| `prorate`            | Prorate                                | Tính theo tỷ lệ | Check |         |          | `1`      |                                       | mặc định 1; kỳ lẻ lúc huỷ hoặc đổi gói tính theo số ngày (`get_prorata_factor`, `subscription.py:995`) | 2   |

Luật: hoá đơn hiện tại chưa trả và ngày xét sau hạn thanh toán là **quá hạn** (`current_invoice_is_past_due`, `subscription.py:351`); ngày xét sau `hạn + grace_period` ngày là **quá ân hạn** (`is_past_grace_period`, `:341`) và thuê bao thành `Unpaid`,
hoặc `Cancelled` khi `cancel_after_grace = 1` (`get_status_for_past_grace_period`, `:332`); quá hạn mà chưa quá ân hạn là `Grace Period`. `prorate` điều khiển hoá đơn lẻ khi huỷ giữa kỳ (mục 5.1).
Quyền ERPNext: System Manager, Accounts Manager, Accounts User: đọc, sửa, tạo, xoá. Đề xuất erp2: `accounting.settings`.

### 5.6 `process_subscription` — Chạy lập hoá đơn thuê bao (Process Subscription)

Doctype có duyệt, **ngoài danh sách S4 nhưng là đường chạy của thuê bao**: duyệt một phiếu thì chạy lập hoá đơn cho thuê bao.

| fieldname      | Label ERPNext | Nhãn tiếng Việt | Kiểu | Options              | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                         | GĐ        |
| -------------- | ------------- | --------------- | ---- | -------------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------- | --------- |
| `amended_from` | Amended From  | Sửa từ          | Link | Process Subscription |          |          |                                       | không sao chép; chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa | Không làm |
| `posting_date` | Posting Date  | Ngày xử lý      | Date |                      | có       |          |                                       | bắt buộc; ngày chạy lập hoá đơn                                           | 2         |
| `subscription` | Subscription  | Thuê bao        | Link | Subscription         |          |          |                                       | bỏ trống = mọi thuê bao đang chạy; có thì chỉ thuê bao này                | 2         |

#### Luật và việc nền (mục 5.1 trỏ về đây)

- `on_submit` (`process_subscription.py:25`) → `process_all_subscription` (`:28`): lấy mọi thuê bao **chưa `Cancelled`** (hoặc đúng thuê bao ghi trong phiếu); chia nhóm 500; mỗi nhóm xếp một việc `subscription.process_all`
  vào hàng đợi `long`, `enqueue_after_commit = True`.
- `process_all` (`subscription.py:1041`) xử lý lần lượt từng thuê bao của nhóm và **commit sau mỗi thuê bao**; lỗi xác thực (`ValidationError`) của một thuê bao hoàn tác riêng thuê bao đó và ghi nhật ký "Subscription failed", các thuê bao khác vẫn chạy. Lỗi loại khác không được bắt.
- **Hằng ngày** (`hooks.py:570`: `scheduler_events.daily` → `create_subscription_process`, `process_subscription.py:46`): tạo và duyệt một phiếu Process Subscription ngày hôm nay cho tất cả thuê bao.
- **Erp2 làm bằng jobs (lệch có ghi):**
  1. Không giữ doctype chạy bằng "duyệt": một **lịch hằng ngày** (ScheduleExecutor) xếp một **JobExecutor** `erp2/subscription-process`, và nút "Chạy ngay" trên màn hình thuê bao cho một thuê bao hoặc tất cả (cùng JobExecutor).
     Bảng `processSubscription` vẫn có, ghi lại mỗi lần chạy (ngày xử lý, thuê bao hoặc "tất cả", số hoá đơn đã lập, số lỗi) làm **nhật ký chạy**; không bắt người dùng duyệt phiếu.
  2. Mỗi thuê bao một giao dịch. Idempotent nhờ khoá chống trùng của `is_current_invoice_generated` (hoá đơn đã có cho kỳ thì bỏ qua), nên chạy lại hoặc hai tiến trình cùng nhận không lập hoá đơn thứ hai.
  3. Chia nhóm 500 thuê bao mỗi việc con; hàng đợi chung của `@nocobase/jobs`, không có hàng riêng.
  4. Hoá đơn lập xong có thể trả `Trialing`, `Grace Period` và các trạng thái khác như `set_subscription_status`.
- Quyền ERPNext: System Manager, Accounts Manager, Accounts User: đọc, sửa, tạo, xoá, duyệt, huỷ, sửa đổi, xuất, báo cáo. Đề xuất erp2: nút "Chạy ngay" cần `doc.subscription` sửa; lịch hằng ngày chạy nhân danh hệ thống.

---

## 6. Khuôn báo cáo tài chính

Khuôn báo cáo tài chính (Financial Report Template) là cách ERPNext **vẽ báo cáo** (bảng cân đối, báo cáo kết quả, lưu chuyển tiền tệ, tỷ số) bằng **dòng khai báo**: mỗi dòng hoặc lấy số từ nhóm tài khoản, hoặc tính từ các dòng khác bằng công thức.
Ba báo cáo chuẩn (`balance_sheet`, `profit_and_loss_statement`, `cash_flow`) và `custom_financial_statement` giao cho **engine** (`financial_report_engine.py`) khi có chọn khuôn.

### 6.1 `account_category` — Nhóm tài khoản (Account Category)

Danh mục các **nhóm tài khoản trên báo cáo tài chính** (ngoài danh sách S4 nhưng dòng khuôn lọc theo nó). `autoname = field:account_category_name`. Cột `account.account_category` đã có ở GĐ1 ([khai-bao.md](khai-bao.md), mục Account, GĐ2).

| fieldname               | Label ERPNext         | Nhãn tiếng Việt    | Kiểu       | Options                                       | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                  | GĐ  |
| ----------------------- | --------------------- | ------------------ | ---------- | --------------------------------------------- | -------- | -------- | ------------------------------------- | ---------------------------------------------------------------------------------- | --- |
| `account_category_name` | Account Category Name | Tên nhóm tài khoản | Data       |                                               | có       |          |                                       | duy nhất; tên bản ghi; đổi tên thì cập nhật công thức dùng tên cũ (`after_rename`) | 2   |
| `description`           | Description           | Mô tả              | Small Text |                                               |          |          |                                       | ghi chú                                                                            | 2   |
| `root_type`             | Root Type             | Loại gốc           | Select     | Asset / Liability / Income / Expense / Equity |          |          |                                       | Asset, Liability, Income, Expense, Equity                                          | 2   |

- Danh sách chuẩn ERPNext: **29 nhóm** trong `erpnext/accounts/financial_report_template/account_categories.json` (nạp cùng khuôn mẫu, `import_account_categories`). Không bắt buộc dùng đủ; mỗi hệ thống tài khoản chọn các nhóm hợp mình.
- `after_rename`: đổi tên nhóm thì sửa mọi dòng khuôn dùng tên cũ trong bộ lọc (`FormulaFieldUpdater`, `financial_report_engine.py:973`).
- **Erp2:** bộ nhóm tài khoản khởi tạo cho TT99 do việc build B16 soạn (đối chiếu các chỉ tiêu TT99 ở [he-thong-tai-khoan-tt99.md](he-thong-tai-khoan-tt99.md)); `chart.ts:58` đã đọc khoá `account_category` trên mỗi nút của hệ thống tài khoản,
  nên chỉ cần điền thêm vào `server/accounting/charts/vn_tt99_2025.json` (hiện **chưa có nút nào ghi `account_category`**) và có bảng đích.
- Quyền ERPNext: Accounts User, Accounts Manager: đọc, sửa, tạo, xoá, xuất, báo cáo; Auditor: đọc. Đề xuất erp2: `accounting.settings`.

### 6.2 `financial_report_template` — Khuôn báo cáo tài chính

Danh mục, không duyệt, `autoname = field:template_name`, `title_field = template_name`.

| fieldname       | Label ERPNext       | Nhãn tiếng Việt   | Kiểu   | Options                                                                            | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                         | GĐ        |
| --------------- | ------------------- | ----------------- | ------ | ---------------------------------------------------------------------------------- | -------- | -------- | ------------------------------------- | ----------------------------------------------------------------------------------------- | --------- |
| `template_name` | Template Name       | Tên khuôn         | Data   |                                                                                    | có       |          |                                       | duy nhất; tên bản ghi                                                                     | 2         |
| `report_type`   | Report Type         | Loại báo cáo      | Select | Profit and Loss Statement / Balance Sheet / Cash Flow / Custom Financial Statement | có       |          |                                       | bắt buộc; Profit and Loss Statement, Balance Sheet, Cash Flow, Custom Financial Statement | 2         |
| `module`        | Module (for Export) | Phân hệ (để xuất) | Link   | Module Def                                                                         |          |          | dep: eval:frappe.boot.developer_mode  | Không làm: chỉ hiện khi bật chế độ nhà phát triển, dùng xuất khuôn ra tệp của ERPNext     | Không làm |
| `rows`          | Report Line Items   | Dòng báo cáo      | Table  | Financial Report Row                                                               |          |          |                                       | bảng con `financial_report_row`                                                           | 2         |
| `disabled`      | Disabled            | Tắt               | Check  |                                                                                    |          | `0`      |                                       | khuôn tắt thì không chọn được ở báo cáo                                                   | 2         |

#### Luật kiểm và tính tự động

- `before_validate` (`financial_report_template.py:34`) → `clear_hidden_fields` (`:44`): xoá `balance_type` khi nguồn không phải Account Data; xoá `calculation_formula` khi nguồn là dòng trống, ngắt cột, ngắt phần.
- `validate` (`:54`): chạy bộ kiểm `TemplateValidator` (`financial_report_validation.py:130`):
  - mã dòng (`_validate_reference_codes`, `:170`): khớp `^[A-Za-z][A-Za-z0-9_]*$`, không trùng, không là từ khoá Python hay tên hàm công thức (`abs`, `round`, `min`, `max`, `sum`, `sqrt`, `pow`, `ceil`, `floor`);
  - trường bắt buộc (`_validate_required_fields`, `:212`): Account Data cần `balance_type` và bộ lọc; Calculated Amount cần công thức;
  - **vòng phụ thuộc** (`_validate_circular_dependencies`, `:267`): công thức tham chiếu vòng bị chặn;
  - công thức (`CalculationFormulaValidator`, `:314`): cú pháp hợp lệ; chỉ dùng tên là mã dòng khác hoặc hàm trong danh sách; cấm biểu thức gán `:=` và `lambda` (`:366`);
  - bộ lọc tài khoản (`AccountFilterValidator`, `:450`): mỗi điều kiện đúng dạng `[trường, toán tử, giá trị]`, trường phải là cột của bảng Tài khoản, toán tử thuộc danh sách của Frappe;
  - Custom API (`:578`): phương thức phải whitelisted và cho phép GET (`get_valid_api_method`, `:40`). **Không làm ở erp2** (không có cơ chế gọi mã tuỳ ý; xem 6.3).
- `on_update` (`:59`) và `on_trash` (`:62`): xuất và xoá tệp khuôn ở chế độ nhà phát triển (`module`): **Không làm**.
- **Khuôn chuẩn** (`sync_financial_report_templates`, `:139`): khi tạo hệ thống tài khoản cho công ty, nạp **6 khuôn** từ thư mục `erpnext/accounts/financial_report_template/`: `standard_balance_sheet_(ifrs)`, `standard_profit_and_loss_(ifrs)`,
  `standard_cash_flow_statement_(ifrs)`, `horizontal_balance_sheet_(columnar)`, `horizontal_profit_and_loss_(columnar)`, `financial_ratios_analysis`. Hệ thống tài khoản có cờ `disable_default_financial_report_template` thì **bỏ khuôn của ERPNext** để dùng khuôn của vùng (`:152`).
  Khuôn của ERPNext là IFRS; **erp2 dùng khuôn TT99** (B01, B02, B03, mục 6.5), nên `disable_default_financial_report_template = true` cho hệ thống TT99 và seed khuôn TT99 riêng.

#### Quyền

ERPNext: Accounts Manager: đọc, sửa, tạo, xoá, xuất, báo cáo; Accounts User và Auditor: chỉ đọc. Đề xuất erp2: sửa khuôn thuộc `accounting.settings`; xem báo cáo từ khuôn thuộc `accounting.reports`.

### 6.3 `financial_report_row` — Dòng khuôn báo cáo

Bảng con của khuôn. Thứ tự dòng chính là thứ tự hiển thị.

| fieldname             | Label ERPNext                   | Nhãn tiếng Việt                 | Kiểu   | Options                                                                                   | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`                                                                                                                                                                                                                                 | Chỉ đọc / tự tính                                                                                                                                      | GĐ        |
| --------------------- | ------------------------------- | ------------------------------- | ------ | ----------------------------------------------------------------------------------------- | -------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| `reference_code`      | Line Reference                  | Mã dòng                         | Data   |                                                                                           |          |          |                                                                                                                                                                                                                                                                       | tên dùng trong công thức; bắt đầu bằng chữ, gồm chữ số và gạch dưới, không trùng, không là từ khoá hoặc tên hàm (`financial_report_validation.py:170`) | 2         |
| `display_name`        | Display Name                    | Tên hiển thị                    | Data   |                                                                                           |          |          |                                                                                                                                                                                                                                                                       | chữ hiện ở cột đầu                                                                                                                                     | 2         |
| `indentation_level`   | Indent Level                    | Mức thụt lề                     | Int    |                                                                                           |          |          |                                                                                                                                                                                                                                                                       | 0 trở lên                                                                                                                                              | 2         |
| `data_source`         | Data Source                     | Nguồn dữ liệu                   | Select | Account Data / Calculated Amount / Custom API / Blank Line / Column Break / Section Break |          |          |                                                                                                                                                                                                                                                                       | Account Data, Calculated Amount, Custom API, Blank Line, Column Break, Section Break; Custom API Không làm (xem 8.3)                                   | 2         |
| `balance_type`        | Balance Type                    | Loại số dư                      | Select | Opening Balance / Closing Balance / Period Movement (Debits - Credits)                    |          |          | dep: eval:doc.data_source == 'Account Data'; mand: eval:doc.data_source == 'Account Data'                                                                                                                                                                             | chỉ và bắt buộc khi Account Data; Opening Balance, Closing Balance, Period Movement (Debits - Credits); xoá khi đổi nguồn (`before_validate`)          | 2         |
| `bold_text`           | Bold Text                       | In đậm                          | Check  |                                                                                           |          | `0`      |                                                                                                                                                                                                                                                                       | mặc định 0                                                                                                                                             | 2         |
| `italic_text`         | Italic Text                     | In nghiêng                      | Check  |                                                                                           |          | `0`      |                                                                                                                                                                                                                                                                       | mặc định 0                                                                                                                                             | 2         |
| `hidden_calculation`  | Hidden Line (Internal Use Only) | Dòng ẩn (chỉ để tính)           | Check  |                                                                                           |          | `0`      |                                                                                                                                                                                                                                                                       | dòng tính nhưng không hiện (`_should_show_row`, `financial_report_engine.py:1627`)                                                                     | 2         |
| `hide_when_empty`     | Hide If Zero                    | Ẩn khi bằng 0                   | Check  |                                                                                           |          | `0`      |                                                                                                                                                                                                                                                                       | ẩn khi mọi kỳ có `\\                                                                                                                                   | giá trị\\ | <= 0,01` | 2   |
| `reverse_sign`        | Reverse Sign                    | Đảo dấu                         | Check  |                                                                                           |          | `0`      |                                                                                                                                                                                                                                                                       | nhân −1 giá trị dòng (từng tài khoản với Account Data, kết quả với Calculated Amount)                                                                  | 2         |
| `calculation_formula` | Formula or Account Filter       | Công thức hoặc bộ lọc tài khoản | Code   |                                                                                           |          |          | dep: eval: (doc.data_source === "Account Data" && doc.advanced_filtering) \|\| ["Calculated Amount", "Custom API"].includes(doc.data_source); ; mand: eval:doc.data_source != 'Blank Line' && doc.data_source != 'Column Break' && doc.data_source != 'Section Break' | bắt buộc trừ dòng trống, ngắt cột, ngắt phần; Account Data thì là bộ lọc JSON, Calculated Amount thì là công thức, Custom API thì là đường dẫn hàm     | 2         |
| `include_in_charts`   | Include in Charts               | Đưa vào biểu đồ                 | Check  |                                                                                           |          | `0`      |                                                                                                                                                                                                                                                                       | mặc định 0                                                                                                                                             | 2         |
| `color`               | Color                           | Màu                             | Color  |                                                                                           |          |          |                                                                                                                                                                                                                                                                       | màu chữ của dòng                                                                                                                                       | 2         |
| `fieldtype`           | Value Type                      | Kiểu giá trị                    | Select | Currency / Float / Int / Percent                                                          |          |          |                                                                                                                                                                                                                                                                       | Currency, Float, Int, Percent; để trống = tiền                                                                                                         | 2         |
| `advanced_filtering`  | Advanced Filtering              | Lọc nâng cao                    | Check  |                                                                                           |          | `0`      | dep: eval: doc.data_source === "Account Data"                                                                                                                                                                                                                         | chỉ khi Account Data; tự bật khi bộ lọc có `or` hoặc lồng nhau (`financial_report_template.js`)                                                        | 2         |

**Các loại nguồn dữ liệu (`data_source`):**

| Nguồn               | Dùng để                                                         | Giá trị lấy từ                                                                                                        |
| ------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Account Data`      | dòng lấy số từ tài khoản                                        | `calculation_formula` là **bộ lọc tài khoản**; `balance_type` chọn số dư đầu kỳ, số dư cuối kỳ hay phát sinh trong kỳ |
| `Calculated Amount` | dòng tính                                                       | `calculation_formula` là **công thức** trên mã các dòng khác                                                          |
| `Custom API`        | số từ hàm tuỳ biến                                              | **Không làm** (cần gọi hàm Python đã whitelist); xem "Chỗ chưa chắc" 6                                                |
| `Blank Line`        | dòng trống                                                      | không có giá trị                                                                                                      |
| `Column Break`      | ngắt cột (bố cục hai cột: tài sản bên trái, nguồn vốn bên phải) | không có                                                                                                              |
| `Section Break`     | ngắt phần (gom nhóm có tiêu đề)                                 | không có                                                                                                              |

**Bộ lọc tài khoản** (`FilterExpressionParser`, `financial_report_engine.py:803`): chuỗi JSON hoặc một điều kiện `[trường, toán tử, giá trị]`, hoặc `{"and": [...]}` / `{"or": [...]}` (có thể lồng). Toán tử: `=`, `!=`, `<`, `>`, `<=`, `>=`,
`in`, `not in`, `like`, `not like`, `ilike`, `regex`, `between`, `is`, `timespan` (bản đồ toán tử của Frappe). Trường phải là cột của Tài khoản (ví dụ `account_category`, `root_type`, `account_type`, `name`, `parent_account`, `is_group`).
`like` không có dấu `%` thì tự bọc `%…%` (`:877`). Lọc theo `account_category` hay `root_type` chọn đúng tài khoản lá thoả; bật `advanced_filtering` khi bộ lọc có `or` hoặc lồng. `get_filtered_accounts` (`:478`, `:1050`) lấy cả
**con cháu** của tài khoản nhóm khớp (`get_children_accounts`, `:1063`).

**Công thức** (`FormulaCalculator`, `:1320`): biểu thức đại số trên mã dòng (tên biến = `reference_code`), phép `+ − × / ()`, hàm `abs`, `round`, `min`, `max`, `sum`, `sqrt`, `pow`, `ceil`, `floor`. Chạy riêng từng kỳ
(`_evaluate_for_period`, `:1354`), mỗi kỳ có bản đồ mã → giá trị. **Chia cho 0 là lỗi** (báo tên dòng), không trả 0. Giá trị dòng ẩn vẫn dùng được trong công thức.
Erp2 **không** chạy mã tuỳ ý: công thức đi qua **bộ phân tích biểu thức an toàn** riêng (chỉ số, tên dòng, phép toán và các hàm trên; không gọi hàm khác, không thuộc tính, không chuỗi), dùng chung với luật công thức của luật ngân hàng
([gd2-ngan-hang.md](gd2-ngan-hang.md), mục 4.6).

### 6.4 Engine tính dòng (từng bước)

`FinancialReportEngine.execute` (`financial_report_engine.py:213`) chạy theo thứ tự:

1. **Kiểm bộ lọc** (`_validate_filters`, `:230`): bắt buộc `report_template` và `filter_based_on`; nếu `Date Range` thì thêm `period_start_date`, `period_end_date`; nếu `Fiscal Year` thì thêm `from_fiscal_year`, `to_fiscal_year`.
   Không hỗ trợ (chỉ báo, không chặn): `presentation_currency`, chế độ xem Margin, `group_by_dimension`.
2. **Khởi tạo** (`_initialize_context`, `:281`): lập danh sách kỳ (`get_period_list`) theo `periodicity` (Monthly, Quarterly, Half-Yearly, Yearly) và `accumulated_values`; nạp khuôn, dòng, và thứ tự xử lý.
3. **Thu dữ liệu** (`collect_financial_data`, `:318`; `DataCollector`, `:367`): gom **mọi bộ lọc của dòng Account Data** thành một lượt truy vấn (`collect_all_data`, `:389`) rồi `FinancialQueryBuilder` (`:503`) lấy số dư:
   - **Số dư đầu kỳ** (`_get_opening_balances`, `:545`): lấy từ **Phiếu kết chuyển cuối kỳ gần nhất đã duyệt** và bảng `Account Closing Balance` (`_get_closing_balances`, `:576`), cộng **phát sinh khoảng hở** từ ngày sau phiếu đến đầu kỳ (`_get_gap_movements`, `:635`);
     không có phiếu kết chuyển hoặc bật `ignore_account_closing_balance` thì cộng thẳng sổ cái (`_get_opening_balances_from_gl`, `:626`). Có `_rebase_closing_balances` (`:600`) khi kỳ báo cáo bắt đầu giữa năm.
   - **Phát sinh** (`_get_gl_movements`, `:654`) và **số dư chạy** (`_calculate_running_balances`, `:691`): cộng dồn từng kỳ; `accumulated_values` bật thì kỳ sau cộng dồn kỳ trước (`_handle_balance_accumulation`, `:717`).
   - **Bộ lọc chung** (`_apply_standard_filters`, `:735`): bỏ bút toán đã bị huỷ; **bỏ bút toán kết chuyển (Phiếu kết chuyển cuối kỳ)** trừ tài khoản `closing_account_head`; xử lý `is_opening`; lọc theo `project`, `cost_center`, `finance_book`
     (kèm `include_default_book_entries`) và các chiều kế toán; tôn trọng quyền xem dữ liệu của người dùng (`_execute_with_permissions`, `:789`).
4. **Xử lý dòng** (`RowProcessor`, `:1140`; `process_all_rows`, `:1152`) theo thứ tự `DependencyResolver` (`:1236`): sắp xếp topo (`_topological_sort`, `:1283`): dòng Custom API, rồi dòng Account Data, rồi dòng Calculated Amount (đúng thứ tự phụ thuộc), rồi dòng bố cục.
   - **Account Data** (`_process_account_row`, `:1184`): với mỗi tài khoản khớp bộ lọc lấy giá trị theo `balance_type`: `Opening Balance` (đầu kỳ), `Closing Balance` (cuối kỳ), `Period Movement (Debits - Credits)` (nợ trừ có trong kỳ); cộng các tài khoản lại; **`reverse_sign` nhân −1 từng tài khoản** trước khi cộng
     (`AccountData.reverse_values`, `:122`).
   - **Calculated Amount** (`_process_formula_row`, `:1217`): tính công thức mỗi kỳ; `reverse_sign` nhân −1 **kết quả**.
   - Dòng trống, ngắt cột, ngắt phần: không giá trị (`:1226` đến `:1232`).
5. **Định dạng** (`DataFormatter`, `:1407`; `SegmentOrganizer`, `:1520`): chia dòng thành **phần** (`Section Break`) và **đoạn** (`Column Break`); `hidden_calculation` ẩn dòng chỉ-để-tính; `hide_when_empty` ẩn dòng khi **mọi kỳ có `|giá trị| <= 0,01`**
   (`_should_show_row`, `:1627`); dòng trống luôn hiện. In đậm, in nghiêng, màu, mức thụt lề, kiểu giá trị (`fieldtype`: Currency, Float, Int, Percent) đi từ dòng (`FormattingEngine`, `:1468`).
   `show_account_details = Account Breakdown` mở từng tài khoản lá dưới mỗi dòng Account Data (`_expand_segments_with_details`, `:1453`).
6. **Chế độ xem Growth** (`GrowthViewTransformer`): thay số bằng % tăng trưởng giữa các kỳ. **Biểu đồ** (`ChartDataGenerator`): chỉ các dòng `include_in_charts`.

Bộ lọc báo cáo (`report/custom_financial_statement`): `report_template`, `filter_based_on` (Date Range hoặc Fiscal Year), `period_start_date`, `period_end_date`, `from_fiscal_year`, `to_fiscal_year`, `periodicity`, `accumulated_values`, `show_account_details`,
`selected_view` (Report, Growth), cùng `project`, `cost_center`, `finance_book`, `include_default_book_entries`, các chiều, `ignore_account_closing_balance`. Ba báo cáo chuẩn `balance_sheet`, `profit_and_loss_statement`, `cash_flow` **gọi engine** khi có chọn `report_template`.

**Ví dụ (kết quả kinh doanh rút gọn).** Khuôn có bốn dòng:

| Mã             | Nguồn                       | Bộ lọc hoặc công thức                           | Loại số dư         | Đảo dấu |
| -------------- | --------------------------- | ----------------------------------------------- | ------------------ | :-----: |
| `doanh_thu`    | Account Data                | `["account_category","=","Doanh thu bán hàng"]` | Phát sinh trong kỳ |   có    |
| `gia_von`      | Account Data                | `["account_category","=","Giá vốn hàng bán"]`   | Phát sinh trong kỳ |  không  |
| `lai_gop`      | Calculated Amount           | `doanh_thu - gia_von`                           |                    |  không  |
| `bien_lai_gop` | Calculated Amount (Percent) | `lai_gop / doanh_thu * 100`                     |                    |  không  |

Kỳ tháng 11: tài khoản 511 có phát sinh Có 800 000 000 (nợ trừ có = −800 000 000); `reverse_sign` đổi thành `doanh_thu` = **800 000 000**. Tài khoản 632 có phát sinh Nợ 520 000 000 → `gia_von` = **520 000 000**.
`lai_gop` = 800 000 000 − 520 000 000 = **280 000 000**; `bien_lai_gop` = 280 000 000 / 800 000 000 × 100 = **35 %**. Nếu `doanh_thu` = 0 thì dòng `bien_lai_gop` báo lỗi chia cho 0 chứ không hiện 0.

### 6.5 Nối vào báo cáo tài chính TT99 của erp2

- Báo cáo B01 (tình hình tài chính), B02 (kết quả hoạt động kinh doanh), B03 (lưu chuyển tiền tệ) hiện **chưa có**; trang báo cáo ở `server/accounting/reports/` mới có sổ cái, bảng cân đối số phát sinh, tuổi nợ, thuế.
  Khuôn báo cáo là **cách duy nhất** build B16 làm B01, B02, B03: mỗi chỉ tiêu TT99 là một dòng khuôn; mã chỉ tiêu (ví dụ "100", "110") làm `reference_code` có tiền tố (`ms_100`) vì mã phải bắt đầu bằng chữ.
- Hai loại số cần thêm ở B03 (lưu chuyển tiền tệ theo phương pháp trực tiếp hoặc gián tiếp): ERPNext tính lưu chuyển tiền tệ trong khuôn IFRS bằng dòng Account Data với `balance_type = Period Movement` kèm bộ lọc `account_type`;
  việc soạn khuôn B03 cho TT99 thuộc B16, không thuộc S4b.
- Mỗi dòng B01 tương ứng một hoặc nhiều tài khoản TT99 (cột `account_category` trên tài khoản nối với nhóm; một chỉ tiêu dùng bộ lọc `in [...]` hoặc `like`).

---

## 7. Thứ tự build và phụ thuộc

Tách đúng bốn việc của [accounting-completion-plan.md](../accounting-completion-plan.md): B13, B14, B16 ở file này (B15 là ngân hàng, xem [gd2-ngan-hang.md](gd2-ngan-hang.md), mục 10).

| Việc                                     | Gồm                                                                                                                                                                    |  Trường GĐ2 | Phụ thuộc                                                                                                                                                                                                  |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **B13** Nhắc nợ và yêu cầu thanh toán    | `dunning_type`, `dunning_letter_text`, `dunning`, `overdue_payment`, `payment_request`, `payment_reference`; cột `dunning`, `payment_request` đã có ở phiếu thanh toán | xem tóm tắt | phiếu thanh toán (GĐ1 xong), hoá đơn bán và mua (GĐ1), plugin thông báo (gửi thư); đường tạo phiếu thu (`get_payment_entry` của phiếu thanh toán)                                                          |
| **B14** Mẫu phiếu, lặp định kỳ, thuê bao | `journal_entry_template(_account)`, `auto_repeat(_day)`, `subscription`, `subscription_plan(_detail)`, `subscription_settings`, `process_subscription`                 | xem tóm tắt | phiếu kế toán (có sẵn); hoá đơn bán và mua; **`@nocobase/jobs` và lịch** (Redis ở sản xuất, [redis-plugins.md](../../../.agents/rules/redis-plugins.md)); mẫu thông báo                                    |
| **B16** Khuôn báo cáo tài chính          | `account_category`, `financial_report_template`, `financial_report_row`, engine, ba báo cáo B01 B02 B03                                                                | xem tóm tắt | kết chuyển cuối kỳ và số dư đóng ([gd2-so-ky-chieu.md](gd2-so-ky-chieu.md)): engine đọc `Account Closing Balance`; hệ thống tài khoản TT99 phải điền `account_category`; chiều kế toán (B11) và `projects` |

**Trạng thái (2026-11-29): B13 phần máy chủ đã build** (nhắc nợ và yêu cầu thanh toán; chi tiết, chỗ lệch ERPNext và việc của giao diện ở `.agents/rules/accounting.md` mục B13). Chưa làm: gửi email/thư, `subscription_plans` (B14).

**Trạng thái (2026-11-29): B14 phần máy chủ đã build** (mẫu phiếu, lặp định kỳ cho phiếu kế toán và phiếu thanh toán, thuê bao, gửi thư nhắc nợ/yêu cầu thanh toán, `subscription_plans`); chi tiết, chỗ lệch ERPNext và việc của giao diện ở `.agents/rules/accounting.md` mục B14. Còn lại: giao diện U11-B14, B16.

Thứ tự đề xuất: **B13 trước B14** vì nhắc nợ chỉ cần phiếu thu có sẵn; **B14 song song B13** về trường nhưng **sau B13** về jobs nếu nhóm muốn một người xử lý jobs một lần; **B16 sau kết chuyển cuối kỳ** (đã ở GĐ2 phần 1)
vì engine dựa vào `Account Closing Balance`. Trong B14: (1) mẫu phiếu (nhỏ, độc lập, ra trước); (2) lặp định kỳ (đụng 4 loại chứng từ, kèm lịch jobs); (3) thuê bao (cần lặp? **không**: thuê bao tự lập hoá đơn,
không qua Auto Repeat; chỉ dùng chung hạ tầng jobs và hai trường `from_date`, `to_date`); (4) chạy thuê bao. Trong B16: (1) `account_category` và điền TT99; (2) khuôn + dòng + bộ kiểm; (3) engine; (4) ba báo cáo + khuôn TT99 seed.

Đo được ở mỗi bước: B13 xong khi tạo được phiếu nhắc nợ từ hoá đơn quá hạn, trả bằng phiếu thu có dòng khấu trừ, và trạng thái về `Resolved`; B14 xong khi mẫu nạp vào phiếu kế toán, lặp tạo đúng một chứng từ mỗi kỳ dù job chạy hai lần,
và thuê bao lập đúng hoá đơn theo ví dụ ở mục 5.1; B16 xong khi B01, B02, B03 TT99 ra số khớp bảng cân đối số phát sinh với mọi chỉ tiêu có tài khoản.

---

## 8. Ảnh hưởng tới phần GĐ1 đã build

### 8.1 Bảng và cột phải thêm hoặc sửa

| Nơi                                                             | Đổi                                                                                                                                                                                          | Việc |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| phiếu thanh toán, bảng con khấu trừ (`payment_entry_deduction`) | cột `dunning` (đã GĐ2 ở [so-va-thanh-toan.md](so-va-thanh-toan.md)) chuyển thành khoá thật tới `dunning`; thêm luật `validate_dunning_deductions` và `update_linked_dunnings`                | B13  |
| phiếu thanh toán, bảng con tham chiếu                           | cột `payment_request` và `payment_request_outstanding`: thành khoá thật tới `paymentRequest`; thêm `update_payment_requests` ở duyệt và huỷ                                                  | B13  |
| phiếu thanh toán, hoá đơn bán, hoá đơn mua, phiếu kế toán       | cột `auto_repeat` (GĐ2): khoá thật tới `autoRepeat`                                                                                                                                          | B14  |
| hoá đơn bán và hoá đơn mua                                      | trường `subscription` **chuyển từ Không làm sang GĐ2** (cột khoá tới `subscription`), cùng `from_date`, `to_date` đã có; sửa bảng trường ở [hoa-don.md](hoa-don.md)                          | B14  |
| phiếu kế toán                                                   | cột `from_template`: khoá thật tới `journalEntryTemplate`; nút "Từ mẫu" và luật nạp (mục 3.1)                                                                                                | B14  |
| phiếu thanh toán (cả hai phía), hoá đơn bán, hoá đơn mua        | gọi `trigger_invoice_update_for_subscriptions` ở `on_submit` và `on_cancel` (hiện **Không làm**, [so-va-thanh-toan.md](so-va-thanh-toan.md) mục luật duyệt); chuyển sang GĐ2                 | B14  |
| tài khoản                                                       | cột `account_category`: khoá thật tới `accountCategory`; thêm `include_in_gross` (đã GĐ2) chỉ lưu                                                                                            | B16  |
| hệ thống tài khoản TT99 (`vn_tt99_2025.json`)                   | thêm khoá `account_category` trên các nút; `chart.ts:58` đã đọc khoá này, nên không sửa bộ nạp, chỉ sửa dữ liệu                                                                              | B16  |
| yêu cầu thanh toán                                              | cột `payment_order` (trỏ doctype Payment Order, ngoài S4): giữ cột, chưa có khoá                                                                                                             | B13  |
| bảng cài đặt kế toán                                            | `fetch_payment_schedule_in_payment_request` (GĐ2) dùng ở mục 2.2; thêm `default_dunning_type` nếu ERPNext có (kiểm khi build: mã lấy loại mặc định theo cờ `is_default`, không có cột riêng) | B13  |

### 8.2 Báo cáo, màn hình đổi

| Nơi                                       | Đổi                                                                                                                                                                                                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| trang hoá đơn bán (danh sách và chi tiết) | nút "Nhắc nợ" khi quá hạn, nút "Yêu cầu thanh toán", cột "Thuê bao" và "Lặp định kỳ"                                                                                                                                                                                   |
| phiếu thu                                 | dòng khấu trừ có `dunning`: nút "Lấy từ nhắc nợ"; nhãn "Yêu cầu thanh toán" ở dòng tham chiếu                                                                                                                                                                          |
| Cài đặt hệ thống kế toán                  | thêm các mục: Loại nhắc nợ, Mẫu phiếu kế toán, Lặp định kỳ, Gói thuê bao, Cài đặt thuê bao, Nhóm tài khoản, Khuôn báo cáo (theo [settings-navigation](../../../.agents/skills/nocobase-app-development/references/settings-navigation.md): không thêm mục sidebar mới) |
| báo cáo kế toán                           | thêm B01, B02, B03 vào danh sách (quyền `accounting.reports`)                                                                                                                                                                                                          |
| thông báo                                 | mẫu thông báo cho: gửi thư nhắc nợ, gửi yêu cầu thanh toán, lặp định kỳ báo email, lặp định kỳ lỗi ([notification-templates.md](../../../.agents/rules/notification-templates.md): đăng ký ở nguồn, xem trước bằng dữ liệu giả)                                        |

### 8.3 Đường ghi sổ

Không thêm đường ghi sổ mới: nhắc nợ, yêu cầu thanh toán, mẫu phiếu, lặp định kỳ, thuê bao và khuôn đều **không tự ghi sổ**. Mọi bút toán đến từ phiếu thu (khấu trừ nhắc nợ), phiếu thanh toán tạo từ yêu cầu, phiếu kế toán từ mẫu hoặc lặp,
hoặc hoá đơn từ thuê bao, và đi qua `posting.ts` như hiện nay. Lặp định kỳ tạo chứng từ **qua cùng dịch vụ tạo chứng từ** của loại đó, không ghi thẳng vào sổ.

---

## 9. Chỗ chưa chắc

Chỉ những điều mã ERPNext không trả lời được:

1. **Jinja trong thư nhắc nợ (mục 1.1).** ERPNext render `body_text` và `closing_text` bằng Jinja (`dunning.py:395`) với biến `doc`. Erp2 không có Jinja; cần quyết định cú pháp thay thế (biến `{{ doc.field }}` đơn giản bằng bộ thay thế, hay mẫu thông báo của plugin).
   Mã ERPNext không cho biết người dùng đã viết những biểu thức Jinja phức tạp đến đâu trong thư mẫu thực tế.
2. **`superseded_by` (mục 1.4).** `update_superseded_dunnings` không có nơi gọi trong `hooks.py`; không rõ ERPNext muốn gọi nó từ đâu. Erp2 giữ cột `superseded_by` nhưng chỉ đặt khi có thao tác tay hoặc khi phiếu cấp cao hơn được duyệt cho cùng dòng lịch
   và việc build chọn có đặt tự động (theo `get_settled_successor`) hay không.
3. **Cho lặp hoá đơn (mục 4.2).** ERPNext giữ cờ `allow_auto_repeat = 0` cho hoá đơn bán và mua nhưng vẫn có mã `on_recurring` và test. Tôi không tìm thấy trong mã lý do tắt (có thể để người dùng tự bật khi cần).
   Đề xuất cho lặp ở erp2; nếu chủ app không muốn, bỏ hai dòng đó khỏi danh sách và để cột `auto_repeat` của hoá đơn không có nơi dùng.
4. **Mẫu thư của lặp định kỳ.** ERPNext dùng `Email Template` của Frappe (`template`) và mô tả mặc định "Please find attached…". Erp2 dùng mẫu thông báo của plugin; mã không cho biết có cần một "danh mục mẫu thư" riêng hay không.
5. **Hệ số theo ngày của thuê bao (mục 5.1).** `get_prorata_factor` dùng `nowdate()` thay vì ngày xử lý hoặc ngày huỷ; không biết đó là chủ ý hay lỗi. Erp2 tính theo ngày huỷ hoặc ngày xử lý; kết quả có thể **khác ERPNext** khi chạy bù quá khứ.
6. **Custom API ở dòng khuôn (mục 6.3).** ERPNext cho dòng gọi một hàm Python whitelisted. Erp2 không có cơ chế tương đương; **Không làm**. Các khuôn ERPNext chuẩn không dùng nguồn này (kiểm trong `account_categories.json` và sáu khuôn chuẩn),
   nên mất mát chỉ ảnh hưởng khuôn tự soạn.
7. **Nhóm tài khoản cho TT99 (mục 6.1).** Mã ERPNext chỉ cho 29 nhóm IFRS; việc đặt nhóm nào cho tài khoản TT99 nào là việc đối chiếu nghiệp vụ, không suy ra từ mã. Cần kế toán trưởng duyệt khi B16 soạn khuôn B01 và B02.
8. **Payment Order (Lệnh thanh toán).** `payment_request.payment_order` và `make_payment_order` (`payment_request.py:1535`) trỏ doctype Payment Order, ngoài danh sách S4 (và đã nêu ở [gd2-ngan-hang.md](gd2-ngan-hang.md), "Chỗ chưa chắc" 4). Cột có, bảng đích chưa có.
9. **Số dòng trích `file:dòng`** lấy từ bản ERPNext ở `/root/jobs/erpnext` (và Frappe cạnh nó); tôi **chỉ đọc mã, không chạy ERPNext**, nên các ví dụ số là số tính tay theo luật ở mã, chưa đối chiếu bằng cách chạy.
   Cờ `allow_auto_repeat` ở mục 4.2 là chỗ duy nhất tôi hỏi ERPNext đang chạy (chỉ đọc, không lưu gì).

### Quyết định của điều phối (2026-11-28)

Các mục được chốt theo ERPNext. Không mục nào là chủ dự án chọn cắt.

1. **Thư nhắc nợ.** Nội dung thư dùng cú pháp biến của mẫu thông báo trong app (`.agents/rules/notification-templates.md`), thay cho Jinja. Biến cấp cho thư giống hệt `doc` của ERPNext: các trường của phiếu nhắc nợ và bảng `overdue_payments`. Lệch có ghi: erp2 không chạy Jinja.
2. **Lặp định kỳ.** Theo cờ mặc định của ERPNext: chỉ phiếu kế toán và chứng từ thanh toán (`allow_auto_repeat = 1`) được lặp. Hoá đơn định kỳ đi qua Thuê bao, như ERPNext. Đề xuất cho lặp cả hoá đơn không được làm.
3. **`get_prorata_factor`.** Dùng ngày huỷ. Khi huỷ ngay trong ngày, cách này cho cùng kết quả với `nowdate()` của ERPNext, còn khi chạy bù quá khứ thì không lệch.
4. **Nhóm tài khoản (`account_category`) theo TT99.** Gán theo mã chỉ tiêu của mẫu B01 và B02 trong phụ lục Thông tư 99/2025. S5 lập bảng gán này từ văn bản thông tư, có trích dẫn, và B16 điền vào `vn_tt99_2025.json`.
