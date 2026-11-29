# Giai đoạn 3, phần 3a: ngoại tệ (tỷ giá, đánh giá lại, chênh lệch tỷ giá), sổ tài chính, bảo lãnh ngân hàng

Trạng thái: **đặc tả trường; phần máy chủ của B17 đã làm xong (2026-11-29), giao diện U-B17 chưa làm.** Chỗ erp2 lệch ERPNext và lý do ghi ở mục B17 của [accounting.md của quy tắc](../../../.agents/rules/accounting.md). Việc S6 của [accounting-completion-plan.md](../accounting-completion-plan.md); đầu vào cho **B17** (ngoại tệ). Đọc cùng
[accounting.md](../accounting.md) (mục 4 chứng từ, mục 10 quyền, mục 13 giai đoạn), [accounting.md của quy tắc](../../../.agents/rules/accounting.md) (mục "Giai đoạn 1 chỉ có một tiền tệ" và các dòng "lệch ERPNext") và
[báo cáo tìm hiểu](../../research/erpnext-ke-toan.md). Nguồn: mã ERPNext tại `erpnext/<module>/doctype/<tên>/<tên>.json` (mảng `fields`, đã bỏ trường bố cục Section Break, Column Break, Tab Break,
HTML, Button, Heading, Fold), tệp `.py` và `.js` cạnh nó. Đường dẫn `file:dòng` bên dưới tính từ `erpnext/accounts/doctype/<doctype>/` (trừ khi ghi khác), số dòng theo bản mã đang có ở `/root/jobs/erpnext`.
Tôi chỉ đọc mã, không chạy ERPNext; mọi ví dụ số là số tính tay theo luật ở mã.

Mục đích như các bảng trường trước: mỗi màn hình nhập liệu có đúng và đủ trường như ERPNext, mỗi trường một giai đoạn, để việc build làm đủ, không tự bớt, không tự thêm.
Ngân sách, phân bổ doanh thu và chi phí nhiều kỳ nằm ở [gd3-ngan-sach-phan-bo.md](gd3-ngan-sach-phan-bo.md); tài sản cố định nằm ở [gd3-tai-san.md](gd3-tai-san.md).

**Vì sao ba tệp và bảo lãnh ngân hàng nằm ở đây.** Ngoại tệ, đánh giá lại và sổ tài chính cùng chạm vào cột tiền tệ và tỷ giá của sổ cái nên đi chung một việc build (B17). Sổ tài chính (`finance_book`) nằm ở đây vì nó
chỉ có một trường và được sổ cái, báo cáo và tài sản cùng dùng; tệp tài sản trỏ về mục 6 ở đây. Bảo lãnh ngân hàng (`bank_guarantee`) không ghi sổ và không dính ngoại tệ, nhưng nó là một sổ theo dõi chứng từ
của ngân hàng, gần nhất với nhóm ngân hàng, và không đủ lớn để thành tệp riêng, nên xếp ở đây (mục 7); không phụ thuộc B17 nên làm lúc nào cũng được.

## Tóm tắt số trường theo giai đoạn

Đếm theo `fieldname` (đã bỏ trường bố cục); đã đối chiếu từng `fieldname` với tệp JSON (danh sách khớp từng chữ).
"GĐ3" là trường làm ở giai đoạn 3 (gồm cả cột đã lưu từ GĐ1/GĐ2, xem "Các trường GĐ3 đã ghi sẵn").

| Doctype                              | Số trường |    GĐ3 |   Kho | Không làm |
| ------------------------------------ | --------: | -----: | ----: | --------: |
| `currency_exchange`                  |         6 |      6 |     0 |         0 |
| `currency_exchange_settings`         |         8 |      7 |     0 |         1 |
| `currency_exchange_settings_details` |         2 |      2 |     0 |         0 |
| `currency_exchange_settings_result`  |         1 |      1 |     0 |         0 |
| `exchange_rate_revaluation`          |         8 |      7 |     0 |         1 |
| `exchange_rate_revaluation_account`  |        12 |     12 |     0 |         0 |
| `finance_book`                       |         1 |      1 |     0 |         0 |
| `bank_guarantee`                     |        24 |     23 |     0 |         1 |
| **Cộng**                             |    **62** | **59** | **0** |     **3** |

Ngoài các doctype trên có một danh mục **không có trong thư mục ERPNext này**: `Currency` (Tiền tệ) là doctype của Frappe. Erp2 tự khai báo `currencies` (mục 1.0), 8 cột, không tính vào bảng trên.
Mục 4 và 5 là cài đặt công ty và cài đặt kế toán đã ghi ở [khai-bao.md](khai-bao.md) ở GĐ3, không đếm lại.

## Quy ước đọc bảng

Như [gd2-so-ky-chieu.md, "Quy ước đọc bảng"](gd2-so-ky-chieu.md#quy-ước-đọc-bảng): các cột `fieldname`, nhãn ERPNext, **cột erp2 (camelCase, tên cột trong bảng của erp2)**, nhãn tiếng Việt, kiểu, options (Link thì là doctype đích,
Select thì là các giá trị), bắt buộc, mặc định, `depends_on` (gồm cả điều kiện bắt buộc và chỉ đọc), cột "Chỉ đọc / sao chép / ghi chú" và giai đoạn. Trong cột ghi chú, các từ khoá
**chỉ đọc** (`read_only`), **sửa được sau duyệt** (`allow_on_submit`), **không sao chép** (`no_copy`) lấy thẳng từ cờ trong JSON; phần sau dấu chấm phẩy là luật hoặc lý do. Giai đoạn là `3` hoặc `Không làm`
(kèm lý do ở cột ghi chú). Trường chỉ phục vụ giai đoạn sau nhưng cột phải có từ trước ghi ở mục "Các trường GĐ3 đã ghi sẵn".

Bốn điểm riêng của phần này:

- **Một công ty, một tiền tệ công ty.** Tiền công ty (tiền hạch toán, _base currency_) mặc định VND. Ngoại tệ là mọi tiền tệ khác. Trường `company` ở mọi bảng dưới đây là giá trị cố định, ẩn.
- **Trường nội bộ Frappe.** `amended_from` **Không làm** (erp2 không có "sửa từ", chứng từ sai thì huỷ và lập lại); `naming_series` dùng mẫu đánh số theo điều kiện đã có
  ([numbering.md](../../../.agents/rules/numbering.md)).
- **Việc dài chạy nền.** Lấy tỷ giá và đánh giá lại tự động đi qua `@nocobase/jobs`, **idempotent**, không `setInterval`, không để hai tiến trình cùng làm một việc
  ([architecture.md](../../../.agents/rules/architecture.md), [redis-plugins.md](../../../.agents/rules/redis-plugins.md)). Mục 2.4 và 3.5 nói cụ thể.
- **Quyền.** ERPNext phân quyền theo vai trò đứng trên từng doctype. Erp2 theo [accounting.md mục 10](../accounting.md#10-quyền): `doc.<loại>` cho chứng từ và danh mục, `accounting.settings` cho cài đặt,
  `accounting.reports.view` cho báo cáo. Mỗi doctype dưới đây ghi quyền ERPNext và đề xuất ánh xạ.

---

## 1. Tiền tệ và tỷ giá

Hiện trạng erp2: tiền công ty mặc định VND; tài khoản luôn mang tiền tệ của công ty (`ACCOUNTING_ACCOUNT_CURRENCY`); đổi tiền công ty bị chặn nếu đã có bút toán (`ACCOUNTING_COMPANY_CURRENCY_LOCKED`).
Chứng từ lưu sẵn các cột tiền tệ và tỷ giá nhưng luôn là VND và 1 (xem "Các trường GĐ3 đã ghi sẵn"). Mục này thêm cái còn thiếu: danh mục tiền tệ và sổ tỷ giá.

### 1.0 `currencies` — Danh mục tiền tệ (erp2 tự khai báo; ERPNext dùng `Currency` của Frappe)

Danh mục nhỏ, nhập tay một lần (thêm USD, EUR, JPY… khi cần), **không duyệt**. Mã bản ghi là mã ISO 4217 ba chữ cái. Cột theo `Currency` của Frappe (`frappe/geo/doctype/currency/currency.json`,
**không nằm trong thư mục ERPNext này, tôi không đọc tệp đó; các cột dưới đây là những cột ERPNext thực sự dùng khi hiện tiền và làm tròn**):

| Cột erp2                | Nhãn tiếng Việt             | Kiểu                       | Bắt buộc | Mặc định                 | Ghi chú                                                                            |
| ----------------------- | --------------------------- | -------------------------- | -------- | ------------------------ | ---------------------------------------------------------------------------------- |
| `code`                  | Mã tiền tệ                  | Data (ISO 4217, 3 chữ hoa) | có       |                          | duy nhất; là khoá của bản ghi                                                      |
| `name`                  | Tên tiền tệ                 | Data                       | có       |                          | ví dụ "Đô la Mỹ"                                                                   |
| `enabled`               | Đang dùng                   | Check                      |          | `1` (VND), `0` (còn lại) | tiền tệ tắt không chọn được ở chứng từ, tài khoản, bảng tỷ giá; VND không tắt được |
| `symbol`                | Ký hiệu                     | Data                       |          |                          | `₫`, `$`, `€`                                                                      |
| `symbolOnRight`         | Ký hiệu đặt bên phải        | Check                      |          | `0`                      | VND hiện `1.000 ₫`                                                                 |
| `fraction`              | Phần lẻ                     | Data                       |          |                          | "xu", "cent"; chỉ để in số tiền bằng chữ                                           |
| `fractionUnits`         | Số phần lẻ trong một đơn vị | Int                        |          | `100`                    | VND `1` (không có phần lẻ)                                                         |
| `smallestFractionValue` | Mệnh giá nhỏ nhất           | Float                      |          |                          | quy tắc làm tròn tiền mặt; ERPNext dùng cho làm tròn tổng (`rounded_total`)        |

Độ chính xác số tiền theo tiền tệ (VND 0 chữ số, USD 2 chữ số) là **một cột riêng** `precision` (Int, mặc định 2, VND 0). ERPNext lấy từ cài đặt hệ thống (`currency_precision`) và định dạng số của tiền tệ
(`number_format`); erp2 hiện cố định "VND, độ chính xác 0" ([accounting.md của quy tắc](../../../.agents/rules/accounting.md), dòng 658 và mục "Giai đoạn 1 chỉ có một tiền tệ"). Khi làm B17 phải bỏ cố định này và đọc `precision` theo tiền tệ
của từng cột (xem mục 9). Quyền: danh mục, `doc.currency` (xem, tạo, sửa), không xoá khi đã có chứng từ dùng.

### 1.1 `currency_exchange` — Tỷ giá (Currency Exchange)

Danh mục nhập tay hoặc do việc nền nạp, **không duyệt**, một dòng cho mỗi (ngày, từ tiền tệ, sang tiền tệ, mục đích). Tên bản ghi tự đặt `<yyyy-mm-dd>-<từ>-<sang>[-<mục đích>]` (`autoname`, `currency_exchange.py:26-46`),
mục đích là `Selling-Buying` (cả hai cờ), `Selling` hoặc `Buying`. Quyền ERPNext: `Accounts Manager` đọc-viết-tạo-xoá; `Accounts User`, `Purchase User`, `Sales User` chỉ đọc.
Đề xuất cho erp2: tạo, sửa, xoá theo `doc.currencyExchange` (nhóm kế toán trưởng); xem cho mọi người có quyền lập hoá đơn. **Không sửa số liệu cũ khi bút toán đã dùng**: tỷ giá đã chốt vào chứng từ, bảng này chỉ là nguồn gợi ý.

| fieldname       | Label ERPNext | Cột erp2       | Nhãn tiếng Việt | Kiểu  | Options  | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                                                                                                                                                                                           | GĐ  |
| --------------- | ------------- | -------------- | --------------- | ----- | -------- | -------- | -------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `date`          | Date          | `date`         | Ngày áp dụng    | Date  |          | có       |          |              | đặt một lần; tỷ giá có hiệu lực từ ngày này đến khi có bản ghi mới hơn (`get_stored_exchange_rate`, `setup/utils.py:65`); mặc định hôm nay (`autoname` đặt `date = nowdate()` khi trống, `currency_exchange.py:29-31`) | 3   |
| `from_currency` | From Currency | `fromCurrency` | Từ tiền tệ      | Link  | Currency | có       |          |              | đặt một lần; khoá tới danh mục tiền tệ; không đổi sau khi lưu                                                                                                                                                          | 3   |
| `to_currency`   | To Currency   | `toCurrency`   | Sang tiền tệ    | Link  | Currency | có       |          |              | đặt một lần; khoá tới danh mục tiền tệ; không đổi sau khi lưu; khác `from_currency` (`validate`, `currency_exchange.py:51-52`)                                                                                         | 3   |
| `exchange_rate` | Exchange Rate | `exchangeRate` | Tỷ giá          | Float |          | có       |          |              | lớn hơn 0 (`validate_value`); số đơn vị tiền công ty ứng với một đơn vị ngoại tệ; chứa 9 chữ số thập phân                                                                                                              | 3   |
| `for_buying`    | For Buying    | `forBuying`    | Dùng khi mua    | Check |          |          | `1`      |              | đặt một lần; không đổi sau khi lưu; ít nhất một trong hai cờ phải bật (`:54-55`)                                                                                                                                       | 3   |
| `for_selling`   | For Selling   | `forSelling`   | Dùng khi bán    | Check |          |          | `1`      |              | đặt một lần; như trên                                                                                                                                                                                                  | 3   |

#### Luật kiểm và tính tự động

- **`validate`** (`currency_exchange.py:48-55`): tỷ giá lớn hơn 0; hai tiền tệ khác nhau ("From Currency and To Currency cannot be same"); ít nhất một cờ `for_buying` hoặc `for_selling`.
  Ba trường `date`, `from_currency`, `to_currency` đặt một lần (không sửa sau khi lưu). Muốn đổi thì xoá và tạo bản ghi mới. Khoá duy nhất theo tên bản ghi (ngày, từ, sang, mục đích): lưu trùng thì từ chối.
- **`get_exchange_rate`** (`setup/utils.py:100`) là hàm duy nhất đi lấy tỷ giá cho mọi chứng từ. Thứ tự:
  1. hai tiền tệ trùng nhau: trả 1 (`:114`); thiếu một trong hai: trả rỗng; tiền tệ không tồn tại: lỗi "Invalid currency";
  2. nếu cài đặt không cho dùng tỷ giá cũ (`allow_stale` tắt), chỉ nhận bản ghi trong khoảng `stale_days` ngày tính ngược từ ngày giao dịch (`checkpoint_date`, `:126`);
  3. `get_stored_exchange_rate` (`:65`): bản ghi mới nhất có `date <= ngày giao dịch` đúng cặp tiền tệ, lọc theo cờ mua/bán của chứng từ (`args = for_buying` hoặc `for_selling`); cùng ngày thì bản ghi **chỉ dành cho một phía** thắng bản ghi dành cho cả hai
     (`order_by = date desc, for_selling asc`), rồi theo tên giảm dần;
  4. không có thì thử bản ghi **ngược chiều** (sang → từ), lấy `1 / tỷ giá` (`:134-138`);
  5. tắt lấy tự động (`Currency Exchange Settings.disabled`): trả 0 (`:140`), chứng từ báo thiếu tỷ giá;
  6. bật "tỷ giá neo" (`allow_pegged_currencies_exchange_rates`): thử cặp neo (`get_pegged_rate`); erp2 **Không làm** (cần danh mục neo của ERPNext, không có tiền tệ nào ở Việt Nam dùng);
  7. gọi nguồn ngoài theo `Currency Exchange Settings` (mục 2); chỉ người dùng hệ thống được kích hoạt việc này (`is_system_user`, `:156`); kết quả đệm (cache) theo khoá `ngày:từ:sang` trong 6 giờ (`:199`); không lưu vào bảng tỷ giá.
- **Chứng từ thiếu tỷ giá** bị từ chối bằng `validate_conversion_rate` (`accounts/services/taxes.py:272`): "{nhãn} is mandatory. Maybe Currency Exchange record is not created for {từ} to {sang}". Đây là chỗ báo cho
  người lập chứng từ khi bảng tỷ giá thiếu.
- **Hoá đơn, phiếu thanh toán, phiếu kế toán** lấy tỷ giá theo **ngày ghi sổ** của chính chúng: hoá đơn `conversion_rate` (`set_exchange_rate`, `controllers/taxes_and_totals.py:1555`), phiếu thanh toán
  `source_exchange_rate` và `target_exchange_rate` (`payment_entry.py:760`, `get_exchange_rate :1687`), phiếu kế toán mỗi dòng `exchange_rate` (`journal_entry.py:749-788`, `_set_row_exchange_rate`: 1 cho tiền công ty; dòng tiền tệ khác lấy theo ngày; dòng có
  tham chiếu hoá đơn lấy theo tỷ giá của hoá đơn). Người lập sửa tay được; số sửa tay là số vào sổ.

#### Việc nền

Không có việc nền cho riêng bảng này; việc lấy tỷ giá tự động ở mục 2.4.

---

## 2. Cài đặt nguồn tỷ giá

ERPNext có một doctype đơn `Currency Exchange Settings` và hai bảng con. Nó chỉ phục vụ **một việc**: khi `get_exchange_rate` không tìm thấy bản ghi trong bảng tỷ giá thì gọi một dịch vụ web để lấy rồi dùng (không lưu).
Với erp2 việc này đổi thành **việc nền nạp bảng tỷ giá theo ngày** (mục 2.4), để mọi chứng từ chỉ đọc bảng nội bộ, không gọi mạng lúc lưu chứng từ.

### 2.1 `currency_exchange_settings` — Cài đặt nguồn tỷ giá (Currency Exchange Settings)

Doctype đơn, theo dõi thay đổi (`track_changes`). Quyền ERPNext: `System Manager` toàn quyền; `Accounts User` chỉ đọc. Đề xuất: `accounting.settings`.

| fieldname          | Label ERPNext     | Cột erp2          | Nhãn tiếng Việt                    | Kiểu     | Options                                                             | Bắt buộc | Mặc định | `depends_on`                                                 | Chỉ đọc / sao chép / ghi chú                                                                                                                   | GĐ        |
| ------------------ | ----------------- | ----------------- | ---------------------------------- | -------- | ------------------------------------------------------------------- | -------- | -------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `api_endpoint`     | API Endpoint      | `apiEndpoint`     | Địa chỉ gọi nguồn tỷ giá           | Data     |                                                                     | có       |          | chỉ đọc khi `eval: doc.service_provider != "Custom"`         | bắt buộc trừ nhà cung cấp `Custom`; nhà cung cấp có sẵn thì tự điền (`get_api_endpoint`, `currency_exchange_settings.py:143`)                  | 3         |
| `url`              | Example URL       | `url`             | Địa chỉ ví dụ                      | Data     |                                                                     |          |          |                                                              | chỉ đọc; chỉ đọc; địa chỉ đã thế ngày và cặp tiền mẫu để thử bằng tay                                                                          | 3         |
| `req_params`       | Parameters        | `reqParams`       | Tham số gọi                        | Table    | Currency Exchange Settings Details                                  | có       |          | chỉ đọc khi `eval: doc.service_provider != "Custom"`         | bảng con `currency_exchange_settings_details`; tự nạp khi chọn nhà cung cấp có sẵn (`set_parameters_and_result`, `:55`)                        | 3         |
| `result_key`       | Result Key        | `resultKey`       | Đường dẫn lấy tỷ giá trong kết quả | Table    | Currency Exchange Settings Result                                   | có       |          | chỉ đọc khi `eval: doc.service_provider != "Custom"`         | bảng con `currency_exchange_settings_result`; mỗi dòng một bước đi vào JSON trả về                                                             | 3         |
| `service_provider` | Service Provider  | `serviceProvider` | Nguồn tỷ giá                       | Select   | frankfurter.dev / exchangerate.host / frankfurter.dev - v2 / Custom | có       |          |                                                              | `frankfurter.dev` / `exchangerate.host` / `frankfurter.dev - v2` / `Custom`; erp2 bỏ ba nguồn đầu có hạn chế vùng, xem "Chỗ chưa chắc" 3       | 3         |
| `disabled`         | Disabled          | `disabled`        | Tắt lấy tỷ giá tự động             | Check    |                                                                     |          | `0`      |                                                              | bật thì `get_exchange_rate` trả 0 khi không có bản ghi trong sổ tỷ giá (`setup/utils.py:140`)                                                  | 3         |
| `access_key`       | Access Key        | `accessKey`       | Khoá truy cập                      | Password |                                                                     |          |          | hiện khi `eval:doc.service_provider == 'exchangerate.host';` | kiểu mật khẩu, lưu mã hoá, không trả về qua API; chỉ nguồn `exchangerate.host` cần; bị cắt khỏi địa chỉ hiện lại (`remove_access_key`, `:134`) | 3         |
| `use_http`         | Use HTTP Protocol | `useHttp`         | Dùng giao thức http                | Check    |                                                                     |          | `0`      | hiện khi `eval: doc.service_provider != "Custom"`            | chỉ cho phép https; nguồn tỷ giá gọi ra ngoài không được đi đường không mã hoá                                                                 | Không làm |

#### Luật kiểm và tính tự động

- `validate` (`currency_exchange_settings.py:40`) gọi `set_parameters_and_result` (`:55`): chọn nguồn có sẵn thì **tự điền** địa chỉ, tham số và đường dẫn kết quả; `exchangerate.host` bắt buộc có `access_key` ("Access Key is required").
  Nguồn `Custom` thì người dùng tự điền địa chỉ, tham số, đường dẫn kết quả; `validate_parameters` (`:91`) và `validate_result` (`:113`) thử gọi một lần để kiểm.
- Địa chỉ ba nguồn có sẵn (`get_api_endpoint`, `:143`): `api.exchangerate.host/convert`; `api.frankfurter.dev/v1/{transaction_date}`; `api.frankfurter.dev/v2/rate/{from_currency}/{to_currency}`. Ghi lại để việc build biết, **nhưng
  nguồn tỷ giá của Việt Nam (tỷ giá niêm yết của ngân hàng, ví dụ Vietcombank) không có trong ba nguồn này**; xem "Chỗ chưa chắc" 3.
- `on_update` (`:47`) xoá đệm tỷ giá (`clear_rates`) để đổi nguồn có hiệu lực ngay.
- Cả hai bảng con (mục 2.2, 2.3) không có quyền riêng, theo cha.

### 2.2 `currency_exchange_settings_details` — Tham số gọi nguồn (Currency Exchange Settings Details)

Bảng con của `req_params`. Hai cột; chỉ dùng cho nguồn `Custom` (nguồn có sẵn tự điền). Số trường: 2.

| fieldname | Label ERPNext | Cột erp2 | Nhãn tiếng Việt | Kiểu | Options | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                                                                  | GĐ  |
| --------- | ------------- | -------- | --------------- | ---- | ------- | -------- | -------- | ------------ | --------------------------------------------------------------------------------------------- | --- |
| `key`     | Key           | `key`    | Tên tham số     | Data |         | có       |          |              | mẫu `{transaction_date}`, `{from_currency}`, `{to_currency}`, `{access_key}` được thế khi gọi | 3   |
| `value`   | Value         | `value`  | Giá trị         | Data |         | có       |          |              | như trên                                                                                      | 3   |

### 2.3 `currency_exchange_settings_result` — Đường dẫn lấy kết quả (Currency Exchange Settings Result)

Bảng con của `result_key`. Một cột. Số trường: 1.

| fieldname | Label ERPNext | Cột erp2 | Nhãn tiếng Việt    | Kiểu | Options | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                      | GĐ  |
| --------- | ------------- | -------- | ------------------ | ---- | ------- | -------- | -------- | ------------ | ------------------------------------------------- | --- |
| `key`     | Key           | `key`    | Khoá trong kết quả | Data |         | có       |          |              | đi từng khoá một vào JSON; số cuối cùng là tỷ giá | 3   |

### 2.4 Việc nền lấy tỷ giá (erp2)

ERPNext **không có** việc nền này (nó gọi nguồn lúc cần, dòng `setup/utils.py:150-200`). Erp2 thêm, vì ba lý do: lập hoá đơn không được chờ mạng; hai tiến trình cùng lập hoá đơn không được gọi nguồn hai lần; báo cáo và
việc đánh giá lại cần tỷ giá của **mọi ngày** chứ không chỉ ngày có người lập chứng từ.

- Một lịch theo ngày, thực thi `erp2.accounting-fx-fetch`: với mỗi tiền tệ đang bật khác VND, nếu chưa có bản ghi `currencyExchange` của ngày hôm nay (hoặc ngày làm việc gần nhất theo nguồn trả) cho cặp (tiền tệ, VND),
  gọi nguồn một lần và ghi bản ghi `for_buying = for_selling = 1`. Ghi bằng `INSERT ... ON CONFLICT DO NOTHING` theo khoá (ngày, từ, sang, mục đích): hai tiến trình cùng chạy, một bên thắng, bên kia bỏ qua.
- **Nhận việc bằng cập nhật nguyên tử** như `erp2.accounting-repost` (xem [accounting.md của quy tắc](../../../.agents/rules/accounting.md), mục B10, B12, B14): bảng chạy `fxFetchRuns` khoá duy nhất theo (ngày, cặp tiền tệ), nhận việc bằng
  `UPDATE ... WHERE status = 'pending'` có hạn nhận (claim có thời hạn), giao dịch ngắn, **không giữ giao dịch trong lúc gọi mạng** (gọi mạng xong mới mở giao dịch ghi).
- Nguồn lỗi hoặc không trả số: ghi `fxFetchRuns.status = 'failed'` kèm lý do, thử lại theo lịch kế tiếp (không thử dồn trong cùng phiên); **không tự dùng tỷ giá ngày trước** (đó là việc của `allow_stale`).
  Báo cho vai trò kế toán trưởng qua thông báo (mẫu "tỷ giá chưa lấy được") nếu hết ngày làm việc mà vẫn thiếu.
- Người dùng nhập tay luôn **thắng** việc nền: nếu đã có bản ghi cùng khoá thì việc nền không ghi đè (kể cả khi số khác).
- Chạy từ hai tiến trình: kết quả vẫn đúng một bản ghi cho mỗi khoá; chạy hai lần cùng ngày không tạo bản ghi thứ hai.

---

## 3. Đánh giá lại chênh lệch tỷ giá cuối kỳ

### 3.1 `exchange_rate_revaluation` — Phiếu đánh giá lại tỷ giá (Exchange Rate Revaluation)

Màn hình nhập, GĐ3, **có duyệt**. Mục đích: cuối tháng hoặc cuối năm, số dư các tài khoản **bằng ngoại tệ** (tiền gửi ngân hàng USD, phải thu, phải trả bằng ngoại tệ) phải quy đổi lại theo tỷ giá ngày đó; chênh lệch ghi
vào lãi hoặc lỗ tỷ giá chưa thực hiện (_unrealized exchange gain/loss_, lãi lỗ chưa thực hiện vì chưa thu hoặc trả tiền). `autoname = ACC-ERR-.YYYY.-.#####`. Quyền ERPNext: `Accounts Manager`, `Accounts User`, `System Manager`
đều đọc-viết-tạo-xoá-duyệt-huỷ. Đề xuất: `doc.exchangeRateRevaluation` (tạo, duyệt, huỷ) cho kế toán trưởng; kế toán viên xem.

| fieldname                 | Label ERPNext                     | Cột erp2                | Nhãn tiếng Việt                   | Kiểu     | Options                           | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                                                                                                     | GĐ        |
| ------------------------- | --------------------------------- | ----------------------- | --------------------------------- | -------- | --------------------------------- | -------- | -------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `posting_date`            | Posting Date                      | `postingDate`           | Ngày đánh giá lại                 | Date     |                                   | có       | `Today`  |              | số dư tính đến hết ngày này; tỷ giá lấy theo ngày này                                                                            | 3         |
| `company`                 | Company                           | `company`               | Công ty                           | Link     | Company                           | có       |          |              | một công ty: giá trị cố định, ẩn                                                                                                 | 3         |
| `accounts`                | Exchange Rate Revaluation Account | `accounts`              | Các dòng đánh giá lại             | Table    | Exchange Rate Revaluation Account | có       |          |              | không sao chép; bảng con `exchange_rate_revaluation_account`; bắt buộc; `fetch_and_calculate_accounts_data` (`:159`) nạp tự động | 3         |
| `amended_from`            | Amended From                      | `amendedFrom`           | Sửa từ                            | Link     | Exchange Rate Revaluation         |          |          |              | chỉ đọc; không sao chép; trường nội bộ Frappe; erp2 huỷ và lập lại                                                               | Không làm |
| `gain_loss_unbooked`      | Gain/Loss from Revaluation        | `gainLossUnbooked`      | Lãi lỗ chưa ghi sổ                | Currency | Company:company:default_currency  |          |          |              | chỉ đọc; tổng `gain_loss` các dòng không phải "về số dư 0" (`set_total_gain_loss`, `:51`)                                        | 3         |
| `gain_loss_booked`        | Gain/Loss already booked          | `gainLossBooked`        | Lãi lỗ đã ghi sổ                  | Currency | Company:company:default_currency  |          |          |              | chỉ đọc; tổng `gain_loss` các dòng "về số dư 0"                                                                                  | 3         |
| `total_gain_loss`         | Total Gain/Loss                   | `totalGainLoss`         | Tổng lãi lỗ                       | Currency | Company:company:default_currency  |          |          |              | chỉ đọc; tổng hai ô trên                                                                                                         | 3         |
| `rounding_loss_allowance` | Rounding Loss Allowance           | `roundingLossAllowance` | Ngưỡng bỏ qua chênh lệch làm tròn | Float    |                                   |          | `0.05`   |              | trong khoảng 0 đến dưới 1 (`validate_rounding_loss_allowance`, `:47`); số dư ngoại tệ không quá ngưỡng này coi như 0             | 3         |

#### Dòng đánh giá lại: `exchange_rate_revaluation_account`

Bảng con `accounts`. Số trường: 12.

| fieldname                         | Label ERPNext                   | Cột erp2                      | Nhãn tiếng Việt             | Kiểu         | Options                          | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                                                                                                                                              | GĐ  |
| --------------------------------- | ------------------------------- | ----------------------------- | --------------------------- | ------------ | -------------------------------- | -------- | -------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `account`                         | Account                         | `account`                     | Tài khoản                   | Link         | Account                          | có       |          |              | bắt buộc; chỉ tài khoản bảng cân đối loại tài sản, nợ phải trả, vốn chủ, khác tiền tệ công ty, không phải kho (`get_account_balance_from_gle`, `:187`)                    | 3   |
| `party_type`                      | Party Type                      | `partyType`                   | Loại đối tượng              | Link         | DocType                          |          |          |              | chỉ có khi tài khoản có đối tượng (phải thu, phải trả)                                                                                                                    | 3   |
| `party`                           | Party                           | `party`                       | Đối tượng                   | Dynamic Link | party_type                       |          |          |              | như trên                                                                                                                                                                  | 3   |
| `account_currency`                | Account Currency                | `accountCurrency`             | Tiền tệ tài khoản           | Link         | Currency                         |          |          |              | chỉ đọc; chỉ đọc                                                                                                                                                          | 3   |
| `balance_in_account_currency`     | Balance In Account Currency     | `balanceInAccountCurrency`    | Số dư theo ngoại tệ         | Currency     | account_currency                 |          |          |              | chỉ đọc; chỉ đọc; tổng nợ trừ có theo cột ngoại tệ đến hết `posting_date`                                                                                                 | 3   |
| `current_exchange_rate`           | Current Exchange Rate           | `currentExchangeRate`         | Tỷ giá hiện hành            | Float        |                                  |          |          |              | chỉ đọc; chỉ đọc; số dư tiền công ty chia số dư ngoại tệ                                                                                                                  | 3   |
| `balance_in_base_currency`        | Balance In Base Currency        | `balanceInBaseCurrency`       | Số dư theo tiền công ty     | Currency     | Company:company:default_currency |          |          |              | chỉ đọc; chỉ đọc; tổng nợ trừ có theo cột tiền công ty                                                                                                                    | 3   |
| `new_exchange_rate`               | New Exchange Rate               | `newExchangeRate`             | Tỷ giá mới                  | Float        |                                  | có       |          |              | bắt buộc; mặc định `get_exchange_rate(tiền tệ tài khoản, tiền công ty, ngày đánh giá)`; người dùng sửa được trước khi duyệt                                               | 3   |
| `new_balance_in_base_currency`    | New Balance In Base Currency    | `newBalanceInBaseCurrency`    | Số dư mới theo tiền công ty | Currency     | Company:company:default_currency |          |          |              | chỉ đọc; chỉ đọc; số dư ngoại tệ nhân tỷ giá mới                                                                                                                          | 3   |
| `gain_loss`                       | Gain/Loss                       | `gainLoss`                    | Lãi lỗ                      | Currency     | Company:company:default_currency |          |          |              | chỉ đọc; chỉ đọc; số dư mới trừ số dư cũ; dương là lãi                                                                                                                    | 3   |
| `zero_balance`                    | Zero Balance                    | `zeroBalance`                 | Về số dư 0                  | Check        |                                  |          | `0`      |              | một trong hai số dư (ngoại tệ hoặc tiền công ty) bằng 0 mà số kia khác 0 (`:273`): làm sạch bằng phiếu `Exchange Gain Or Loss` riêng (`make_jv_for_zero_balance`, `:393`) | 3   |
| `new_balance_in_account_currency` | New Balance In Account Currency | `newBalanceInAccountCurrency` | Số dư mới theo ngoại tệ     | Currency     | account_currency                 |          |          |              | chỉ đọc; chỉ đọc; bằng số dư cũ (đánh giá lại không đổi số ngoại tệ)                                                                                                      | 3   |

#### Luật kiểm và tính tự động

- **`validate`** (`exchange_rate_revaluation.py:43`): `validate_rounding_loss_allowance` (`:47`: trong [0, 1)) rồi `set_total_gain_loss` (`:51`).
- **Nạp dòng tự động** (`get_accounts_data`, `:167`; nút "Get Entries" của form gọi `fetch_and_calculate_accounts_data`, `:159`):
  1. `get_account_balance_from_gle` (`:187`) lấy mọi tài khoản **lá, thuộc bảng cân đối, loại gốc Tài sản/Nợ phải trả/Vốn chủ, loại khác Kho, của công ty, tiền tệ tài khoản khác tiền công ty**; cộng nợ trừ có đến hết `posting_date`,
     không tính dòng đã huỷ, **gom theo (tài khoản, loại đối tượng, đối tượng)**; chỉ giữ nhóm có **số dư tiền công ty khác số dư ngoại tệ** và ít nhất một số khác 0 (điều kiện `having`). Số dư ngoại tệ có giá trị tuyệt đối không quá `rounding_loss_allowance`
     coi như 0; số dư tiền công ty cũng vậy; nhóm nào **một trong hai số dư bằng 0 mà số kia khác 0** được đánh dấu `zero_balance` (`:259-275`);
  2. `calculate_new_account_balance` (`:280`): với mỗi dòng không phải "về số dư 0": `tỷ giá hiện hành = số dư tiền công ty / số dư ngoại tệ`; `tỷ giá mới = get_exchange_rate(tiền tệ tài khoản, tiền công ty, posting_date)`;
     `số dư mới = số dư ngoại tệ × tỷ giá mới`; `gain_loss = số dư mới − số dư cũ` (cả hai làm tròn theo độ chính xác của tiền công ty);
  3. dòng "về số dư 0" (`zero_balance`): hai trường hợp. (i) Số dư **tiền công ty còn lẻ** trong khi số ngoại tệ đã 0: `số dư mới = 0`, `gain_loss = 0 − số dư cũ`. (ii) Số dư **ngoại tệ còn** trong khi số tiền công ty đã 0: `gain_loss = 0 − (tỷ giá lần ghi sổ cuối × số dư ngoại tệ)`, tỷ giá lần ghi sổ cuối lấy ở `calculate_exchange_rate_using_last_gle` (`:649`).
  4. không có dòng nào: báo lỗi "no exchange rate / no accounts with balance in foreign currency" (`throw_invalid_response_message`, `:356`).
- **`set_total_gain_loss`** (`:51`): dòng không đánh dấu "về số dư 0" thì `gain_loss = số dư mới tiền công ty − số dư cũ tiền công ty` (tính lại mỗi lần lưu, người dùng sửa `new_exchange_rate` thì ra số mới);
  `gain_loss_unbooked` = tổng các dòng không phải "về số dư 0"; `gain_loss_booked` = tổng các dòng "về số dư 0"; `total_gain_loss` = tổng cả hai.
- **`before_submit`** (`:78`) → `remove_accounts_without_gain_loss` (`:81`): bỏ các dòng `gain_loss = 0`; còn không dòng nào thì từ chối ("At least one account with exchange gain or loss is required").
- **`on_cancel`** (`:93`): bỏ liên kết với sổ cái và sổ công nợ (`ignore_linked_doctypes`); **các phiếu kế toán sinh ra không tự huỷ** (`check_journal_and_reversal`, `:97`, chỉ báo đã có phiếu đảo hay chưa). Erp2 huỷ phiếu
  đánh giá lại thì phải huỷ luôn các phiếu kế toán liên kết (`reference_type = exchangeRateRevaluation`), vì để lại là để lại bút toán mồ côi; xem "Chỗ chưa chắc" 5.
- **Phiếu này tự nó không ghi sổ cái.** Duyệt chỉ chốt số liệu. Hai nút sau mới tạo bút toán: "Create Journal Entries" (`make_jv_entries`, `:374`) tạo tối đa hai phiếu kế toán và
  "Reverse Journal" (`make_reverse_journal`, `:605`) tạo phiếu đảo. ERPNext **không** tự tạo hai nút này khi duyệt (trừ đường tự động của công ty, mục 3.5).

#### Bút toán sinh ra

Hai phiếu kế toán `multi_currency = 1`, mỗi dòng mang `reference_type = Exchange Rate Revaluation`: phiếu đánh giá lại loại `Exchange Rate Revaluation` và phiếu về số dư 0 loại `Exchange Gain Or Loss` (cả hai loại **đã có trong erp2**: `exchangeRateRevaluation`, `exchangeGainOrLoss`, `journal-types.ts:34-35`).

1. **Phiếu đánh giá lại** (`make_jv_for_revaluation`, `:506`; bỏ qua nếu `gain_loss_unbooked = 0`). Với mỗi dòng không phải "về số dư 0" và có số dư ngoại tệ khác 0, **hai dòng cùng tài khoản và đối tượng**:
   một dòng đúng chiều số dư (nợ nếu số dư ngoại tệ dương, có nếu âm) với số ngoại tệ = |số dư| ở **tỷ giá mới**; một dòng ngược chiều cùng số ngoại tệ ở **tỷ giá hiện hành**. Hai dòng cùng số ngoại tệ nên số dư ngoại tệ của tài khoản
   không đổi; chỉ số tiền công ty đổi bằng đúng `gain_loss`. Cuối cùng một dòng cân bằng vào **tài khoản lãi lỗ tỷ giá chưa thực hiện của công ty** (`unrealized_exchange_gain_loss_account`; chưa đặt thì lỗi "Please set Unrealized Exchange Gain/Loss
   Account in Company", `:363`): có nếu tổng là lãi, nợ nếu là lỗ. Số dòng cân bằng là `journal_entry.difference` (chênh lệch hai bên sau khi tính tiền công ty), được gán lại cho `gain_loss_unbooked` (`:582`).
2. **Phiếu về số dư 0** (`make_jv_for_zero_balance`, `:393`; bỏ qua nếu `gain_loss_booked = 0`): loại phiếu **`Exchange Gain Or Loss`** (không phải `Exchange Rate Revaluation`), `multi_currency = 1`, tỷ giá dòng 0. Với dòng còn số **ngoại tệ** mà tiền công ty đã 0: một dòng tài khoản ghi bên ngược dấu số dư ngoại tệ, **chỉ ở cột ngoại tệ** (tiền công ty 0), một dòng lãi lỗ tương ứng; với dòng còn số **tiền công ty** mà ngoại tệ đã 0: một dòng tài khoản ghi bên ngược dấu, **chỉ ở cột tiền công ty**, một dòng lãi lỗ đối ứng. Mục đích là làm sạch các số lẻ mồ côi để báo cáo công nợ về 0.
3. Phiếu **đảo** (`make_reverse_journal`, `:605`): với các phiếu kế toán tham chiếu phiếu đánh giá lại và chưa có phiếu đảo, tạo phiếu đảo ở **nháp** qua `make_reverse_journal_entry`; có sẵn nháp đảo thì từ chối "Reverse journal is already available in draft". Ngày ghi của phiếu đảo do người dùng đặt (thường là ngày đầu kỳ sau).

**Lệch Thông tư 99.** ERPNext dồn mọi chênh lệch vào **một** tài khoản. Thông tư 99 ([he-thong-tai-khoan-tt99.md](he-thong-tai-khoan-tt99.md), mục "ô để trống") ghi **lãi tỷ giá đánh giá lại vào 515, lỗ vào 635**, không qua 413 (413 chỉ cho trường hợp đặc thù). Nên erp2 **tách dòng cân bằng**:
mỗi dòng đánh giá lại có `gain_loss > 0` thì có 515, `< 0` thì nợ 635; hai dòng ròng theo dấu, không bù nhau giữa lãi và lỗ (xem "Chỗ chưa chắc" 1). Cột công ty `unrealizedExchangeGainLossAccount` **không dùng** nếu chọn cách này.

**Ví dụ số** (tiền công ty VND, ngày 31/12, tỷ giá USD mới 25.300). Ba tài khoản ngoại tệ:

| Tài khoản                     | Số dư ngoại tệ | Số dư VND cũ (tỷ giá bình quân) | Số dư mới = USD × 25.300 |                     `gain_loss` |
| ----------------------------- | -------------: | ------------------------------: | -----------------------: | ------------------------------: |
| 1122 Tiền gửi ngân hàng USD   |   5.000 USD nợ |            124.000.000 (24.800) |              126.500.000 |                  **+2.500.000** |
| 131 Phải thu (khách A)        |   1.000 USD nợ |             25.000.000 (25.000) |               25.300.000 |                    **+300.000** |
| 331 Phải trả (nhà cung cấp B) |   2.000 USD có |             49.800.000 (24.900) |               50.600.000 | **−800.000** (nợ phải trả tăng) |

Phiếu đánh giá lại theo TT99 (tách 515 và 635), tiền VND, cột ngoại tệ ghi trong ngoặc:

| Tài khoản                                      | Đối tượng      |              Nợ |              Có |
| ---------------------------------------------- | -------------- | --------------: | --------------: |
| 1122 (5.000 USD @25.300)                       |                |     126.500.000 |                 |
| 1122 (5.000 USD @24.800)                       |                |                 |     124.000.000 |
| 131 (1.000 USD @25.300)                        | khách A        |      25.300.000 |                 |
| 131 (1.000 USD @25.000)                        | khách A        |                 |      25.000.000 |
| 331 (2.000 USD @24.900)                        | nhà cung cấp B |      49.800.000 |                 |
| 331 (2.000 USD @25.300)                        | nhà cung cấp B |                 |      50.600.000 |
| 635 Chi phí tài chính (lỗ tỷ giá)              |                |         800.000 |                 |
| 515 Doanh thu hoạt động tài chính (lãi tỷ giá) |                |                 |       2.800.000 |
| **Cộng**                                       |                | **202.400.000** | **202.400.000** |

(Nợ: 126.500.000 + 25.300.000 + 49.800.000 + 800.000 = 202.400.000; Có: 124.000.000 + 25.000.000 + 50.600.000 + 2.800.000 = 202.400.000 ✓.) Số dư ngoại tệ ba tài khoản **không đổi** (các cặp dòng cùng số USD). Theo ERPNext gốc, hai dòng 515 và 635
gộp thành **một** dòng `Có 2.000.000` vào tài khoản chưa thực hiện (2.800.000 − 800.000), cân phiếu cũng ở 202.400.000 − 800.000 = 201.600.000 mỗi bên. Cách ERPNext **cho ra số lãi lỗ ròng** nhưng làm mất lỗ riêng 800.000, trái cách trình bày TT99 (lãi và lỗ ở hai chỉ tiêu khác nhau trên B02).

Báo cáo lưu chuyển tiền tệ B03 (cả hai khuôn, gián tiếp và trực tiếp) đã có nguồn `tt99.fxRevaluation` ([tt99-sources.ts:816-828](../../../server/accounting/financial/tt99-sources.ts)), dùng ở **mã 04** (lãi lỗ chênh lệch tỷ giá do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ, `scope = nonCash`, `kind = net`) và **mã 61** (ảnh hưởng của thay đổi tỷ giá lên tiền, `scope = cash`, `kind = net`; [tt99-templates.ts:2144, 2617, 3024](../../../server/accounting/financial/tt99-templates.ts)); nó trả 0 cho tới khi B17 làm. Sau B17 nó phải trả tổng 515 trừ 635 của các phiếu loại `exchangeRateRevaluation` (và, cho phần đã thực hiện của tiền, của phiếu `exchangeGainOrLoss` trên tài khoản tiền) theo `scope` và `kind`; xem mục 10.

#### Việc nền và lịch chạy (đánh giá lại tự động)

ERPNext có ba hàm tự đánh giá lại theo tần suất đã chọn ở công ty: `auto_create_exchange_rate_revaluation_daily/weekly/monthly` (`accounts/utils.py:2038-2060`, móc ở `hooks.py:566, 577, 582`).
Mỗi hàm lấy các công ty có `auto_exchange_rate_revaluation = 1` và `auto_err_frequency` khớp, đẩy hàng đợi `create_err_and_its_journals` (`:2000`) hàng dài: tạo phiếu đánh giá lại **nháp với ngày hôm nay và `rounding_loss_allowance = 0`**, nạp dòng,
nếu có dòng thì **lưu và duyệt**, tạo phiếu kế toán; nếu công ty bật `submit_err_jv` thì duyệt luôn các phiếu kế toán.

Erp2 làm như sau để đúng khi có từ hai tiến trình:

- Một lịch theo giờ thực thi `erp2.accounting-fx-revalue`; mỗi lần chạy kiểm công ty có bật tự động và **kỳ này chưa có phiếu**: khoá duy nhất `revaluationRuns(company, frequency, periodEndDate)`. Người đầu nhận việc bằng `INSERT ... ON CONFLICT DO NOTHING`; người
  sau thấy dòng đã có thì bỏ.
- Ngày đánh giá lại là **ngày cuối của kỳ vừa qua** (ngày, tuần, tháng), không phải ngày chạy: chạy bù hôm sau cho cùng kết quả. ERPNext dùng `nowdate()` (ngày chạy), nên chạy muộn thì ngày lệch; erp2 lệch có chủ ý, ghi ở mục 11.
- Tạo phiếu qua dịch vụ lập chứng từ của loại tương ứng (không ghi thẳng bảng), một giao dịch cho mỗi công ty: phiếu đánh giá lại + phiếu kế toán. Lỗi giữa chừng thì cuộn lại cả giao dịch và đánh dấu `revaluationRuns.status = failed` kèm lý do để lần sau thử lại.
- Cần **kỳ kế toán** chưa đóng và **tỷ giá của ngày đó** có trong bảng; thiếu tỷ giá thì không tạo phiếu và báo lỗi "thiếu tỷ giá ngày …" cho vai trò kế toán trưởng.

#### Quyền

Như đầu mục. Nút "Tạo phiếu kế toán" cần thêm `doc.journalEntry` (tạo): ERPNext kiểm `frappe.has_permission("Journal Entry", "write", throw=True)` ở `make_jv_entries` (`:375`). Nút "Đảo" như vậy (`:606`).

---

## 4. Cài đặt công ty cho ngoại tệ

Các trường dưới đây đã ghi ở [khai-bao.md](khai-bao.md), mục Company, ở **GĐ3**. Ghi lại ở đây chỉ để việc B17 làm đủ và biết luật. Không đếm lại.

| Cột erp2 (công ty)                  | ERPNext                                 | Nhãn tiếng Việt                        | Luật                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | --------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exchangeGainLossAccount`           | `exchange_gain_loss_account`            | Tài khoản lãi lỗ tỷ giá (ròng)         | TT99 **để trống** (tách 515 và 635, [he-thong-tai-khoan-tt99.md](he-thong-tai-khoan-tt99.md)); ERPNext dùng khi hai ô dưới trống (`get_exchange_gain_loss_account`, `accounts/services/exchange_gain_loss.py:14`) và làm tài khoản của dòng chênh lệch phiếu chuyển nội bộ khác tiền tệ (`payment_entry.py:1350-1356`) |
| `exchangeGainAccount`               | `exchange_gain_account`                 | Tài khoản lãi tỷ giá                   | TT99 điền 515; khoá tới tài khoản **tiền công ty** (bắt buộc, `create_gain_loss_journal` kiểm `accounts/utils.py:2684`)                                                                                                                                                                                                |
| `exchangeLossAccount`               | `exchange_loss_account`                 | Tài khoản lỗ tỷ giá                    | TT99 điền 635; như trên                                                                                                                                                                                                                                                                                                |
| `unrealizedExchangeGainLossAccount` | `unrealized_exchange_gain_loss_account` | Tài khoản lãi lỗ tỷ giá chưa thực hiện | TT99 để trống nếu chọn "tách 515/635" ở mục 3.1; chọn cách ERPNext thì phải điền (xem "Chỗ chưa chắc" 1)                                                                                                                                                                                                               |
| `autoExchangeRateRevaluation`       | `auto_exchange_rate_revaluation`        | Tự tạo phiếu đánh giá lại              | mặc định `0`; mục 3.5                                                                                                                                                                                                                                                                                                  |
| `autoErrFrequency`                  | `auto_err_frequency`                    | Tần suất đánh giá lại                  | `Daily` / `Weekly` / `Monthly`; hiện khi bật cờ trên                                                                                                                                                                                                                                                                   |
| `submitErrJv`                       | `submit_err_jv`                         | Tự ghi sổ phiếu kế toán đánh giá lại   | mặc định `0`                                                                                                                                                                                                                                                                                                           |

Cài đặt kế toán ([khai-bao.md](khai-bao.md), mục Accounts Settings, GĐ3):

| Cột erp2                             | ERPNext                                  | Nhãn tiếng Việt                  | Mặc định ERPNext | Luật                                                                                                     |
| ------------------------------------ | ---------------------------------------- | -------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------- |
| `allowStale`                         | `allow_stale`                            | Cho dùng tỷ giá đã cũ            | `1`              | tắt thì `get_exchange_rate` chỉ nhận bản ghi trong `stale_days` ngày                                     |
| `staleDays`                          | `stale_days`                             | Số ngày tỷ giá bị coi là cũ      | `1`              | hiện khi tắt `allow_stale`                                                                               |
| `exchangeGainLossPostingDate`        | `exchange_gain_loss_posting_date`        | Ngày ghi phiếu chênh lệch tỷ giá | `Payment`        | `Invoice` (ngày hoá đơn), `Payment` (ngày phiếu thanh toán), `Reconciliation Date` (ngày đối trừ); mục 5 |
| `allowPeggedCurrenciesExchangeRates` | `allow_pegged_currencies_exchange_rates` | Cho dùng tỷ giá neo ngầm         | `0`              | **Không làm** (xem mục 1.1, bước 6)                                                                      |

---

## 5. Chênh lệch tỷ giá khi thu và trả tiền (đã thực hiện)

Khác với đánh giá lại (lãi lỗ **chưa** thực hiện, cuối kỳ), đây là lãi lỗ **đã** thực hiện: hoá đơn ngoại tệ lập ở tỷ giá này, thu hoặc trả tiền ở tỷ giá khác. ERPNext xử lý bằng **một phiếu kế toán tự sinh**
loại `Exchange Gain Or Loss` đi kèm phiếu thanh toán (hoặc phiếu kế toán, hoặc đối trừ), **không** nhét vào dòng của phiếu thanh toán. Cột `exchange_rate`, `exchange_gain_loss` ở dòng tham chiếu phiếu thanh toán,
và cờ `is_exchange_gain_loss` ở dòng khấu trừ **đã có sẵn trong erp2 ở GĐ1** ([so-va-thanh-toan.md](so-va-thanh-toan.md), `payment_entry_reference.exchange_rate`, `.exchange_gain_loss`, `payment_entry_deduction.is_exchange_gain_loss`),
hiện luôn là 1 và 0 ([payments.ts:303](../../../server/accounting/payments.ts)). Không có trường mới cần thêm ở đây; B17 chỉ **bật luật**.

### 5.1 Luật

- **Tính theo từng dòng tham chiếu** (`calculate_base_allocated_amount_for_reference`, `payment_entry.py:1229`): `tiền công ty theo tỷ giá phiếu = số phân bổ × tỷ giá phiếu` (nguồn nếu thu, đích nếu chi);
  `tiền công ty theo tỷ giá hoá đơn = số phân bổ × exchange_rate của dòng (tỷ giá hoá đơn)`; `exchange_gain_loss = hai số trừ nhau` (`:1267`). Dương là lãi cho bên thu (và là lỗ cho bên chi).
- **Phiếu chuyển nội bộ khác tiền tệ** (`set_exchange_gain_loss`, `:1322`): `chênh lệch = số tiền công ty đã chi (base_paid_amount) − số tiền công ty đã nhận (base_received_amount) − các khoản khấu trừ khác`; tự thêm **một dòng khấu trừ**
  `is_exchange_gain_loss = 1` với tài khoản chênh lệch (tài khoản phí ngân hàng nếu hai tài khoản cùng tiền tệ, ngược lại tài khoản lãi lỗ ròng) và bộ phận chi phí mặc định (`:1346-1382`). Thiếu tài khoản thì từ chối khi duyệt, cảnh báo khi lưu nháp.
  **Erp2 đã làm nhánh này** (`payment-rules.ts:986` tự thêm dòng khấu trừ, `EXCHANGE_ACCOUNT_REQUIRED`); chỉ nhánh phiếu thu/chi đối trừ hoá đơn khác tiền tệ là chưa.
- **Ghi sổ** (`make_exchange_gain_loss_journal`, `accounts/services/exchange_gain_loss.py:56`, gọi ở `payment_entry.py:1521` sau khi ghi sổ phiếu): với mỗi dòng tham chiếu có `exchange_gain_loss ≠ 0`, chưa có phiếu cho cặp
  (dòng tham chiếu, phiếu thanh toán), tạo **một phiếu kế toán** `Exchange Gain Or Loss`, `multi_currency = 1`, `is_system_generated = 1` (`create_gain_loss_journal`, `accounts/utils.py:2650`):
  - dòng tài khoản phải thu/phải trả: bên nợ/có theo dấu (lãi → nợ phải thu; phải trả thì đảo), **số tiền công ty = |chênh lệch|, số ngoại tệ = 0, tỷ giá = 0**;
  - dòng tài khoản lãi hoặc lỗ: tiền công ty = |chênh lệch|, tỷ giá 1; tài khoản lấy theo dấu: lãi tỷ giá thì `exchange_gain_account`, lỗ thì `exchange_loss_account`, thiếu thì dùng `exchange_gain_loss_account`; **bắt buộc là tài khoản bằng tiền công ty**;
  - ngày ghi là `posting_date` của phiếu thanh toán (hoặc ngày hoá đơn, hoặc ngày đối trừ, tuỳ `exchange_gain_loss_posting_date`); bộ phận chi phí, dự án và chiều kế toán lấy từ phiếu thanh toán;
  - phiếu này **được miễn kiểm cân nợ có** (hai bên đều tiền công ty nên luôn cân; nhưng dòng phải thu có số ngoại tệ 0) và **không kiểm số tiền không** (`voucher_type = Exchange Gain Or Loss` và `multi_currency`): **đã có sẵn trong erp2** (`journal-entry.ts:90`, `posting-types.ts:166`).
- **Huỷ**: huỷ phiếu thanh toán hoặc phiếu kế toán gốc thì huỷ các phiếu chênh lệch tương ứng (`cancel_exchange_gain_loss_journal`, `accounts/utils.py:850`); huỷ **chỉ** phiếu có đúng hai dòng tham chiếu cặp (hoá đơn, phiếu thanh toán).
- **Không ghi hai lần**: `gain_loss_journal_already_booked` (`exchange_gain_loss.py:21`) tìm phiếu đã có trên cặp (tài khoản lãi lỗ, loại, tên, số dòng tham chiếu) và so tổng nợ, tổng có với số chênh lệch; trùng thì bỏ qua.
- Nhánh phiếu kế toán gốc: dòng của phiếu kế toán có `difference_account` và `difference_amount` cũng tạo phiếu chênh lệch (`:79-120`); hoá đơn có tạm ứng đối trừ (`payment_entry` và `advance` của hoá đơn) cũng đi đường này.

### 5.2 Bút toán ví dụ

Hoá đơn bán 1.000 USD, ngày 05/03, tỷ giá 25.000, khách A. Ngày 20/03 khách trả đủ 1.000 USD vào tài khoản ngân hàng USD, tỷ giá ngày 20/03 là 25.400.

1. Hoá đơn (như hiện nay, tiền VND): Nợ 131 (1.000 USD) **25.000.000**; Có 511 **25.000.000** (bỏ thuế cho gọn).
2. Phiếu thu: Nợ 1122 (1.000 USD @25.400) **25.400.000**; Có 131 (1.000 USD @25.400) **25.400.000**. Sổ cái 131 lúc này **Có 400.000 thừa** so với hoá đơn (nợ 25.000.000, có 25.400.000).
3. Phiếu `Exchange Gain Or Loss` (`exchange_gain_loss = 25.400.000 − 25.000.000 = +400.000`, thu tiền, dương là lãi): Nợ 131 (số ngoại tệ 0) **400.000**; Có **515** **400.000**.
   Kết quả 131 về 0 cả tiền VND lẫn tiền USD; 515 tăng 400.000.

Bên mua (hoá đơn mua 1.000 USD ngày 05/03 @25.000, trả 20/03 @25.400): phiếu chi Nợ 331 25.400.000, Có 1122 25.400.000; chênh lệch dương ở bên chi là **lỗ**, phiếu chênh lệch: Nợ **635** 400.000; Có 331 (số ngoại tệ 0) 400.000. Hoá đơn có 331 = Có 25.000.000, nợ 25.400.000 + có 400.000 → 0 ✓.

Số tiền ngoại tệ ở 131 và 331 **không đổi** do phiếu chênh lệch (cột ngoại tệ của dòng này là 0), nên báo cáo công nợ theo ngoại tệ vẫn đúng.

### 5.3 Quyền, việc nền

Không thêm quyền: phiếu chênh lệch sinh ra cùng giao dịch với phiếu gốc, theo quyền của phiếu gốc. Không thêm việc nền. Đây là **đường ghi sổ**, không phải việc nền; nó chạy trong cùng giao dịch ghi sổ của phiếu thanh toán,
nên đúng khi có từ hai tiến trình (khoá theo phiếu và theo cặp tham chiếu như ghi sổ hiện nay).

---

## 6. Sổ tài chính (Finance Book)

### 6.1 `finance_book` — Sổ tài chính (Finance Book)

Danh mục một trường, **không duyệt**. Mục đích: một công ty giữ **hai bộ khấu hao song song** (ví dụ một bộ theo thuế, một bộ theo chuẩn mực kế toán), mỗi bộ một sổ; các bút toán khấu hao gắn sổ riêng, báo cáo lọc theo sổ.
`autoname = field:finance_book_name`. Quyền ERPNext: `Accounts Manager` đọc-viết-tạo-xoá; `Accounts User`, `Auditor` chỉ đọc. Đề xuất: `doc.financeBook`; mọi chứng từ kế toán có thể gắn (xem 6.2).

| fieldname           | Label ERPNext | Cột erp2          | Nhãn tiếng Việt  | Kiểu | Options | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                                                                        | GĐ  |
| ------------------- | ------------- | ----------------- | ---------------- | ---- | ------- | -------- | -------- | ------------ | --------------------------------------------------------------------------------------------------- | --- |
| `finance_book_name` | Name          | `financeBookName` | Tên sổ tài chính | Data |         |          |          |              | duy nhất; duy nhất; tên bản ghi chính là tên; dùng để chạy hai sổ khấu hao song song và lọc báo cáo | 3   |

### 6.2 Sổ tài chính đi vào đâu

`finance_book` là cột trên các bảng sau, **đã có ở erp2 từ GĐ1** (kiểu chuỗi, [posting-types.ts:97,236](../../../server/accounting/posting-types.ts), [period-closing.ts:886](../../../server/accounting/period-closing.ts), [ledger-sql.ts:97](../../../server/accounting/ledger-sql.ts)):

- dòng sổ cái (`generalLedgerEntries.financeBook`) và dòng sổ đối tượng (`paymentLedgerEntries.financeBook`): luôn rỗng ở GĐ1;
- dòng hoá đơn khi là tài sản cố định (`salesInvoiceItems.financeBook`, `purchaseInvoiceItems.financeBook`), để chọn sổ khấu hao cho tài sản bán đi hoặc mua vào;
- phiếu kế toán (`journalEntries.financeBook`): phiếu khấu hao và phiếu đánh giá lại tài sản gắn sổ;
- số dư đóng sổ (`accountClosingBalances.financeBook`).

Luật dùng (`general_ledger.py:323`, báo cáo `general_ledger`, `trial_balance`, `balance_sheet`, `profit_and_loss_statement`, `cash_flow`): báo cáo lọc theo `finance_book`; **lọc "sổ mặc định" lấy các dòng không gắn sổ cộng
các dòng của sổ mặc định công ty** (`default_finance_book` của công ty). Số liệu lọc theo sổ khác chỉ lấy dòng gắn **đúng sổ đó** cộng dòng không gắn sổ nào (phần chung của mọi sổ). Chỗ mã đối chiếu: các báo cáo thêm
`finance_book` vào bộ lọc, và `get_balance_on`/số dư đóng sổ nhận tham số `finance_book`; tôi chỉ xác nhận cột có mặt ở bước ghi sổ cái (`general_ledger.py:323`). Chi tiết điều kiện lọc ở từng báo cáo là việc của B17/B20 khi mở từng báo cáo,
và nằm ở "Chỗ chưa chắc" 8.

Erp2 đã có cột; **B17 (hoặc B20) chỉ cần**: danh mục `financeBooks`, khoá tới nó ở các cột trên, ô chọn "Sổ tài chính" ở bộ lọc Sổ cái, Bảng cân đối số phát sinh, Bảng cân đối kế toán, Báo cáo kết quả; và công ty có
`defaultFinanceBook`. Đường ghi sổ chỉ cần chuyển `financeBook` từ chứng từ vào dòng sổ cái (hiện chuyển null: `posting.ts:1386, 2040`).

---

## 7. Bảo lãnh ngân hàng (Bank Guarantee)

### 7.1 `bank_guarantee` — Thư bảo lãnh ngân hàng (Bank Guarantee)

Màn hình nhập, GĐ3, **có duyệt**, **không ghi sổ** (không có `make_gl_entries`; `bank_guarantee.py` chỉ có `validate`, `on_submit` và `get_voucher_details`). Là sổ theo dõi thư bảo lãnh: ngân hàng bảo lãnh cho ta với bên kia (`Providing`,
ví dụ bảo lãnh thực hiện hợp đồng ta nhận) hoặc bên kia nhờ ngân hàng của họ bảo lãnh cho ta (`Receiving`); ký quỹ bao nhiêu, phí bao nhiêu, hết hạn khi nào. `autoname = ACC-BG-.YYYY.-.#####`, `title_field = customer`.
Quyền ERPNext: `Accounts Manager` đọc-viết-tạo-xoá-duyệt-huỷ; `Accounts User` đọc-viết-tạo-duyệt (không xoá, không huỷ). Đề xuất: `doc.bankGuarantee`; kế toán trưởng huỷ.

| fieldname               | Label ERPNext           | Cột erp2              | Nhãn tiếng Việt                | Kiểu         | Options                 | Bắt buộc | Mặc định | `depends_on`                                               | Chỉ đọc / sao chép / ghi chú                                                                                                                                                                  | GĐ        |
| ----------------------- | ----------------------- | --------------------- | ------------------------------ | ------------ | ----------------------- | -------- | -------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `bg_type`               | Bank Guarantee Type     | `bgType`              | Loại bảo lãnh                  | Select       | / Receiving / Providing | có       |          |                                                            | `Receiving` (bảo lãnh nhận: ngân hàng của bên kia bảo lãnh cho ta) hoặc `Providing` (bảo lãnh phát hành: ngân hàng ta bảo lãnh cho bên kia); bắt buộc                                         | 3         |
| `reference_doctype`     | Reference Document Type | `referenceDoctype`    | Loại chứng từ tham chiếu       | Link         | DocType                 |          |          |                                                            | ERPNext chỉ cho đơn bán và đơn mua (`bank_guarantee.js` `set_query`); erp2 chưa có đơn hàng nên chỉ cho hoá đơn bán (với `Receiving`) và hoá đơn mua (với `Providing`), xem "Chỗ chưa chắc" 7 | 3         |
| `reference_docname`     | Reference Document Name | `referenceDocname`    | Chứng từ tham chiếu            | Dynamic Link | reference_doctype       |          |          |                                                            | chọn thì nạp tổng tiền, đối tượng, dự án từ chứng từ (`get_voucher_details`, `bank_guarantee.py:59`)                                                                                          | 3         |
| `customer`              | Customer                | `customer`            | Khách hàng                     | Link         | Customer                |          |          | hiện khi `eval: doc.reference_doctype == "Sales Order"`    | hiện khi chứng từ tham chiếu là chứng từ bán                                                                                                                                                  | 3         |
| `supplier`              | Supplier                | `supplier`            | Nhà cung cấp                   | Link         | Supplier                |          |          | hiện khi `eval: doc.reference_doctype == "Purchase Order"` | hiện khi chứng từ tham chiếu là chứng từ mua                                                                                                                                                  | 3         |
| `project`               | Project                 | `project`             | Dự án                          | Link         | Project                 |          |          |                                                            | sửa được sau duyệt; sửa được sau duyệt; khoá chọn lọc theo khách                                                                                                                              | 3         |
| `amount`                | Amount                  | `amount`              | Số tiền bảo lãnh               | Currency     |                         | có       |          |                                                            | bắt buộc                                                                                                                                                                                      | 3         |
| `start_date`            | Start Date              | `startDate`           | Ngày bắt đầu                   | Date         |                         | có       |          |                                                            | bắt buộc                                                                                                                                                                                      | 3         |
| `validity`              | Validity in Days        | `validity`            | Hiệu lực (ngày)                | Int          |                         |          |          |                                                            | số ngày; `end_date = start_date + validity − 1` (`set_end_date`, `bank_guarantee.js:73`), tính khi nhập                                                                                       | 3         |
| `end_date`              | End Date                | `endDate`             | Ngày hết hạn                   | Date         |                         |          |          |                                                            | chỉ đọc; chỉ đọc                                                                                                                                                                              | 3         |
| `bank`                  | Bank                    | `bank`                | Ngân hàng                      | Link         | Bank                    |          |          |                                                            | bắt buộc khi duyệt (`on_submit`, `:55`)                                                                                                                                                       | 3         |
| `bank_account`          | Bank Account            | `bankAccount`         | Tài khoản ngân hàng            | Link         | Bank Account            |          |          |                                                            | lọc theo ngân hàng đã chọn; nạp `account`, `bank_account_no`, `iban`, `branch_code` (`bank_guarantee.js` `add_fetch`)                                                                         | 3         |
| `account`               | Account                 | `account`             | Tài khoản kế toán              | Link         | Account                 |          |          |                                                            | chỉ đọc; chỉ đọc; lấy từ tài khoản ngân hàng                                                                                                                                                  | 3         |
| `bank_account_no`       | Bank Account No         | `bankAccountNo`       | Số tài khoản                   | Data         |                         |          |          |                                                            | chỉ đọc; chỉ đọc; lấy từ tài khoản ngân hàng                                                                                                                                                  | 3         |
| `iban`                  | IBAN                    | `iban`                | IBAN                           | Data         | IBAN                    |          |          |                                                            | chỉ đọc; chỉ đọc; erp2 lưu nhưng không hiện nếu tài khoản không có (người Việt ít dùng)                                                                                                       | 3         |
| `branch_code`           | Branch Code             | `branchCode`          | Mã chi nhánh                   | Data         |                         |          |          |                                                            | chỉ đọc; chỉ đọc; lấy từ tài khoản ngân hàng                                                                                                                                                  | 3         |
| `swift_number`          | SWIFT number            | `swiftNumber`         | Mã SWIFT                       | Data         |                         |          |          |                                                            | chỉ đọc; chỉ đọc; lấy từ ngân hàng                                                                                                                                                            | 3         |
| `more_information`      | Clauses and Conditions  | `moreInformation`     | Điều khoản và điều kiện        | Text Editor  |                         |          |          |                                                            | văn bản dài                                                                                                                                                                                   | 3         |
| `bank_guarantee_number` | Bank Guarantee Number   | `bankGuaranteeNumber` | Số thư bảo lãnh                | Data         |                         |          |          |                                                            | duy nhất; duy nhất; bắt buộc khi duyệt (`:51`)                                                                                                                                                | 3         |
| `name_of_beneficiary`   | Name of Beneficiary     | `nameOfBeneficiary`   | Tên người thụ hưởng            | Data         |                         |          |          |                                                            | bắt buộc khi duyệt (`:53`)                                                                                                                                                                    | 3         |
| `margin_money`          | Margin Money            | `marginMoney`         | Tiền ký quỹ                    | Currency     |                         |          |          |                                                            | số tiền ngân hàng giữ làm bảo đảm                                                                                                                                                             | 3         |
| `charges`               | Charges Incurred        | `charges`             | Phí bảo lãnh                   | Currency     |                         |          |          |                                                            | chỉ để ghi nhận; không tự sinh bút toán                                                                                                                                                       | 3         |
| `fixed_deposit_number`  | Fixed Deposit Number    | `fixedDepositNumber`  | Số hợp đồng tiền gửi có kỳ hạn | Data         |                         |          |          |                                                            | khi ký quỹ bằng tiền gửi có kỳ hạn                                                                                                                                                            | 3         |
| `amended_from`          | Amended From            | `amendedFrom`         | Sửa từ                         | Link         | Bank Guarantee          |          |          |                                                            | chỉ đọc; không sao chép; trường nội bộ Frappe; erp2 huỷ và lập lại                                                                                                                            | Không làm |

#### Luật kiểm và tính tự động

- **`validate`** (`bank_guarantee.py:46`): phải chọn **khách hàng hoặc nhà cung cấp** ("Select the customer or supplier").
- **`on_submit`** (`:50-56`): bắt buộc có số thư bảo lãnh, tên người thụ hưởng và ngân hàng; thiếu thì từ chối duyệt.
- **Nạp chứng từ tham chiếu** (`get_voucher_details`, `:59`): `Receiving` đọc đơn bán (tổng tiền, khách, dự án); `Providing` đọc đơn mua (tổng tiền, nhà cung cấp). Có kiểm quyền xem bảng `Bank Guarantee`, không kiểm quyền xem đơn
  ("the form is the boundary"). Erp2 chưa có đơn hàng: dùng hoá đơn bán và hoá đơn mua (xem "Chỗ chưa chắc" 7).
- **Hết hạn**: `end_date = start_date + validity − 1` (`bank_guarantee.js:73-75`), tính ở trình duyệt mỗi lần đổi `start_date` hoặc `validity`. Erp2 tính **ở máy chủ** khi lưu (không tin cột tính ở trình duyệt).
- Không có trạng thái, không có đối chiếu sổ cái, không tự trừ ký quỹ khỏi tiền gửi. ERPNext để người dùng tự ghi bút toán ký quỹ bằng phiếu kế toán, nếu cần.

#### Việc nền

ERPNext **không có** nhắc hết hạn. Erp2 đề xuất một lịch theo ngày `erp2.accounting-bank-guarantee-due`: nhắc kế toán trưởng (qua thông báo, mẫu "thư bảo lãnh sắp hết hạn") khi `end_date` còn 30 và 7 ngày. Ghi bản nhắc vào bảng chạy khoá duy nhất
(bảo lãnh, mốc nhắc) để hai tiến trình không nhắc hai lần. **Không bắt buộc cho B17**; đưa vào "Chỗ chưa chắc" 9.

#### Quyền

Như đầu mục.

---

## 8. Các trường GĐ3 đã ghi sẵn

Những trường ngoại tệ và sổ tài chính đã nằm ở ba bảng trường GĐ1 và GĐ2 ở giai đoạn `3 (lưu từ GĐ1)` hoặc `3 (lưu từ GĐ2)`: cột **đã có ở erp2**, luôn là VND và 1, B17 chỉ bật luật và giao diện.
Liệt kê theo bảng để việc B17 kiểm từng cột:

| Bảng                                                     | Cột (camelCase)                                                                                                                                                                                                                                                                 | Hiện trạng                                                             | B17 làm gì                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| hoá đơn bán, hoá đơn mua                                 | `currency`, `conversionRate`, `priceListCurrency`, `plcConversionRate`, `partyAccountCurrency`                                                                                                                                                                                  | `VND`, `1`, `1`, `VND` (chỉ đọc, ẩn)                                   | mở giao diện chọn tiền tệ, nạp tỷ giá theo ngày lập, cho sửa tay                                                                                                                                                                                                                     |
| hoá đơn bán, hoá đơn mua (đầu phiếu)                     | `baseTotal`, `baseNetTotal`, `baseTotalTaxesAndCharges`, `baseDiscountAmount`, `baseGrandTotal`, `baseRoundingAdjustment`, `baseRoundedTotal`, `basePaidAmount`, `baseChangeAmount`, `baseWriteOffAmount`                                                                       | bằng số gốc                                                            | tính theo `conversionRate`; độ chính xác theo tiền công ty (cột `base_*`), không theo tiền hoá đơn ([accounting.md của quy tắc](../../../.agents/rules/accounting.md), mục "Sửa thiếu sót phiên rà A", điểm 7: "cột `base_*` cho GĐ3 đã có cột và server tính; không làm giao diện") |
| hoá đơn bán, hoá đơn mua (dòng hàng)                     | `baseRate`, `baseAmount`, `baseNetRate`, `baseNetAmount`, `basePriceListRate`, `baseRateWithMargin`                                                                                                                                                                             | bằng số gốc                                                            | như trên                                                                                                                                                                                                                                                                             |
| hoá đơn bán, hoá đơn mua (dòng thuế)                     | `baseTaxAmount`, `baseTotal`, `baseTaxAmountAfterDiscountAmount`                                                                                                                                                                                                                | bằng số gốc                                                            | như trên                                                                                                                                                                                                                                                                             |
| phiếu thanh toán                                         | `paidFromAccountCurrency`, `paidToAccountCurrency`, `sourceExchangeRate`, `targetExchangeRate`                                                                                                                                                                                  | VND, VND, 1, 1                                                         | mở giao diện, nạp tỷ giá, tính `base_*` hai chiều (`set_amounts`, `payment_entry.py:1163`)                                                                                                                                                                                           |
| phiếu thanh toán, dòng tham chiếu                        | `exchangeRate`, `exchangeGainLoss`                                                                                                                                                                                                                                              | `1`, `0`                                                               | tính theo mục 5.1                                                                                                                                                                                                                                                                    |
| phiếu thanh toán, dòng khấu trừ                          | `isExchangeGainLoss`                                                                                                                                                                                                                                                            | `0`                                                                    | luật mục 5.1 (nhánh nội bộ khác tiền tệ **đã làm**)                                                                                                                                                                                                                                  |
| phiếu thanh toán                                         | `financeBook` (nếu có), tỷ giá hai bên khi có phí                                                                                                                                                                                                                               | rỗng                                                                   | mục 6                                                                                                                                                                                                                                                                                |
| phiếu kế toán                                            | `multiCurrency` (đầu phiếu), `accountCurrency`, `exchangeRate` (dòng), `debitInAccountCurrency`, `creditInAccountCurrency`                                                                                                                                                      | `false`, VND, `1`, số bằng nợ có                                       | bỏ chặn `ACCOUNTING_JE_MULTI_CURRENCY`; nhập tỷ giá từng dòng; mục 9                                                                                                                                                                                                                 |
| phiếu kế toán, dòng                                      | `differenceAccount`, `differenceAmount`, `differencePostingDate` (tên theo GĐ2)                                                                                                                                                                                                 | ghi trong [so-va-thanh-toan.md](so-va-thanh-toan.md) mục phiếu kế toán | nhánh lãi lỗ ở phiếu kế toán gốc, mục 5.1                                                                                                                                                                                                                                            |
| sổ cái                                                   | `accountCurrency`, `debitInAccountCurrency`, `creditInAccountCurrency`, `transactionCurrency`, `transactionExchangeRate`, `debitInTransactionCurrency`, `creditInTransactionCurrency`, `debitInReportingCurrency`, `creditInReportingCurrency`, `reportingCurrencyExchangeRate` | VND, bằng nợ có, VND, 1                                                | ghi đúng số theo từng cột; tiền tệ báo cáo (`reporting`) là **GĐ sau**, xem "Chỗ chưa chắc" 10                                                                                                                                                                                       |
| sổ cái                                                   | `financeBook`                                                                                                                                                                                                                                                                   | `null`                                                                 | mục 6                                                                                                                                                                                                                                                                                |
| sổ đối tượng (`paymentLedgerEntries`)                    | `accountCurrency`, `amountInAccountCurrency`, `financeBook`                                                                                                                                                                                                                     | VND, bằng `amount`, `null`                                             | ghi đúng số ngoại tệ; đối trừ theo số ngoại tệ                                                                                                                                                                                                                                       |
| yêu cầu thanh toán, phiếu nhắc nợ, lặp định kỳ, thuê bao | `currency`, `conversionRate` hoặc tương đương                                                                                                                                                                                                                                   | VND, 1                                                                 | thuê bao bỏ chặn `ACCOUNTING_SUB_CURRENCY` ([subscription.ts:642](../../../server/accounting/subscription.ts)); nhắc nợ bỏ chặn `ACCOUNTING_DUNNING_CURRENCY` ([dunning.ts:466](../../../server/accounting/dunning.ts))                                                              |
| giao dịch ngân hàng                                      | `currency`                                                                                                                                                                                                                                                                      | VND                                                                    | bỏ chặn `ACCOUNTING_BANK_CURRENCY` ([bank-transaction.ts:234](../../../server/accounting/bank-transaction.ts)): giao dịch ngoại tệ khớp với tài khoản ngoại tệ                                                                                                                       |
| tự đối chiếu (`autoReconcile…`)                          | `exchangeRate`                                                                                                                                                                                                                                                                  | `1`                                                                    | theo tỷ giá thật                                                                                                                                                                                                                                                                     |
| công ty                                                  | `exchangeGainLossAccount`, `exchangeGainAccount`, `exchangeLossAccount`, `unrealizedExchangeGainLossAccount`, `defaultFinanceBook`, `autoExchangeRateRevaluation`, `autoErrFrequency`, `submitErrJv`                                                                            | rỗng, không dùng                                                       | mục 4                                                                                                                                                                                                                                                                                |
| cài đặt kế toán                                          | `allowStale`, `staleDays`, `exchangeGainLossPostingDate`, `allowPeggedCurrenciesExchangeRates`                                                                                                                                                                                  |                                                                        | mục 4                                                                                                                                                                                                                                                                                |

---

## 9. Thứ tự build và phụ thuộc

Theo kế hoạch ([accounting-completion-plan.md](../accounting-completion-plan.md), đợt B). Đề xuất chia B17 thành bốn bước nhỏ, mỗi bước là một đợt ghi sổ đúng và kiểm được:

**B17-1: danh mục tiền tệ và sổ tỷ giá** (mục 1, 2): bảng `currencies`, `currencyExchanges` (khoá duy nhất theo tên bản ghi), `currencyExchangeSettings` (+ hai bảng con), `fxFetchRuns`; hàm `getExchangeRate` theo đúng mục 1.1 (bước 1 đến 5);
việc nền `erp2.accounting-fx-fetch` (mục 2.4); công ty `defaultCurrency` lấy từ danh mục, `precision` theo tiền tệ. **Không** đổi chứng từ nào.

- Đo được: nhập tỷ giá, gọi `getExchangeRate` ra đúng số theo thứ tự ưu tiên (đúng bản ghi, bản ghi một phía thắng cả hai phía, ngược chiều, rỗng); việc nền chạy hai lần không tạo bản ghi thứ hai.

**B17-2: chứng từ đa tiền tệ** (mục 8): bỏ các chặn một tiền tệ (mục 10); hoá đơn, phiếu thanh toán, phiếu kế toán lấy tỷ giá, tính cột `base_*`, ghi các cột ngoại tệ của sổ cái; tài khoản có tiền tệ riêng
(`ACCOUNTING_ACCOUNT_CURRENCY_LOCKED` đổi nghĩa: khoá khi đã có bút toán). Phụ thuộc B17-1.

- Đo được: hoá đơn 1.000 USD @25.000 ra sổ cái 131 nợ 25.000.000 VND và 1.000 USD; báo cáo công nợ theo ngoại tệ đúng.

**B17-3: chênh lệch tỷ giá đã thực hiện** (mục 5): luật `exchange_gain_loss` ở dòng tham chiếu, phiếu `exchangeGainOrLoss` sau khi ghi sổ phiếu thanh toán, huỷ theo, không ghi hai lần, cài đặt `exchangeGainLossPostingDate`. Phụ thuộc B17-2.

- Đo được: ví dụ 5.2 ra đúng bốn dòng; huỷ phiếu thu thì phiếu chênh lệch cũng huỷ; ghi lại hai lần không tạo phiếu thứ hai.

**B17-4: đánh giá lại** (mục 3, 4): `exchangeRateRevaluations` (+ dòng), hai phiếu kế toán sinh ra, phiếu đảo, việc nền tự động, nguồn `tt99.fxRevaluation`. Phụ thuộc B17-3 (cần số dư ngoại tệ thật).

- Đo được: ví dụ 3.1 cho đúng tám dòng cân 202.400.000; B03 mã 04 và mã 61 đổi từ 0 sang số thật (mã 61 theo phần đánh giá lại của tài khoản tiền).

**Sổ tài chính** (mục 6) chen vào B17-2 (cột đã có) hoặc làm cùng B20 (khấu hao gắn sổ); **bảo lãnh ngân hàng** (mục 7) độc lập, làm lúc nào cũng được. Nên làm bảo lãnh trước B17-2 nếu muốn một việc nhỏ ra sớm.

---

## 10. Ảnh hưởng tới phần đã build

### 10.1 Bảng và cột phải thêm hoặc sửa

| Nơi                                                                                                                   | Đổi                                                                                                                                                                                                                                                                                            | Việc  |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| mới                                                                                                                   | `currencies`, `currencyExchanges`, `currencyExchangeSettings` (+ `currencyExchangeSettingsDetails`, `currencyExchangeSettingsResults`), `fxFetchRuns`, `financeBooks`, `exchangeRateRevaluations`, `exchangeRateRevaluationAccounts`, `revaluationRuns`, `bankGuarantees`; migration có `down` | B17   |
| công ty                                                                                                               | thêm các cột ở mục 4 (đã GĐ3 ở khai-bao.md); `defaultCurrency` chuyển từ chuỗi cố định sang khoá tới `currencies`                                                                                                                                                                              | B17-1 |
| tài khoản                                                                                                             | `accountCurrency`: bỏ ràng buộc "luôn bằng tiền công ty"; tài khoản có thể đặt tiền tệ riêng khi **chưa có bút toán** (`ACCOUNTING_ACCOUNT_CURRENCY_LOCKED` giữ cho trường hợp đã có bút toán)                                                                                                 | B17-2 |
| hoá đơn bán, hoá đơn mua, phiếu thanh toán, phiếu kế toán, nhắc nợ, thuê bao, yêu cầu thanh toán, giao dịch ngân hàng | các cột ở mục 8: mở giao diện, tính và kiểm                                                                                                                                                                                                                                                    | B17-2 |
| sổ cái, sổ đối tượng                                                                                                  | ghi đúng cột ngoại tệ; chỉ mục theo `accountCurrency` nếu báo cáo ngoại tệ chậm                                                                                                                                                                                                                | B17-2 |
| `tt99.fxRevaluation`                                                                                                  | trả số thật (mục 3.1)                                                                                                                                                                                                                                                                          | B17-4 |

### 10.2 Các mục "lệch ERPNext có chủ ý" dựa trên "một tiền tệ" **phải gỡ** khi làm B17

Mỗi dòng dưới đây là một chỗ ghi trong [accounting.md của quy tắc](../../../.agents/rules/accounting.md) hoặc trong mã; gỡ nghĩa là đổi chặn thành tính thật và sửa đúng dòng ghi chú lệch:

1. Mục "**Giai đoạn 1 chỉ có một tiền tệ**" (cả ba đoạn: `defaultCurrency` mặc định VND, `ACCOUNTING_ACCOUNT_CURRENCY`, `ACCOUNTING_ACCOUNT_CURRENCY_LOCKED`, `ACCOUNTING_COMPANY_CURRENCY_LOCKED`): tài khoản đặt tiền tệ riêng; đổi tiền công ty vẫn bị khoá khi đã có bút toán.
   Mã: `server/accounting/rules.ts:102, 288`, `server/accounting/company.ts:150`.
2. **Phiếu kế toán**: "một công ty và một tiền tệ nên không có `company`, nhiều tiền tệ bị từ chối (`ACCOUNTING_JE_MULTI_CURRENCY`)" (dòng "Độ lệch so với ERPNext", phiếu kế toán): bỏ chặn ở `journal-rules.ts:364`; `row.exchangeRate = 1` (`:369`) thành tính theo `get_exchange_rate`;
   cũng bỏ ghi chú `journal-types.ts:11` (phiếu `exchangeGainOrLoss` "chưa thể có ở GĐ1"). **Cũng sửa**: "tỷ giá chưa làm" (cùng đoạn).
3. **Hoá đơn** ("lệch ERPNext: một tiền tệ, tỷ giá 1, ngoại tệ chỉ lưu cột", mục hoá đơn; và dòng "cờ kiểm thiếu tỷ giá ngoại tệ ném `ACCOUNTING_...`"): `invoice-rules.ts:144, 280, 612` (`conversionRate` đặt 1) thành `getExchangeRate`; `invoice-fields.ts:105, 301`.
4. **Phiếu thanh toán** ("một tiền tệ nên không có bút toán lãi/lỗ tỷ giá", mục phiếu thanh toán): chặn `ACCOUNTING_PE_CURRENCY` ([payment-fields.ts:30](../../../server/accounting/payment-fields.ts)); `payment-rules.ts:212-213` và `payments.ts:303-304` (đặt `exchangeRate 1`, `exchangeGainLoss 0`).
5. **Sổ cái**: `posting.ts:1665` (`ACCOUNTING_GL_CURRENCY`: dòng phải bằng tiền tệ tài khoản): giữ luật (đúng ERPNext `gl_entry.py:281 validate_currency`) nhưng đổi **giá trị mong đợi** từ "tiền công ty" sang `account.accountCurrency ?? company.defaultCurrency` (đã đúng ở mã; kiểm lại tiền tệ giao dịch).
6. **Nhắc nợ, thuê bao, giao dịch ngân hàng**: `ACCOUNTING_DUNNING_CURRENCY`, `ACCOUNTING_SUB_CURRENCY`, `ACCOUNTING_BANK_CURRENCY` (mục 8).
7. **Báo cáo công nợ và sổ cái**: các báo cáo hiện bỏ qua cột ngoại tệ (hoặc coi bằng tiền công ty); phải thêm bộ lọc "tiền tệ" và cột ngoại tệ (`gd2-bao-cao.md`: sổ cái, sổ công nợ, tuổi nợ, bảng cân đối số phát sinh có cột `debitInAccountCurrency`/`creditInAccountCurrency`).
8. **Báo cáo tài chính TT99**: nguồn `tt99.fxRevaluation` (mục 3.1, "trả 0 cho tới khi B17") trả số thật ở B03 mã 04 và mã 61; kiểm lại B01 các chỉ tiêu có tài khoản ngoại tệ.
9. **Tiền tệ báo cáo (`reporting currency`)**: cột `debitInReportingCurrency`/`creditInReportingCurrency` giữ rỗng; không làm ở B17 (xem "Chỗ chưa chắc" 10).
10. **Làm tròn theo tiền tệ**: "VND, độ chính xác 0" cố định ở [accounting.md của quy tắc](../../../.agents/rules/accounting.md): phải thành độ chính xác theo từng cột tiền (USD 2 chữ số), và cột `base_*` theo tiền công ty.
11. **Ghi chú B14**: "tiền tệ đối tác = tiền tệ công ty" của thuê bao ([accounting.md của quy tắc](../../../.agents/rules/accounting.md), dòng 703) và "một công ty, một tiền tệ (VND, độ chính xác 0)" (dòng 658, B13): gỡ khi bật ngoại tệ cho thuê bao và nhắc nợ.

### 10.3 Đường ghi sổ

- `posting.ts` (`PostingService.useStepHandler` các bước 1 đến 10): thêm hai chỗ: (a) sau ghi sổ phiếu thanh toán, phiếu kế toán, đối trừ: bước "chênh lệch tỷ giá" tạo phiếu `exchangeGainOrLoss` trong cùng giao dịch; (b) bước kiểm tiền tệ dòng
  (`ACCOUNTING_GL_CURRENCY`) kiểm theo tiền tệ tài khoản và tiền tệ giao dịch. **Thứ tự mười bước giữ nguyên.**
- Hàm tính `getExchangeRate`, `convertToBase` mới (một nơi duy nhất); mọi bộ tính hoá đơn gọi chung.
- Sổ đối tượng: đối trừ theo **số ngoại tệ**; chênh lệch tiền công ty đi qua phiếu chênh lệch, không sửa dòng sổ đối tượng.

### 10.4 Báo cáo và giao diện đổi

| Nơi                                                | Đổi                                                                                                                                                                                                                                     |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| hoá đơn, phiếu thanh toán, phiếu kế toán           | ô chọn tiền tệ, ô tỷ giá (sửa tay được, nhắc nếu khác bảng tỷ giá quá một ngưỡng), cột tiền công ty                                                                                                                                     |
| Cài đặt hệ thống kế toán                           | thêm: Tiền tệ, Tỷ giá, Nguồn tỷ giá, Đánh giá lại tỷ giá, Sổ tài chính, Bảo lãnh ngân hàng (theo [settings-navigation](../../../.agents/skills/nocobase-app-development/references/settings-navigation.md): không thêm mục sidebar mới) |
| báo cáo công nợ, sổ cái, bảng cân đối số phát sinh | bộ lọc tiền tệ và sổ tài chính; cột ngoại tệ                                                                                                                                                                                            |
| thông báo                                          | mẫu: thiếu tỷ giá ngày hôm nay, đánh giá lại tự động xong hoặc lỗi, thư bảo lãnh sắp hết hạn ([notification-templates.md](../../../.agents/rules/notification-templates.md): đăng ký ở nguồn, xem trước bằng dữ liệu giả)               |

---

## 11. Lệch có chủ ý so với ERPNext (phải gỡ hoặc ghi lại khi build)

1. **Việc lấy tỷ giá**: ERPNext gọi nguồn lúc lập chứng từ; erp2 nạp bảng tỷ giá bằng việc nền (mục 2.4). Hệ quả: lập hoá đơn không bao giờ chờ mạng; ngày chưa có tỷ giá thì báo thiếu thay vì tự gọi.
2. **Ngày đánh giá lại tự động**: ngày cuối kỳ, không phải ngày chạy (mục 3.1).
3. **Tài khoản đánh giá lại tách 515/635** thay vì một tài khoản chưa thực hiện (mục 3.1, theo TT99).
4. **Tỷ giá neo** (`allow_pegged_currencies_exchange_rates`): không làm (mục 4).
5. **`use_http`** của nguồn tỷ giá: không làm; chỉ https (mục 2.1).
6. **Tham chiếu của bảo lãnh**: hoá đơn thay cho đơn hàng (mục 7.1).
7. **`end_date` của bảo lãnh** tính ở máy chủ (mục 7.1).
8. Bốn điểm khác chưa có lệch: nếu build phát hiện lệch mới thì ghi vào đây, kèm lý do.

---

## 12. Chỗ chưa chắc

Mỗi điểm nêu các lựa chọn và lựa chọn mà ERPNext đang làm. Không điểm nào mã ERPNext trả lời thay cho quyết định của chủ app.

1. **Tài khoản lãi lỗ đánh giá lại cuối kỳ (mục 3.1).** (a) Một tài khoản chưa thực hiện, lãi và lỗ bù nhau thành một dòng (**ERPNext đang làm**: `unrealized_exchange_gain_loss_account`, `make_jv_for_revaluation :506-603`, dòng cân bằng `:582-598`); (b) hai dòng 515 (lãi) và
   635 (lỗ), mỗi dòng đánh giá lại ghi một bên, **đề xuất của tôi, đúng hướng dẫn TK 413 ở trang 296 Thông tư 99** (chưa đọc lại trực tiếp văn bản, chỉ theo ghi chú ở [he-thong-tai-khoan-tt99.md](he-thong-tai-khoan-tt99.md)); (c) ghi qua 413 rồi kết chuyển
   cuối năm (kiểu Thông tư 200 cũ; Thông tư 99 giữ 413 nhưng "chỉ cho trường hợp đặc thù"). Cần kế toán trưởng chọn.
2. **Đảo bút toán đánh giá lại.** (a) Người dùng bấm "Đảo" đầu kỳ sau (**ERPNext đang làm**, `make_reverse_journal :605`, phiếu đảo ở nháp); (b) tự đảo ngày đầu kỳ sau bằng việc nền; (c) không đảo, vì ghi thẳng 515/635 là đã "thực hiện" về mặt trình bày.
   Phụ thuộc điểm 1: cách (c) với 515/635 nghĩa là số lãi lỗ chưa thực hiện nằm vĩnh viễn trong kết quả kinh doanh đến lúc thu trả tiền, rồi phiếu chênh lệch **đã thực hiện** (mục 5) tính lại từ tỷ giá hoá đơn, **cộng hai lần** nếu không đảo. Đây là điểm dễ sai số nhất; cần kế toán trưởng chốt trước khi build.
3. **Nguồn tỷ giá.** (a) Giữ ba nguồn của ERPNext và `Custom` (**ERPNext đang làm**); (b) thêm một nguồn tỷ giá niêm yết ngân hàng Việt Nam (ví dụ Vietcombank) làm nguồn mặc định; (c) chỉ nhập tay bảng tỷ giá. Mã ERPNext không có nguồn Việt Nam, nên (b) không có
   nơi để bám; cần quyết định chọn nguồn nào, mua hay nhập hằng ngày. Đề xuất (c) cho B17 đầu, thêm (a) `Custom` sau.
4. **Tỷ giá mua và bán khác nhau.** ERPNext tách hai cờ `for_buying`, `for_selling` (cùng ngày bản ghi một phía thắng). Ngân hàng Việt Nam niêm yết hai giá "mua vào" và "bán ra"; chủ app dùng giá nào cho hoá đơn bán, hoá đơn mua, thu, chi?
   (a) theo ERPNext: hai bản ghi cùng ngày cho từng phía (**ERPNext đang làm**); (b) một tỷ giá giữa cho mọi chứng từ (bỏ hai cờ khỏi giao diện nhưng giữ cột).
5. **Huỷ phiếu đánh giá lại (mục 3.1).** (a) Huỷ luôn các phiếu kế toán sinh ra (đề xuất); (b) như **ERPNext đang làm**: không huỷ, chỉ bỏ liên kết, để người dùng tự huỷ phiếu kế toán. Lý do đề xuất (a): giữ (b) để lại bút toán không còn phiếu cha.
6. **Đánh giá lại theo đối tượng.** ERPNext gom theo (tài khoản, loại đối tượng, đối tượng): mỗi khách là một dòng (**ERPNext đang làm**); lựa chọn khác là gom theo tài khoản, bỏ đối tượng. Tôi giữ theo ERPNext vì sổ công nợ từng đối tượng phải đúng.
7. **Tham chiếu của bảo lãnh ngân hàng.** ERPNext chỉ cho đơn bán và đơn mua. Erp2 chưa có đơn hàng. (a) Cho hoá đơn bán và hoá đơn mua thay (**đề xuất**); (b) để trống cho tới khi có đơn hàng ở giai đoạn Kho; (c) cho chọn tự do một chứng từ bất kỳ.
8. **Lọc theo sổ tài chính ở từng báo cáo (mục 6.2).** Tôi xác nhận cột có mặt ở bước ghi sổ cái (`general_ledger.py:323`) nhưng không đọc hết điều kiện lọc ở từng báo cáo; "dòng không gắn sổ có tính vào mọi sổ không" là điều cần kiểm lại ở
   báo cáo đối chiếu khi B17 hoặc B20 mở báo cáo (ERPNext bản chạy ở :8090 cho xem được, chỉ đọc).
9. **Nhắc hết hạn bảo lãnh (mục 7.1).** ERPNext không có. Có làm không? Đề xuất làm (một lịch nhỏ, mẫu thông báo); không bắt buộc.
10. **Tiền tệ báo cáo (`reporting currency`).** Cột có sẵn ở sổ cái (`debitInReportingCurrency`, `creditInReportingCurrency`, `reportingCurrencyExchangeRate`, GĐ3). Tôi **không đọc nơi ERPNext dùng** (nó là tính năng mới, nằm ở `general_ledger.py` và báo cáo hợp nhất).
    Một công ty Việt Nam không cần nếu chỉ báo cáo bằng VND. Cần quyết định: làm (ghi cột theo tỷ giá), hoặc để rỗng tới khi có nhu cầu.
11. **Số liệu của ví dụ.** Mọi ví dụ số ở mục 3.1 và 5.2 là **số tính tay theo luật ở mã**, tôi chưa đối chiếu với ERPNext chạy thật (không chạy, không đọc dữ liệu). Làm tròn VND bằng 0 chữ số đã dùng số nguyên; USD và JPY khác sẽ có chênh lệch làm tròn (`rounding_loss_allowance`).

### Quyết định của điều phối

Điều phối chốt ngày 2026-11-29. Không điểm nào là chủ app chọn. Nguyên tắc: làm như ERPNext; chỉ lệch khi luật kế toán Việt Nam (TT99) bắt buộc.

1. **Tài khoản lãi lỗ tỷ giá:**
   - Chênh lệch đã thực hiện tách theo dấu: lãi vào 515, lỗ vào 635. TT99 bắt buộc, nên đây là lệch ERPNext có ghi.
   - Đánh giá lại cuối kỳ dùng đúng một tài khoản "chưa thực hiện" như ERPNext, mặc định 4131.
   - Kết chuyển số dư 4131 sang 515 hoặc 635 cuối năm là một phiếu kế toán tay. Màn đánh giá lại ghi rõ việc này.
2. **Đảo bút toán đánh giá lại:** như ERPNext, người dùng bấm "Đảo".
3. **Nguồn tỷ giá:** như ERPNext (các nguồn có sẵn và `Custom`). Mặc định nhập tay.
4. **Tỷ giá mua và bán:** như ERPNext, hai cờ `for_buying` và `for_selling`.
5. **Huỷ phiếu đánh giá lại:** như ERPNext.
6. **Đánh giá lại theo đối tượng:** như ERPNext, gom theo tài khoản và đối tượng.
7. **Tham chiếu của bảo lãnh:**
   - như ERPNext, chỉ đơn hàng. erp2 chưa có đơn hàng nên ô tham chiếu chưa làm;
   - không thay bằng hoá đơn.
8. **Lọc theo sổ tài chính ở báo cáo:** như ERPNext. Phiên B17 đọc hết điều kiện lọc rồi làm đúng.
9. **Nhắc hết hạn bảo lãnh:** ERPNext không có thì không thêm.
10. **Tiền tệ báo cáo:** phiên B17 đọc nơi ERPNext dùng và làm đúng như vậy.
11. **Số liệu ví dụ:** phiên B17 đối chiếu bằng test với số tính theo mã ERPNext; nếu được thì đối chiếu thêm trên ERPNext :8090, chỉ đọc.
