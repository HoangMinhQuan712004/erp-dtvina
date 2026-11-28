# Rà soát A: hoá đơn bán/mua và danh mục khai báo kế toán (GĐ1) so với ERPNext

Ngày rà: 2026-11-28. Người rà: phiên rà độc lập, không sửa mã, không commit. Phạm vi: `accounting-fields/hoa-don.md` và `accounting-fields/khai-bao.md`, cộng các luồng lập/lưu/duyệt/huỷ, trả hàng, điều chỉnh tăng, giữ thanh toán, trả trước, lịch thanh toán, thuế gồm trong giá, chiết khấu cả hoá đơn, hạn mức công nợ.

## Kết luận

Phần trường và phần lớn luật đã đúng và đủ như bảng thiết kế. Không có trường GĐ1 nào thiếu cột trong bảng hay thiếu khai báo ở server. Số tiền, thuế, lịch thanh toán và bút toán khớp ERPNext ở mọi ca tôi thử thật. Có **một lỗi chặn nghiệp vụ** thật: hoá đơn bán bật "chiết khấu thanh toán / ngoài thương mại" không duyệt được. Còn lại là các ô có mà chưa có tác dụng và vài luật chưa có test riêng.

## Cách kiểm và giới hạn

1. Tầng bảng: `pragma table_info` trên `storage/database.sqlite` (cột là snake_case của fieldname ERPNext).
2. Tầng server: khai báo trường trong `server/accounting/invoice-fields.ts`; với danh mục, `GET /api/documents/<loại>` trả danh sách trường và dòng con thật.
3. Tầng giao diện: tìm tên trường camelCase trong khai báo form `client/pages/accounting/invoices/kinds.ts`, `client/pages/catalogs/{config,parts,line-specs}`, `client/pages/settings/accounting/`. Đây là kiểm bằng đọc khai báo; **chưa mở trình duyệt**, nên nhãn, điều kiện hiện, thứ tự ô chưa được nhìn tận mắt. Phép dò theo tên có thể sót với tên chung (`name`, `rate`).
4. Luật: chạy thật qua API trên app đang chạy (cổng 13100) bằng dữ liệu `[e2e] audit A`, rồi huỷ hoặc xoá hết (xác nhận: không còn hoá đơn `approved` mang nhãn đó). Dữ liệu đã tạo: 7 hoá đơn bán và 2 hoá đơn mua (nay là `cancelled` hoặc đã xoá), vài danh mục nháp đã xoá. Bút toán của hoá đơn đã huỷ vẫn nằm trong sổ cái dưới dạng đã đảo.
5. Test chạy lại (lần lượt, có khoá RAM): `packages/accounting-calc` 92/92 xanh; `tests/server/accounting-invoices.test.ts` 12/12; `accounting-setup` 11/11; `accounting-parties` 9/9. **Chưa chạy** `accounting-banking-taxes`, `accounting-controls`, `accounting-payment-entry` vì phiên khác đang giữ khoá RAM; chỉ đọc tên test của chúng.
6. Chưa xem ERPNext chạy ở cổng 8090; so sánh dựa vào mã ERPNext gốc.

## 1. Bảng tổng

Cột "đủ 3 tầng" tính cả trường lệch có ghi (cột con, `company`, `status`). "Chưa hiện" là trường không có ô trên giao diện.

| Doctype                    | Trường GĐ1 (kể cả lưu từ GĐ1) | Đủ 3 tầng | Thiếu bảng | Thiếu server | Chưa hiện trên giao diện |
| -------------------------- | ----------------------------: | --------: | ---------: | -----------: | -----------------------: |
| Sales Invoice              |                            70 |        70 |          0 |            0 |                        0 |
| Sales Invoice Item         |                            33 |        33 |          0 |            0 |                        0 |
| Sales Taxes and Charges    |                            18 |        13 |          0 |            0 |                        5 |
| Sales Invoice Advance      |                             6 |         6 |          0 |            0 |                        0 |
| Payment Schedule           |                            20 |        18 |          0 |            0 |                        2 |
| Item Wise Tax Detail       |                             5 |         5 |          0 |            0 |                        0 |
| Purchase Invoice           |                            82 |        82 |          0 |            0 |                        0 |
| Purchase Invoice Item      |                            32 |        32 |          0 |            0 |                        0 |
| Purchase Taxes and Charges |                            20 |        15 |          0 |            0 |                        5 |
| Purchase Invoice Advance   |                             6 |         6 |          0 |            0 |                        0 |
| **Hoá đơn, cộng**          |                       **292** |   **280** |      **0** |        **0** |                   **12** |

12 trường "chưa hiện" đều là trường ẩn hoặc "hiện ở GĐ3" theo chính bảng thiết kế (xem mục 2).

| Doctype khai báo                                                                                                | Trường GĐ1 | Ghi chú                                                                        |
| --------------------------------------------------------------------------------------------------------------- | ---------: | ------------------------------------------------------------------------------ |
| Account 13, Company 24, Accounts Settings 18, Fiscal Year 6, Cost Center 6                                      |         67 | đủ bảng và server; Company thiếu ô cho 1 trường (mục 2)                        |
| Customer 13, Customer Credit Limit 3, Party Account 3, Customer Group 7                                         |         26 | đủ 3 tầng                                                                      |
| Supplier 12, Supplier Group 5                                                                                   |         17 | đủ 3 tầng                                                                      |
| Item 12, Item Default 15, Item Tax 4, Item Group 5                                                              |         36 | Item Default có 7 trường ảo `vf_*` không lưu, hiện qua `/accounting/inherited` |
| Payment Term 11, Template 3, Template Detail 11                                                                 |         25 | đủ 3 tầng                                                                      |
| Bank 3, Bank Account 13, Mode of Payment 4, MoP Account 2                                                       |         22 | đủ 3 tầng                                                                      |
| Sales Tax Template 5, Sales Taxes 14, Purchase Tax Template 5, Purchase Taxes 16, Item Tax Template 4, Detail 3 |         47 | đủ; `dont_recompute_tax` không có ô (ẩn theo thiết kế)                         |
| **Cộng**                                                                                                        |    **240** | khớp 240 của `khai-bao.md`                                                     |

Luật: hoá đơn có 58 luật (gạch đầu dòng mục 2.1 đến 2.8 của `hoa-don.md`); khai báo có khoảng 100 gạch đầu dòng luật. **Chưa đếm được "có cài đặt và có test" từng luật một cho khai báo**; chỉ làm được các việc sau. Hoá đơn: các luật 2.1 đến 2.7 đều thấy cài đặt, 12 test xanh phủ phần chính, chín luật thử thật đúng (mục 3). Khai báo: lấy mẫu 8 luật chạy thật đều đúng (trùng năm tài chính, tổng tỷ lệ mẫu điều khoản phải 100%, dòng thuế đầu không tính trên dòng trước, Actual không gồm trong giá, cha tài khoản phải là nhóm...), cộng hai file test khai báo xanh.

## 2. Danh sách thiếu

| Doctype                          | fieldname                                                                                                                        | Nhãn                                                           | Thiếu ở                                      | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                          | Mức                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Sales Invoice                    | `is_cash_or_non_trade_discount`, `additional_discount_account`                                                                   | Chiết khấu thanh toán / ngoài thương mại, tài khoản chiết khấu | Luật ghi sổ (ô có ở bảng, server, giao diện) | Chạy thật: hoá đơn bán 1.000.000, thuế 10%, `discountAmount` 110.000, `isCashOrNonTradeDiscount` true, có `additionalDiscountAccount`; lưu được (tổng 990.000) nhưng duyệt trả 400 "Debit and Credit are not equal. The difference is -110000". ERPNext ghi thêm Nợ tài khoản chiết khấu (`sales_invoice/services/gl_composer.py:101-110`). Trong `server/accounting/posting*.ts` không có chỗ nào đọc `additionalDiscountAccount`. | **chặn nghiệp vụ** (chỉ với hoá đơn bật cờ này) | **Đã sửa (ghi Nợ tài khoản chiết khấu, bắt buộc có tài khoản, test số ERPNext, A2, commit f9a2a8e).**
| Sales/Purchase Invoice Item      | `discount_account`                                                                                                               | Tài khoản chiết khấu dòng                                      | Luật ghi sổ                                  | Cột và ô có (`kinds.ts:1085`), không có chỗ ghi sổ nào đọc; ERPNext chỉ ghi khi bật `enable_discount_accounting` (`gl_composer.py:89-98`). Lệch có ghi (mục 4, số 4), nhưng ô hiện trên giao diện mà không có tác dụng.                                                                                                                                                                                                             | thiếu tiện ích                                  | **Đã sửa (enable_discount_accounting chỉ hoá đơn bán như ERPNext, A2, commit f9a2a8e).**
| Sales/Purchase Invoice           | `only_include_allocated_payments`                                                                                                | Chỉ lấy khoản đã gắn với đơn                                   | Luật                                         | Chỉ khai báo ở `invoice-fields.ts:148,348`, không nơi nào dùng; không test. ERPNext dùng với đơn bán/đơn mua, mà erp2 chưa có đơn.                                                                                                                                                                                                                                                                                                  | thiếu tiện ích                                  | **Đã sửa (bỏ phiếu thanh toán, giữ dòng phiếu kế toán, có test, A2, commit f9a2a8e).**
| Company                          | `create_chart_of_accounts_based_on`                                                                                              | Tạo sơ đồ tài khoản dựa trên                                   | Giao diện                                    | Cột có, bộ nạp sơ đồ ghi (`chart-load.ts:229`), không ô nào hiện (`grep` trong `client/pages/settings/accounting/` rỗng); thẻ sơ đồ chỉ hiện `chartOfAccounts`.                                                                                                                                                                                                                                                                     | chỉ hiển thị                                    | **Đã sửa (ô hiện ở tab Sơ đồ tài khoản, luôn Standard Template, A2, commit f9a2a8e).**
| Account                          | `root_type`, `report_type`                                                                                                       | Loại gốc, loại báo cáo                                         | Giao diện (không có ô nhập)                  | `client/pages/catalogs/config.ts` ghi chú: theo cha, chỉ bộ nạp sơ đồ đặt cho tài khoản gốc; nên không tự tạo được tài khoản gốc bằng tay. Cột hiện trong bảng.                                                                                                                                                                                                                                                                     | chỉ hiển thị (lệch có ghi)                      | **Đã sửa (tạo được tài khoản gốc, A2, commit f9a2a8e).**
| Sales/Purchase Taxes and Charges | `base_tax_amount`, `base_tax_amount_after_discount_amount`, `account_currency`, `dont_recompute_tax`, `set_by_item_tax_template` | các cột tiền hạch toán, cờ hệ thống                            | Giao diện                                    | Có cột và server; không có ô vì bảng ghi "ẩn" hoặc "hiện GĐ3".                                                                                                                                                                                                                                                                                                                                                                      | chỉ hiển thị                                    | **Đã sửa (giữ cột cho GĐ3, không làm giao diện, A2, commit f9a2a8e).**
| Payment Schedule                 | `base_payment_amount`, `base_outstanding`                                                                                        | Tiền hạch toán của lịch                                        | Giao diện                                    | như trên, "hiện GĐ3".                                                                                                                                                                                                                                                                                                                                                                                                               | chỉ hiển thị                                    | **Đã sửa (giữ cột cho GĐ3, không làm giao diện, A2, commit f9a2a8e).**
| Item Default                     | `vf_*` (7 trường)                                                                                                                | Giá trị thừa hưởng                                             | Bảng (không lưu, đúng thiết kế)              | Hiện qua `server/accounting/inherited.ts` và `client/pages/catalogs/inherited.ts`; có test `accounting-inherited.test.ts`.                                                                                                                                                                                                                                                                                                          | không phải thiếu                                |

Hoá đơn: `company`, `status` (thành `paymentStatus`) và năm trường bảng con (`items`, `taxes`, `advances`, `payment_schedule`, `item_wise_tax_details`) không là cột của đầu hoá đơn; đã tính là đủ theo lệch có ghi.

## 3. Luật chưa làm, làm khác ERPNext, hoặc chưa có test

Khớp ERPNext, đã thử thật (tất cả số khớp tính tay theo mã ERPNext):

- Chiết khấu thêm 5% trên tổng thanh toán, thuế 10%, hai mặt hàng: net 40.346.500, thuế sau chiết khấu 4.034.650, tổng 44.381.150, phân bổ chiết khấu vào doanh thu; `tax_amount` giữ số trước chiết khấu và `net_amount` của dòng thuế bằng 0 đúng như `taxes_and_totals.py:346-365`.
- Thuế gồm trong giá: 1.100.000 thành net 1.000.000 + thuế 100.000; bút toán Nợ 131 1.100.000 / Có 33311 100.000 / Có 511 1.000.000.
- Thuế `actual`, `onItemQuantity` và `onPreviousRowTotal` cùng lúc: 100 + 40 + 410, tổng đúng. Mẫu thuế theo mặt hàng (5% và 10% trên một hoá đơn) đúng, chi tiết thuế từng dòng đúng. Mức cộng thêm (margin) 10% rồi chiết khấu 5% trên giá 1000 ra 1100, 55, 1045 đúng. `disableRoundedTotal` cho `roundedTotal` 0 đúng.
- Lịch thanh toán theo mẫu "50% ngay, 50% sau 30 ngày": hai dòng 22.190.575 + 22.190.575, hạn 2026-11-28 và 2026-12-28.
- Trả hàng có hoá đơn gốc: tự giữ số còn nợ âm (-16.489.000), bút toán đảo đúng chiều, trạng thái "Trả hàng", hoá đơn gốc chưa đổi. Các lỗi: vượt số lượng đã bán (kể cả cộng dồn các lần trả), khác khách, số lượng dương, mặt hàng không có trong hoá đơn gốc, đơn giá cao hơn gốc: đều bị từ chối đúng.
- Điều chỉnh tăng (`is_debit_note`) số lượng 0, đơn giá 500.000: lưu và duyệt được, bút toán Nợ 131 / Có 511.
- Số lượng 0, thiếu khách, không có dòng hàng, ngày ngoài năm tài chính, chiết khấu vượt tổng, tài khoản phải thu sai loại, trùng hạn trong lịch: từ chối đúng.
- Hạn mức công nợ: khách hạn mức 2.000.000, hoá đơn 5.000.000: lưu được, duyệt bị chặn `ACCOUNTING_CREDIT_LIMIT_EXCEEDED` (5000000/2000000) đúng như ERPNext (chặn khi duyệt).
- Hoá đơn mua: bút toán Có 331 / Nợ chi phí / Nợ thuế đầu vào 1331 đúng; trả ngay có thêm Nợ 331 / Có 111 và trạng thái "Đã trả"; giữ thanh toán và bỏ giữ chạy được (route `/accounting/invoices/purchaseInvoice/{id}/hold`, test phủ thêm các lỗi).
- Huỷ hoá đơn đã duyệt: sổ cái ghi dòng đảo, `postingStatus` thành `reversed`, trạng thái `cancelled`, còn nợ 0.

Làm khác hoặc chưa làm:

1. **Chiết khấu thanh toán, ngoài thương mại**: chưa ghi sổ (mục 2, chặn duyệt).
2. **Hạn thanh toán vượt số ngày của mẫu điều khoản** (`accounts/party.py:802-821`, báo lỗi hoặc nhắc nếu có vai kiểm soát tín dụng): erp2 không báo; hạn luôn được dựng lại từ mẫu (`invoice-rules.ts:961`). Thử `dueDate` trước ngày hạch toán nhưng có mẫu: nhận 201 và hạn bị đè bằng hạn của mẫu, không báo lỗi. Kết quả cuối giống nhau, chỉ khác là không có thông báo cho người dùng.
3. **(Đã có test ở `tests/server/accounting-invoices-a2.test.ts`, A2, commit f9a2a8e.) Luật chưa có test riêng ở server hoặc gói tính**: `disableRoundedTotal`, `isCashOrNonTradeDiscount`, `ignoreDefaultPaymentTermsTemplate`, `onlyIncludeAllocatedPayments`, mức cộng thêm (margin) (không file test nào nhắc `marginType` hay `rateWithMargin`). Phần tính toán đã chạy thật đúng (ở trên) nhưng chưa được test giữ lại.
4. Cảnh báo khi lưu (hạn mức) chỉ hiện khi bật `previewMode`; ERPNext cũng theo cài đặt xem trước, nên không lệch.
5. Đã đọc nhưng không thử thật: chặn khách tạm giữ hoặc bị đóng băng (có test `ACCOUNTING_SI_PARTY_BLOCKED`), giới hạn `maxDiscount` của mặt hàng (có test, nhưng dữ liệu hiện chưa mặt hàng nào đặt `maxDiscount`), tự cấn trả trước (`allocateAdvancesAutomatically`, có test ở `accounting-payment-entry.test.ts:665`; test này chưa chạy lại), kiểm tính duy nhất số hoá đơn nhà cung cấp (cài đặt đang tắt; trùng `billNo` được nhận, đúng khi tắt).

## 4. Lệch có ghi (ở `.agents/rules/accounting.md`, mục B6b và cùng chỗ)

- Dòng cuối của lịch thanh toán nhận phần lệch làm tròn khi mọi dòng theo tỷ lệ (ERPNext để lệch rồi từ chối).
- Cách làm tròn là thiết lập `roundingMethod` (bankers mặc định hoặc commercial), chưa có ô trên màn.
- `status` của ERPNext thành `paymentStatus`; `is_opening` là ô tick; không có cột `company` (một công ty, một tiền tệ).
- ~~Không có hạch toán chiết khấu (`enable_discount_accounting`)~~ Đã làm cho hoá đơn bán (A2, commit f9a2a8e); ERPNext không có cho hoá đơn mua.
- Hoá đơn trả hàng kiểm hoá đơn gốc ngay lúc lưu, tính cả các lần trả trước (ERPNext chia kiểm ra hai nơi).
- Thuế theo mặt hàng tra theo tài khoản thuế; hai dòng thuế cùng tài khoản thì dòng sau đè.
- Dòng con không nhận trường lạ; thời gian ghi sổ là chuỗi `HH:MM:SS`; hệ số quy đổi đơn vị mặc định 1.
- Hạn mức công nợ không cộng đơn bán và phiếu giao (chưa có); không có cờ bỏ qua kiểm hạn mức theo khách.
- Hoá đơn đầu kỳ báo lỗi từng dòng riêng; vai tên `root` là vai quản trị.
- Sơ đồ tài khoản: đòi đủ năm gốc và loại bắt buộc cho mọi sơ đồ, không chỉ khi nhập từ tệp.
- Trả trước không vào tài khoản riêng, chỉ lưu cờ; không có lãi lỗ tỷ giá (một tiền tệ).

Ghi chú: một số đoạn của `.agents/rules/accounting.md` (B3a, B3b) còn viết "chưa có trình sửa dòng, form chỉ có ô đầu" trong khi mã hiện có trình sửa dòng (`client/pages/catalogs/parts.ts` khai báo `Lines` cho mẫu điều khoản, mẫu thuế, hình thức thanh toán, mặt hàng, nhóm hàng). Tài liệu lỗi thời, không phải thiếu sót của mã.
