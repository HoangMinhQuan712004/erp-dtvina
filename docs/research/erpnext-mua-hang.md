# Phân hệ Mua hàng của ERPNext: báo cáo tìm hiểu

Ngày 2026-12-04.

Viết cho chủ dự án erp2 để hiểu ERPNext làm Mua hàng thế nào trước khi thiết kế Mua hàng và Kho cho erp2. Đây là tài liệu
tham khảo, không phải bản thiết kế.

**Nguồn.** Mã nguồn ERPNext ở `/root/jobs/erpnext/erpnext` (gốc commit `d9cb9169`, ngày 2026-11-05): `buying/`,
`stock/doctype/material_request/`, `stock/doctype/purchase_receipt/`, `accounts/doctype/purchase_invoice/`,
`controllers/{buying_controller,status_updater,accounts_controller}.py`, `manufacturing/doctype/blanket_order/`,
`subcontracting/`, cùng các bộ test `test_*.py`. Số dòng ghi `tệp:dòng` là của bản mã trên máy này, có thể xê dịch ít
dòng ở bản khác. Đối chiếu thêm bằng dữ liệu thật trên máy ERPNext demo (localhost:8090), chỉ đọc qua REST. Chỗ chưa kiểm
được ghi ở [mục 8](#8-chỗ-chưa-chắc).

**Phần đã viết ở hai báo cáo kia thì chỉ tóm và trỏ link:** phiếu nhập mua, kho, giá vốn, trả hàng, hoá đơn có cập nhật kho
ở [erpnext-kho.md](erpnext-kho.md) (mục 6, 7.1, 7.6, 7.7, 7.8); hoá đơn mua, tạm ứng, lịch thanh toán, thuế, ngân sách ở
[erpnext-ke-toan.md](erpnext-ke-toan.md) (mục 6, 8, 10, 12, 15.1).

**Lưu ý về demo.** Máy demo chứa dữ liệu của **Công ty Cổ phần Cà phê Mộc Lam** (nhà máy rang xay, mua cà phê nhân của
hợp tác xã và nông hộ, mua bao bì). Mọi ví dụ lấy từ đó. Số liệu ngày 2026-12-04 ở [mục 6](#6-demo-đang-dùng-gì).

---

## 0. Tóm tắt

Mua hàng của ERPNext là **một chuỗi phiếu, mỗi phiếu sinh phiếu sau bằng nút "Tạo →" và nhớ số đã đi qua**:

1. **Yêu cầu vật tư** (Material Request) nói "cần mua gì". **Yêu cầu báo giá** (RFQ) hỏi nhiều nhà cung cấp. **Báo giá nhà
   cung cấp** (Supplier Quotation) ghi giá họ trả lời. **Đơn mua** (Purchase Order) là cam kết. **Phiếu nhập mua** (Purchase
   Receipt) là hàng về. **Hoá đơn mua** (Purchase Invoice) là công nợ. Mọi bước giữa đều **bỏ qua được**: đơn mua không cần
   yêu cầu vật tư, hoá đơn không cần đơn mua (demo: 83 trên 94 hoá đơn không có đơn mua).
2. **Phiếu sau cộng ngược số vào phiếu trước.** Phiếu nhập cộng "đã nhận" vào dòng đơn mua, hoá đơn cộng "đã lập hoá đơn
   (tiền)". Đơn mua cộng "đã đặt" vào dòng yêu cầu vật tư và báo giá. Phần trăm và trạng thái của phiếu trước suy từ các số
   đó ([mục 3.4](#34-đơn-mua-purchase-order)).
3. **Chỉ phiếu nhập, hoá đơn (có cập nhật kho) đổi tồn và sổ cái.** Yêu cầu vật tư chỉ đổi cột "đã yêu cầu" của bảng tồn;
   đơn mua chỉ đổi cột "đã đặt mua" (cũng bảng tồn). Yêu cầu báo giá, báo giá, đơn mua, đơn mua khung **không ghi sổ cái, không
   ghi công nợ**. Tiền trả trước cho nhà cung cấp theo đơn mua là phiếu chi trỏ vào đơn mua, nằm ở sổ công nợ (không phải đơn
   mua ghi).
4. **Giá và số lượng bị khoá dọc chuỗi bằng cài đặt.** "Giữ nguyên giá" (demo bật, hành động Chặn) buộc giá phiếu nhập và hoá
   đơn bằng giá đơn mua. "Bắt buộc có đơn mua / phiếu nhập" (demo tắt) buộc đi đủ chuỗi, nhà cung cấp có cờ miễn. Đặt vượt
   yêu cầu vật tư và nhận vượt đơn mua chỉ được trong biên % cho phép.
5. **Chặn nhà cung cấp có ba tầng**: ngừng dùng / đóng băng; tạm giữ theo loại (hoá đơn, thanh toán, tất cả) và đến một ngày;
   điểm đánh giá (Supplier Scorecard) tự bật cờ cảnh báo hay cấm đơn mua / yêu cầu báo giá.
6. **Duyệt ghi sổ là "Submit".** Duyệt theo ngưỡng giá trị chỉ có khi khai Luật phân quyền duyệt (Authorization Rule). Ngân sách
   chặn được ở yêu cầu vật tư và đơn mua nếu ngân sách bật cờ (demo: 6 ngân sách đều tắt hai cờ này).
7. **Sau duyệt vẫn sửa được dòng đơn mua** bằng "Cập nhật mặt hàng" (Update Items), có chặn: không giảm dưới số đã nhận, không
   xoá dòng đã nhận hay đã lập hoá đơn, không đổi đơn vị sau khi nhận.
8. **Hai việc phụ**: đơn mua khung (Blanket Order, hợp đồng khung có hạn và hạn mức, `ordered_qty` chạy theo đơn mua) và gia
   công ngoài (đơn mua đánh dấu gia công sinh đơn gia công; mục này chỉ ở mức tổng quan).
9. **erp2 đã có phần kế toán của mua hàng** (nhà cung cấp, nhóm, hoá đơn mua, trả trước, ngân sách có sẵn cờ) và **chưa có
   phiếu nào của chuỗi** (không có yêu cầu vật tư, báo giá, đơn mua, phiếu nhập). Cài đặt mua hàng mới có 3 ô trong 27
   ([mục 7](#7-đối-chiếu-với-erp2-và-các-điểm-cần-chủ-dự-án-chốt)).

---

## 1. Bức tranh chung

```text
Yêu cầu vật tư ──Tạo→──▶ Yêu cầu báo giá ──Tạo→──▶ Báo giá NCC ──Tạo→──▶ Đơn mua ──Tạo→──▶ Phiếu nhập mua ──Tạo→──▶ Hoá đơn mua
 (MR, loại Mua)  │        (RFQ)                     (SQ)                  (PO)  │            (PR)                    (PI)
                 │                                                       ▲      │──Tạo→──▶ Hoá đơn mua (thẳng, bỏ phiếu nhập)
                 ├──Tạo→──▶ Báo giá NCC (thẳng)                          │      ├──Tạo→──▶ Phiếu chi (trả trước)
                 └──Tạo→──▶ Đơn mua (thẳng)  ─────────────────────────────┘      └──Tạo→──▶ Đơn gia công (SCO)
Đơn mua khung (Blanket Order) ──Tạo→──▶ Đơn mua
```

**"Tạo →" và "Lấy từ".** Mỗi phiếu có trình ánh xạ (mapper) copy dòng và đầu phiếu sang phiếu mới, chỉ lấy phần **chưa đi
hết**:

| Từ                   | Sang                                     | Hàm                                                                                    | Điều kiện của dòng được lấy                                                                                  |
| -------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Yêu cầu vật tư       | Đơn mua                                  | `material_request/mapper.py:87 make_purchase_order`                                    | đã duyệt, loại Mua hoặc Gia công, không "Dừng" (`:39`); lấy `stock_qty` − đã đặt (`:44 update_item`, `:121`) |
| Yêu cầu vật tư       | Đơn mua, tách theo nhà cung cấp mặc định | `:250 make_purchase_orders_by_supplier`                                                | nhóm dòng theo `default_supplier` của mặt hàng ([mục 3.4](#34-đơn-mua-purchase-order))                       |
| Yêu cầu vật tư       | Yêu cầu báo giá                          | `:171 make_request_for_quotation`                                                      | bỏ dòng đã đặt hết                                                                                           |
| Yêu cầu vật tư       | Báo giá nhà cung cấp                     | `:339 make_supplier_quotation`                                                         |                                                                                                              |
| Yêu cầu báo giá      | Báo giá nhà cung cấp                     | `request_for_quotation/mapper.py:17` (chọn nhà cung cấp), `:60` (từ cổng nhà cung cấp) | RFQ đã duyệt (`:34`)                                                                                         |
| Báo giá nhà cung cấp | Đơn mua                                  | `supplier_quotation/mapper.py:17`                                                      | không "Hết hạn" (`:20`); lấy `stock_qty` − đã đặt (`:36`)                                                    |
| Đơn mua              | Phiếu nhập mua                           | `purchase_order/mapper.py:31 make_purchase_receipt`                                    | đã duyệt, dòng chưa đóng, `nhận < qty tối đa nhận` (`:84-93`), không giao thẳng (drop-ship)                  |
| Đơn mua              | Hoá đơn mua                              | `:106`, thân ở `:126 get_mapped_purchase_invoice`                                      | đã duyệt, dòng chưa đóng, `qty > đã lập hoá đơn` (`:176-181`)                                                |
| Đơn mua              | Đơn gia công                             | `:234 make_subcontracting_order`                                                       | đơn mua đánh dấu gia công                                                                                    |
| Đơn mua              | Phiếu chi                                | `payment_entry.py:2820 get_payment_entry`                                              | đơn mua chưa lập hoá đơn đủ (`:2870`)                                                                        |
| Đơn mua khung        | Đơn mua                                  | `blanket_order.py:360 make_order`                                                      | dòng chưa đóng, còn lại `qty − ordered_qty`                                                                  |

**Phiếu nào làm gì**

| Phiếu                     | Đổi tồn (sổ kho)             | Đổi cột bảng tồn              | Ghi sổ cái                                             | Ghi sổ công nợ                         |
| ------------------------- | ---------------------------- | ----------------------------- | ------------------------------------------------------ | -------------------------------------- |
| Yêu cầu vật tư            | không                        | "đã yêu cầu" (`indented_qty`) | không                                                  | không                                  |
| Yêu cầu báo giá           | không                        | không                         | không                                                  | không                                  |
| Báo giá nhà cung cấp      | không                        | không                         | không                                                  | không                                  |
| Đơn mua                   | không                        | "đã đặt mua" (`ordered_qty`)  | không                                                  | không (đơn mua chỉ giữ `advance_paid`) |
| Phiếu nhập mua            | có                           | "tồn", "đã đặt mua" giảm      | có (Nợ kho / Có SRBNB)                                 | không                                  |
| Hoá đơn mua               | có nếu đánh dấu cập nhật kho | như phiếu nhập                | có (Có phải trả, Nợ chi phí hoặc kho hoặc SRBNB, thuế) | có                                     |
| Phiếu chi trỏ vào đơn mua | không                        | không                         | có (Nợ phải trả / Có tiền)                             | có, khoản âm chưa gắn hoá đơn          |

Bằng chứng: `material_request.py:351-368` (on_submit chỉ cộng `indented_qty` và số kế hoạch), `stock_balance.py:154 get_indented_qty`,
`:183 get_ordered_qty`; `purchase_order.py:450-473` (on_submit không ghi sổ), `:410 update_ordered_qty`. Phiếu nhập, hoá đơn: xem
báo cáo Kho và Kế toán.

**Số đi ngược lại (status_updater).** Mỗi phiếu khai "cập nhật ai" trong `status_updater` (`controllers/status_updater.py:653
update_qty`, `:739 _calculate_target_parent_percentage`):

- Đơn mua → dòng yêu cầu vật tư `ordered_qty` và `per_ordered` (`purchase_order.py:156-170`); → dòng báo giá `ordered_qty` (`:171-179`);
  → dòng đơn bán `ordered_qty` nếu giao thẳng.
- Phiếu nhập mua → dòng đơn mua `received_qty` và `per_received` (`purchase_receipt.py:156-174`); → dòng yêu cầu vật tư
  `received_qty` (`:175-191`). Phiếu nhập trả hàng → `returned_qty` (`:232-248`).
- Hoá đơn mua → dòng đơn mua `billed_amt` và `per_billed` (`purchase_invoice.py:231-247`). Hoá đơn có cập nhật kho còn cộng
  `received_qty` vào đơn mua và yêu cầu vật tư như phiếu nhập (`:633-697`).

---

## 2. Danh mục và khai báo

### 2.1 Nhà cung cấp (Supplier)

Tên đặt theo cài đặt "Nhà cung cấp đặt tên theo" (tên, dãy số hoặc tự động; `supplier.py:116 autoname`, mặc định demo là tên;
dãy `SUP-.YYYY.-`). Các ô quan trọng (`buying/doctype/supplier/supplier.json`):

| Ô                                                                                                                    | Ý nghĩa                                                    | Chỗ dùng trong mã                                                  |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------ |
| Tên, loại (Công ty, Cá nhân, Hợp danh; bắt buộc, mặc định Công ty)                                                   |                                                            | `supplier.json`                                                    |
| Nhóm nhà cung cấp                                                                                                    | phải là nhóm lá                                            | `supplier.py:170 validate_supplier_group`                          |
| Mã số thuế, nhóm thuế, nhóm khấu trừ thuế tại nguồn                                                                  | điền vào hoá đơn, chọn mẫu thuế                            | kế toán mục 12                                                     |
| Ngừng dùng (`disabled`), đóng băng (`is_frozen`)                                                                     | chặn mọi phiếu; đóng băng cho vai trò ngoại lệ của công ty | `party.py:918 validate_party_frozen_disabled`                      |
| Tạm giữ (`on_hold`), loại giữ (`hold_type`: Tất cả, Hoá đơn, Thanh toán), ngày hết giữ                               | chặn đơn mua, báo giá, phiếu nhập, phiếu chi, hoá đơn      | `supplier.py:104 is_blocked_for`; `accounts_controller.py:164-196` |
| Tiền tệ mặc định, bảng giá mặc định, điều khoản thanh toán, tài khoản phải trả riêng                                 | điền sẵn khi lập phiếu                                     | `supplier.py:154 validate`, `:205 get_supplier_group_details`      |
| `allow_purchase_invoice_creation_without_purchase_order` / `_receipt`                                                | miễn "bắt buộc có đơn mua / phiếu nhập"                    | `purchase_invoice.py:554`, `:575`                                  |
| Cảnh báo / chặn đơn mua và yêu cầu báo giá (`warn_pos`, `prevent_pos`, `warn_rfqs`, `prevent_rfqs`)                  | **chỉ đọc**, do điểm đánh giá bật                          | `supplier_scorecard.py:20,168`                                     |
| Nhà cung cấp nội bộ, công ty đại diện                                                                                | mua giữa hai công ty trong nhóm; mỗi công ty chỉ một       | `supplier.py:219 validate_internal_supplier`                       |
| Là đơn vị vận chuyển, giới hạn theo công ty (`restrict_to_companies`), người dùng cổng, mã khách hàng ở nhà cung cấp |                                                            | `stock/doctype/company_restriction/company_restriction.py`         |
| Liên hệ và địa chỉ chính                                                                                             | phải thật sự nối với nhà cung cấp                          | `supplier.py:180`                                                  |

**Giữ nhà cung cấp theo loại phiếu** (`accounts_controller.py:164-196 ensure_supplier_is_not_blocked`): đơn mua và hoá đơn
mua chỉ bị chặn khi loại giữ là **Hoá đơn hoặc Tất cả**; yêu cầu báo giá, phiếu nhập, báo giá bị chặn khi loại giữ là **Tất
cả**; phiếu chi và bút toán tiền bị chặn khi **Thanh toán hoặc Tất cả**. Phiếu trả hàng không bị chặn (`:165`). Còn hạn khi
`ngày nay < ngày hết giữ` hoặc không đặt ngày (`supplier.py:104-110`). Test: `test_purchase_order.py:1108-1170` (giữ tất cả,
giữ hoá đơn, giữ thanh toán, ngày hết giữ hôm nay và quá khứ), `test_supplier.py:177 test_hold_all_blocks_receipts_and_quotations`.

**Đánh giá nhà cung cấp (Supplier Scorecard).** Mỗi nhà cung cấp có thể có một bảng điểm: tiêu chí (biến lấy từ dữ liệu như số
phiếu nhập đúng hạn, tỷ lệ hàng lỗi; 536 dòng mã ở `supplier_scorecard_variable.py`) có trọng số tổng 100%, chia kỳ, tính điểm
mỗi kỳ (`supplier_scorecard_period.py`), ra "xếp hạng" theo khoảng điểm. Xếp hạng mặc định (`supplier_scorecard.py:385-436`):
dưới 30 là **Rất kém** (cấm đơn mua và yêu cầu báo giá), 30 đến 50 **Kém** (cảnh báo), 50 đến 80 **Trung bình**, từ 80 **Xuất
sắc**. Xếp hạng tự bật bốn cờ trên nhà cung cấp (`:168 apply_standing`); đơn mua kiểm cờ ở `purchase_order.py:294-316`, yêu
cầu báo giá ở `request_for_quotation.py:133-155`. Việc làm mới điểm chạy nền (`supplier_scorecard.py:202 refresh_scorecards`).

### 2.2 Nhóm nhà cung cấp, bảng giá, giá mặt hàng

- **Nhóm nhà cung cấp** (Supplier Group): cây, có điều khoản thanh toán mặc định và tài khoản phải trả riêng; chỉ nhóm lá dùng được
  trong giao dịch (`supplier_group.json`). Nhà cung cấp mới lấy điều khoản và tài khoản từ nhóm (`supplier.py:205`).
- **Bảng giá** (Price List, `stock/doctype/price_list/price_list.json`): tên, tiền tệ, cờ **mua** và **bán** (phải chọn ít nhất
  một), "giá không phụ thuộc đơn vị" (`price_not_uom_dependent`), nước áp dụng, bật tắt.
- **Giá mặt hàng** (Item Price, `stock/doctype/item_price/item_price.json`): mặt hàng, đơn vị, **bảng giá**, **nhà cung cấp**
  (hoặc khách), cờ mua / bán, tiền tệ, đơn giá, **hiệu lực từ, đến**, **lô**, **quy cách đóng gói** (`packing_unit`), thời gian giao
  (`lead_time_days`), ghi chú.
- **Cách chọn giá** (`get_item_details.py:1490 get_price_list_rate_for`, `:1399 get_item_price`): lọc theo mặt hàng, bảng
  giá, đơn vị (rỗng hoặc đúng), lô, hiệu lực theo ngày phiếu; **dòng của đúng nhà cung cấp thắng dòng chung**
  (`:1440-1450`), rồi lô, rồi "từ ngày" mới nhất, đơn vị, tên. Không có giá theo nhà cung cấp thì lấy giá chung; không có theo
  đơn vị phiếu thì thử đơn vị gốc rồi nhân hệ số quy đổi (`:1517-1532`). Quy cách đóng gói buộc số lượng chia hết (`:1535`).
- **Hết giá bảng thì lấy giá mua gần nhất** ([mục 4.4](#44-giá-mua-gần-nhất)).
- Tuỳ chọn trong Cài đặt kho: tự thêm dòng giá khi phiếu có bảng giá mà chưa có giá (`auto_insert_price_list_rate_if_missing`) và cập
  nhật giá có sẵn (`update_existing_price_list_rate`) (`get_item_details.py:1255-1259`, `:1299 insert_item_price`).

### 2.3 Mặc định mặt hàng cho phần mua

Trên mặt hàng (`item.json`): **cho phép mua** (`is_purchase_item`, mặc định bật; phiếu mua bắt mặt hàng bật, `buying_controller.py:1633
validate_items`), **đơn vị mua mặc định** (`purchase_uom`), **số lượng đặt tối thiểu** (`min_order_qty`, tính theo đơn vị gốc;
đơn mua chặn nếu tổng dòng nhỏ hơn, `purchase_order.py:318`), **thời gian giao** (`lead_time_days`), tồn an toàn, **giá mua lần
cuối** (`last_purchase_rate`, máy tự ghi), **bảng nhà cung cấp** (`supplier_items`: nhà cung cấp, mã hàng của họ), **mặt hàng gia
công** (`is_sub_contracted_item`), **giao thẳng** (`delivered_by_supplier`), **biên nhận vượt** (`over_delivery_receipt_allowance`)
và **biên lập hoá đơn vượt** (`over_billing_allowance`), **cần kiểm tra chất lượng trước mua** (`inspection_required_before_purchase`),
hết hạn dùng (`end_of_life`).

Bảng "Mặc định theo công ty" (`item_default.json`, mỗi công ty một dòng; nhóm hàng có bảng tương tự): **nhà cung cấp mặc định**
(`default_supplier`: điền vào phiếu mua đầu tiên chưa có nhà cung cấp, `buying_controller.py:441
set_supplier_from_item_default`, tra mặt hàng rồi nhóm hàng), **trung tâm chi phí mua** (`buying_cost_center`: lên dòng hoá đơn,
`purchase_order/mapper.py:164-168`), **tài khoản chi phí** (`expense_account`), kho mặc định, bảng giá, tài khoản kho, tài
khoản tạm cho dịch vụ, tài khoản phí mua hàng, tài khoản giá mua chênh (PPV) cho giá định mức.

### 2.4 Cài đặt mua hàng (Buying Settings)

Một bản ghi duy nhất (`buying_settings.json`). Cột "Demo" là giá trị đang đặt ngày 2026-12-04.

| Ô (tên ERPNext)                                                                                                               | Mặc định      | Demo            | Tác dụng và chỗ dùng                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nhà cung cấp đặt tên theo (`supp_master_name`)                                                                                | Tên           | Tên             | Tên, dãy số hay tự động; đổi thì đổi cách đặt tên ngay (`buying_settings.py:52-75`, `supplier.py:116`); báo cáo đọc lại để hiện tên (`general_ledger.py:810`).                                                                                                                                                                                                              |
| Nhóm nhà cung cấp mặc định (`supplier_group`)                                                                                 | trống         | trống           | Ghi thành giá trị mặc định toàn cục (`buying_settings.py:53`); phiếu NCC mới lấy.                                                                                                                                                                                                                                                                                           |
| Bảng giá mua mặc định (`buying_price_list`)                                                                                   | trống         | Standard Buying | Bảng giá cho yêu cầu vật tư (`material_request.py:217`), báo giá từ RFQ (`rfq/mapper.py:25-28`).                                                                                                                                                                                                                                                                            |
| Bắt buộc có đơn mua khi lập hoá đơn và phiếu nhập (`po_required`)                                                             | Không         | Không           | Phiếu nhập: chặn dòng không có đơn mua, trừ trả hàng và nội bộ (`purchase_receipt.py:339`). Hoá đơn: chặn dòng không có đơn mua, trừ nội bộ và nhà cung cấp có cờ miễn (`purchase_invoice.py:554`).                                                                                                                                                                         |
| Bắt buộc có phiếu nhập khi lập hoá đơn (`pr_required`)                                                                        | Không         | Không           | Hoá đơn **không** cập nhật kho: dòng hàng kho hay tài sản phải có phiếu nhập, trừ nhà cung cấp có cờ miễn (`purchase_invoice.py:575`). Phiếu nhập không có kiểm này.                                                                                                                                                                                                        |
| Giữ nguyên giá suốt chuỗi mua (`maintain_same_rate`)                                                                          | tắt           | **bật**         | Giá phiếu nhập bằng giá đơn mua; giá hoá đơn bằng giá đơn mua và phiếu nhập; giá đơn mua bằng giá báo giá. Không áp cho trả hàng và nhà cung cấp nội bộ (`purchase_order.py:254-290`, `purchase_receipt.py:~331`, `purchase_invoice.py:518`; hàm chung `transaction_base.py:149`). Lưu mà bật thì tự tắt "Đặt chi phí mua hàng theo giá hoá đơn" (`buying_settings.py:77`). |
| Hành động khi không giữ được giá (`maintain_same_rate_action`)                                                                | Chặn          | Chặn            | Chặn hoặc Cảnh báo.                                                                                                                                                                                                                                                                                                                                                         |
| Vai trò được vượt hành động Chặn (`role_to_override_stop_action`)                                                             | trống         | trống           | Người có vai trò này chỉ bị cảnh báo (`transaction_base.py:157-185`).                                                                                                                                                                                                                                                                                                       |
| Cho một mặt hàng nhập nhiều dòng (`allow_multiple_items`)                                                                     | tắt           | bật             | Bộ khoá trùng gồm (mặt hàng, phiếu nhập, đơn mua, yêu cầu vật tư, báo giá); khoá trùng thì lỗi "Mặt hàng trùng" (`buying/utils.py:63-78`).                                                                                                                                                                                                                                  |
| Biên đặt vượt yêu cầu vật tư (`over_order_allowance`, %)                                                                      | 0             | 0               | Đơn mua đặt hơn số yêu cầu (`status_updater.py` qua `purchase_order.py:176-181`).                                                                                                                                                                                                                                                                                           |
| Biên chuyển nguyên liệu vượt (`over_transfer_allowance`, %)                                                                   |               | 0               | Chỉ gia công (`subcontracting_order.py:106`, `stock_entry/services/subcontracting.py:42`).                                                                                                                                                                                                                                                                                  |
| Lập hoá đơn cả số lượng hàng bị từ chối (`bill_for_rejected_quantity_in_purchase_invoice`)                                    | **bật**       | bật             | Hoá đơn tính số lượng nhận (kể cả từ chối) khi hoá đơn tự cập nhật kho (`buying_settings.py:123-136`, `billing_status.py:69`).                                                                                                                                                                                                                                              |
| Tính giá trị cho hàng từ chối (`set_valuation_rate_for_rejected_materials`)                                                   | tắt           | tắt             | Chỉ hiệu lực khi ô trên bật (`buying_settings.py:56-57`, `:82-120`).                                                                                                                                                                                                                                                                                                        |
| Tắt giá mua gần nhất (`disable_last_purchase_rate`)                                                                           | tắt           | tắt             | Không điền, không ghi `last_purchase_rate` (`buying/utils.py:17`, `purchase_order.py:229`, `get_item_details.py:716,1264`).                                                                                                                                                                                                                                                 |
| Đặt chi phí mua theo giá hoá đơn (`set_landed_cost_based_on_purchase_invoice_rate`)                                           | tắt           | tắt             | Xem kho mục 7.1. Bật thì `% đã lập hoá đơn` của phiếu nhập và đơn mua tính theo số lượng (`billing_status.py:286 is_billed_by_qty`, `purchase_invoice.py:633`).                                                                                                                                                                                                             |
| Dùng tỷ giá ngày giao dịch (`use_transaction_date_exchange_rate`)                                                             | tắt           | tắt             | Phiếu nhập và hoá đơn lấy tỷ giá ngày phiếu (`buying_controller.py:427-436`).                                                                                                                                                                                                                                                                                               |
| Biên theo đơn mua khung (`blanket_order_allowance`, %)                                                                        | 0             | 0               | Đơn mua đặt vượt hạn mức khung (`blanket_order.py:114-132`).                                                                                                                                                                                                                                                                                                                |
| Tự tạo đơn gia công, tự tạo phiếu nhập (`auto_create_subcontracting_order`, `auto_create_purchase_receipt`)                   | tắt           | tắt             | Gia công (`purchase_order/services/subcontracting.py:103`, `subcontracting_receipt.py:952`).                                                                                                                                                                                                                                                                                |
| Cách lùi nguyên liệu gia công (`backflush_raw_materials_of_subcontract_based_on`), kiểm số tiêu thụ (`validate_consumed_qty`) | BOM, tắt      | BOM, tắt        | Gia công (`subcontracting_receipt.py:840`).                                                                                                                                                                                                                                                                                                                                 |
| Cập nhật dự án (`project_update_frequency`)                                                                                   | Mỗi giao dịch | Mỗi giao dịch   | Cộng chi phí mua vào dự án (`purchase_invoice.py:764,882`, `landed_cost_voucher.py:476`).                                                                                                                                                                                                                                                                                   |
| Cho đơn mua, yêu cầu báo giá, báo giá có số lượng 0 (`allow_zero_qty_in_*`)                                                   | tắt           | tắt             | "Mặt hàng đơn giá" (unit price): dòng không có số lượng, chỉ có giá (`purchase_order.py:242`, `request_for_quotation.py:95`, `supplier_quotation.py:149`, `child_item_update.py:765-770`).                                                                                                                                                                                  |
| Hộp thư gửi cố định (`fixed_email`)                                                                                           | trống         | trống           | Mọi yêu cầu báo giá gửi từ hộp thư này (`request_for_quotation.py:331`).                                                                                                                                                                                                                                                                                                    |
| Cho giá âm (`allow_negative_rates_for_items`)                                                                                 | tắt           | tắt             | `status_updater.py:360`, `accounts_controller.py:253`.                                                                                                                                                                                                                                                                                                                      |

**Cài đặt của chỗ khác mà phiếu mua đọc:** Cài đặt kho (biên nhận vượt `over_delivery_receipt_allowance`, vai trò được nhận vượt
`role_allowed_to_over_deliver_receive`, `mr_qty_allowance`, tự thêm giá); Cài đặt kế toán (biên lập hoá đơn vượt
`over_billing_allowance`, vai trò `role_allowed_to_over_bill`, `use_legacy_budget_controller`).

---

## 3. Từng phiếu

Mọi phiếu theo vòng đời: **Lưu** (nháp: kiểm luật, tính tiền, chưa cộng số vào phiếu nào), **Duyệt** (Submit: cộng số vào phiếu
trước, bảng tồn, kiểm biên và ngân sách), **Huỷ** (Cancel: trả lại những số đó), **Sửa sau huỷ** (Amend: bản nháp mới có hậu tố
`-1`, `amended_from` trỏ bản cũ, trạng thái về Nháp, `status_updater.py:274-279`). Phiếu đã có phiếu sau đã duyệt thì Frappe chặn
huỷ ở bước kiểm liên kết (suy ra từ `purchase_order.py:476-481`, chỉ bỏ kiểm cho sổ cái; không có test riêng ở máy này).

### 3.1 Yêu cầu vật tư (Material Request)

**Dùng khi** bộ phận cần mua, chuyển kho, xuất dùng, sản xuất, gia công hoặc nhận hàng khách cấp. Mua hàng chỉ nói về loại **Mua**
(và **Gia công**).

**Ô chính** (`material_request.json`): dãy số `MAT-MR-.YYYY.-`; loại (bắt buộc: Mua, Chuyển kho, Xuất dùng, Sản xuất, Gia công, Khách
cấp); công ty; ngày yêu cầu (mặc định hôm nay); **ngày cần** (`schedule_date`, mỗi dòng cũng có); kho nhận chung; bảng giá mua;
`auto_created_via_reorder` (do tự đặt lại hàng sinh). Dòng: mặt hàng, số lượng, đơn vị, hệ số quy đổi, kho, giá tham khảo, dự án,
trung tâm chi phí, tài khoản chi phí, `ordered_qty`, `received_qty`.

**Người dùng làm:** chọn loại, thêm dòng (hoặc "Lấy mặt hàng từ" tồn thấp, kế hoạch sản xuất, đơn bán), đặt ngày cần, Lưu, Duyệt.
Sau đó bấm "Tạo →" Đơn mua, Yêu cầu báo giá hoặc Báo giá nhà cung cấp.

**Lưu** (`material_request.py:172 validate`): kiểm loại và mặt hàng gia công, ngày cần có và không trước ngày yêu cầu
(`buying_controller.py:1599 validate_schedule_date`), mặt hàng còn dùng được, đơn vị nguyên (`validate_uom_is_integer`), dòng hàng tồn kho
phải có kho (`buying/utils.py:117`), không trùng dòng nếu cài đặt không cho (`:63`), tự điền bảng giá mua mặc định (`:217`; đổi
bảng giá thì cập nhật lại giá dòng, `:230-260`). Chưa ghi gì.

**Duyệt** (`:351 on_submit`): cộng "đã yêu cầu" vào bảng tồn từng cặp (mặt hàng, kho) (`:563 update_requested_qty`; công thức
`stock_balance.py:154`: tổng `stock_qty − ordered_qty` của yêu cầu đã duyệt, không "Dừng"; loại Mua, Sản xuất, Khách cấp,
Chuyển kho, Gia công cộng; Xuất dùng trừ); nếu có ngân sách bật cờ cho yêu cầu vật tư thì kiểm ngân sách (`:359-361`). Không ghi sổ kho
hay sổ cái.

**Dừng và mở lại** (`:401 update_status`, hàm công khai `:655`): **Dừng** (Stopped) loại yêu cầu khỏi "đã yêu cầu", khỏi ngân sách
(`budget_controller.py:241`), và chặn tạo đơn mua từ nó (`mapper.py:39`). Nháp chỉ chuyển được sang Chờ; đã huỷ không đổi được
(`:409-432`). Mở lại về Chờ.

**Huỷ** (`:389 before_cancel`, `:434 on_cancel`): trả lại `indented_qty`. Có đơn mua đã duyệt trỏ vào thì Frappe chặn (kiểm liên
kết).

**Trạng thái** (`status_updater.py:135-170`): Nháp, Dừng, Đã huỷ, **Chờ** (chưa đặt gì), **Đặt một phần**, **Đã đặt** (`per_ordered`
= 100), **Nhận một phần**, **Đã nhận** (`per_received` = 100), cộng Đã chuyển, Đã xuất cho loại kho. `per_ordered` =
Σ min(`ordered_qty`, `stock_qty`) / Σ `stock_qty` (`:739-790`).

**Tự đặt hàng lại**: xem kho mục 7.8 (`reorder_item.py:14-70`; cài đặt `auto_indent`). Phiếu tự sinh có `auto_created_via_reorder` = 1.

**Ngân sách** ở [mục 4.7](#47-ngân-sách-chặn-ở-yêu-cầu-vật-tư-và-đơn-mua).

### 3.2 Yêu cầu báo giá (Request for Quotation, RFQ)

**Dùng khi** muốn hỏi giá nhiều nhà cung cấp cùng một danh sách hàng. Chỉ để hỏi giá, không cam kết.

**Ô chính** (`request_for_quotation.json`): dãy số, công ty, ngày, **bảng nhà cung cấp** (bắt buộc: nhà cung cấp, người liên hệ,
email, cờ "gửi thư", `email_sent`, `quote_status`), **bảng mặt hàng** (bắt buộc: mặt hàng, số lượng, ngày cần, đơn vị, kho,
liên kết yêu cầu vật tư), mẫu thư, tiêu đề thư, nội dung gửi nhà cung cấp, đính kèm hay không, điều khoản. Demo: 0 phiếu.

**Người dùng làm:** "Tạo →" từ Yêu cầu vật tư (hoặc nhập tay), thêm các nhà cung cấp, chọn mẫu thư, Lưu, Duyệt. Duyệt gửi thư cho
mọi nhà cung cấp có cờ gửi và email. Nhà cung cấp trả lời bằng **cổng nhà cung cấp** (`create_supplier_quotation`,
`rfq/mapper.py:60`) hoặc người mua bấm "Báo giá nhà cung cấp" trên từng dòng nhà cung cấp để nhập hộ (`mapper.py:17`).

**Lưu** (`:74 validate`): không trùng nhà cung cấp (`:128`); nhà cung cấp không bị giữ (loại Tất cả, `ensure_supplier_is_not_blocked`),
không ngừng dùng hay đóng băng (`party.py:918`), không bị cấm RFQ do điểm đánh giá, cảnh báo nếu `warn_rfqs` (`:133-155`); số lượng
khác 0 (trừ cài đặt cho phép); đơn vị nguyên; mỗi nhà cung cấp có email khi cần gửi.

**Duyệt** (`:169 on_submit`): đặt trạng thái Đã duyệt, mọi nhà cung cấp `quote_status = Chờ`, rồi gửi thư (`:200 send_to_supplier`):
tạo hoặc nối người dùng cổng cho liên hệ, chèn liên kết tới trang cổng, đính PDF. Không đổi số ở phiếu nào.

**Huỷ** (`:185`): đặt Đã huỷ. Báo giá đã nhận không tự huỷ.

**Trạng thái nhà cung cấp**: `quote_status` = **Đã nhận** nếu nhà cung cấp có báo giá đã duyệt **cho mọi dòng**, ngược lại Chờ
(`:396-422 update_rfq_supplier_status`, gọi khi báo giá duyệt hay huỷ).

**Chặn:** mỗi nhà cung cấp chỉ một báo giá còn sống trên một RFQ khi báo giá qua cổng (`rfq/mapper.py:102 validate_existing_supplier_quotation`).
Test: `test_request_for_quotation.py:85,106,114,125,132`.

### 3.3 Báo giá nhà cung cấp (Supplier Quotation) và so sánh

**Dùng khi** ghi lại giá nhà cung cấp trả lời. Có thể tạo từ RFQ, từ yêu cầu vật tư, hoặc nhập tay.

**Ô chính** (`supplier_quotation.json`): dãy số, nhà cung cấp (bắt buộc), công ty, ngày, **hạn hiệu lực** (`valid_till`), tiền
tệ và tỷ giá (bắt buộc), bảng giá mua, mặt hàng, thuế, giảm giá, tổng, điều khoản, số báo giá của nhà cung cấp
(`quotation_number`), cơ hội kinh doanh. Dòng có `request_for_quotation`, `request_for_quotation_item`, `prevdoc_docname`.

**Lưu** (`:118 validate`): kiểm đầu phiếu với yêu cầu vật tư gốc (cùng công ty, cùng mặt hàng và đơn vị, `:161`); hạn hiệu lực không
trước ngày báo giá (`:176`); mặt hàng hợp lệ; nhà cung cấp không bị giữ (loại Tất cả).

**Duyệt** (`:138`): đặt trạng thái, cập nhật `quote_status` của RFQ nguồn. **Huỷ** (`:142`): cập nhật lại.

**Trạng thái** (`status_updater.py:50-61`): Nháp, **Đã duyệt**, **Hết hạn** (đã duyệt, `valid_till` qua ngày và **chưa có đơn mua nào trỏ vào**; máy đặt trong việc bảo trì hằng ngày, `supplier_quotation.py:273-299`, `hooks.py:564` (nhóm `daily_maintenance`)),
Dừng, **Đặt một phần**, **Đã đặt** (`supplier_quotation.py:180 get_ordered_status`: so `stock_qty` từng dòng với số đã đặt),
Đã huỷ. Báo giá hết hạn không tạo được đơn mua (`mapper.py:20`).

**So sánh.** Báo cáo **So sánh báo giá nhà cung cấp** (`buying/report/supplier_quotation_comparison`) đọc báo giá đã duyệt: nhóm
theo mặt hàng hoặc theo nhà cung cấp, đặt cạnh nhau giá, giá theo đơn vị gốc, hạn hiệu lực, thời gian giao, trạng thái đã đặt hay chưa, đánh dấu **giá thấp nhất** mỗi số lượng
(`supplier_quotation_comparison.py:147,175-178`); dùng để chọn rồi bấm
"Tạo →" Đơn mua từ báo giá thắng. ERPNext **không** tự chọn nhà cung cấp.

**Cập nhật mặt hàng sau duyệt:** như đơn mua ([mục 3.4](#34-đơn-mua-purchase-order)); báo giá đã "Đã đặt", "Dừng", "Hết hạn" không sửa
được (`child_item_update.py:340-352`).

### 3.4 Đơn mua (Purchase Order)

**Dùng khi** cam kết mua với nhà cung cấp. Cơ sở để theo dõi hàng chờ về, tiền chờ trả, trả trước.

**Các ô** (`purchase_order.json`, `purchase_order_item.json`). Bắt buộc ở đầu: dãy số `PUR-ORD-.YYYY.-`, nhà cung cấp, công ty,
ngày đơn (mặc định hôm nay), tiền tệ, tỷ giá, ít nhất một dòng. Bắt buộc ở dòng: mặt hàng, tên mặt hàng, **ngày cần**, số
lượng, đơn vị gốc, đơn vị mua, hệ số quy đổi; hàng tồn kho phải có **kho** (`buying/utils.py:117`).

| Nhóm              | Ô                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Đối tác           | nhà cung cấp, địa chỉ, liên hệ, địa chỉ giao hàng, địa chỉ lập hoá đơn, địa chỉ gửi                                                  |
| Ngày              | ngày đơn, giờ, **ngày cần** (`schedule_date`, tự bằng ngày sớm nhất của dòng), số và ngày xác nhận đơn của nhà cung cấp              |
| Tiền              | tiền tệ, tỷ giá, bảng giá mua, tiền tệ bảng giá; tổng (gốc, quy ra tiền công ty), mẫu thuế, bảng thuế, giảm giá, tổng cuối, làm tròn |
| Thanh toán        | mẫu điều khoản, **lịch thanh toán**, điều khoản và điều kiện, `advance_paid`, `advance_payment_status`                               |
| Hàng              | kho chung (`set_warehouse`), kho nhận nguyên liệu gia công (`supplier_warehouse`), `is_subcontracted`, dòng                          |
| Tiến độ (chỉ đọc) | `status`, `per_received`, `per_billed`                                                                                               |
| Khác              | dự án, trung tâm chi phí, điều kiện giao (Incoterm), nội bộ (`is_internal_supplier`), đơn bán nguồn                                  |

Dòng: ngoài mặt hàng còn **giá bảng giá**, chiết khấu %, chiết khấu tiền, **giá** (`rate`), thành tiền, giá thuần, đã nhận
(`received_qty`), đã trả hàng (`returned_qty`), **đã lập hoá đơn (tiền)** (`billed_amt`), cờ **đóng dòng** (`closed`), kho,
yêu cầu vật tư gốc (`material_request`, `material_request_item`), báo giá gốc (`supplier_quotation`, `supplier_quotation_item`),
đơn mua khung, **giá mua gần nhất** (`last_purchase_rate`, chỉ đọc), tài khoản chi phí, trung tâm chi phí, dự án, mẫu thuế mặt
hàng, giao thẳng (`delivered_by_supplier`), mặt hàng thành phẩm gia công (`fg_item`, `fg_item_qty`), `expected_delivery_date`.

**Người dùng làm:** "Tạo →" từ yêu cầu vật tư, báo giá, đơn mua khung (hoặc nhập tay); chọn nhà cung cấp (máy điền tiền tệ, bảng
giá, điều khoản, mẫu thuế); chọn mặt hàng (máy điền giá bảng giá, đơn vị, kho, giá mua gần nhất); sửa số lượng, giá, ngày cần;
Lưu; Duyệt. Rồi: "Tạo →" Phiếu nhập, Hoá đơn mua, Phiếu chi; "Tạm dừng", "Đóng", "Cập nhật mặt hàng".

**Lưu** (`purchase_order.py:200 validate`), theo thứ tự:

1. Kiểm chung (`BuyingController.validate`, `buying_controller.py:52`): mẫu điều khoản; tổng và thuế; mặt hàng có "cho phép mua"
   (`:1633`); đơn vị và số nguyên; hàng gia công; kho nguồn; địa chỉ; mặt hàng không trùng (`buying/utils.py:63`); lịch thanh toán (kế toán mục 10).
2. Đặt trạng thái; **kiểm nhà cung cấp** (`:294`: cấm do điểm đánh giá, cảnh báo, tiền tệ phải trả; cộng giữ nhà cung cấp loại Hoá
   đơn/Tất cả ở `:164`, đóng băng, ngừng dùng).
3. **Ngày cần** (`buying_controller.py:1599`): bắt buộc có (đầu hoặc dòng), dòng trống lấy ngày sớm nhất, không dòng nào trước
   ngày đơn.
4. **Kho bắt buộc cho hàng tồn kho** và mặt hàng còn dùng được (`buying/utils.py:53 validate_for_items`).
5. **Giá mua gần nhất** từng dòng (`:229`, [mục 4.4](#44-giá-mua-gần-nhất)).
6. Yêu cầu vật tư và báo giá nguồn không "Dừng" hay "Đóng" (`:211`).
7. **Đối chiếu phiếu nguồn** (`:254-290`): báo giá cùng nhà cung cấp, công ty, tiền tệ; dòng báo giá cùng mặt hàng, đơn vị, hệ số;
   yêu cầu vật tư cùng công ty, dòng cùng mặt hàng; bật "giữ nguyên giá" thì giá bằng giá báo giá.
8. **Số lượng đặt tối thiểu** (`:318`); **đơn mua khung** (`blanket_order.py:414`); mặt hàng gia công phải có thành phẩm; nội bộ.

**Duyệt** (`:450 on_submit`), theo thứ tự:

1. `BuyingController.on_submit` → ghi **giá mua gần nhất** vào mặt hàng (`buying_controller.py:1380-1388`).
2. Nếu có dòng từ đơn bán, cập nhật `ordered_qty` ở đơn bán.
3. **`update_prevdoc_status`** (`:439`): cộng `ordered_qty` vào dòng yêu cầu vật tư và báo giá; **kiểm vượt biên**
   (`status_updater.py:537`); cập nhật `per_ordered` và trạng thái yêu cầu vật tư, báo giá.
4. Cập nhật "đã yêu cầu" (`update_requested_qty`, giảm) và **"đã đặt mua"** (`update_ordered_qty`, tăng) của bảng tồn từng cặp
   (mặt hàng, kho) trừ dòng giao thẳng và hàng không tồn kho.
5. **Ngân sách** (`validate_budget`, `:463`).
6. **Luật phân quyền duyệt** (`:465`, [mục 4.8](#48-quyền-và-vai-trò-mặc-định)).
7. Cập nhật đơn mua khung; tự tạo đơn gia công nếu cài đặt bật.

**Huỷ** (`:475 on_cancel`): đảo mọi số ở trên (yêu cầu vật tư, báo giá, đơn bán, đơn mua khung, bảng tồn), `status = Đã huỷ`.
Bị chặn nếu đã có phiếu nhập, hoá đơn hay phiếu chi đã duyệt trỏ vào (Frappe; `ignore_linked_doctypes` chỉ bỏ sổ cái và đối trừ).
**Sửa sau huỷ** tạo bản nháp `PUR-ORD-...-1`.

**Tạm dừng và Đóng** (`purchase_order.py:672 update_status`, `:629 close_or_unclose_purchase_orders`; chỉ phiếu đã duyệt, cần quyền
duyệt, `buying/doctype/purchase_order/services/status.py:23`):

- **Tạm dừng (On Hold):** đơn vẫn còn trong "đã đặt mua" của bảng tồn (`stock_balance.py:218` chỉ loại Đã đóng và Đã giao), nhưng
  phiếu nhập và hoá đơn không lập mới được (`buying_controller.py:1349 check_purchase_order_on_hold_or_close`), và không "Cập nhật
  mặt hàng" (`child_item_update.py:330-340`).
- **Đóng (Closed):** chỉ khi chưa nhận hết hoặc chưa lập hoá đơn hết (`purchase_order.py:645-648`). Đơn rời "đã đặt mua" của bảng tồn và
  của số đã đặt trên yêu cầu vật tư (`update_requested_qty`, `update_ordered_qty`, `update_blanket_order` được gọi lại,
  `services/status.py:35-37`). Phiếu nhập từ đơn đóng bị chặn, trừ trả hàng (`buying_controller.py:1356-1376`). Mở lại
  được; mở lại kiểm đơn mua khung còn hiệu lực (`status.py:29-31`).
- **Đóng một dòng** (`closed` = 1, `controllers/item_close.py:47`): chỉ dòng chưa nhận đủ (`purchase_order.py:431 is_item_closable`). Dòng đóng
  rời mẫu số của `per_received`, `per_billed` và rời bảng tồn.

**Cập nhật mặt hàng sau duyệt** (`accounts/services/child_item_update.py:34-296`, hàm vào `:538 update_child_qty_rate`): sửa số
lượng, giá, ngày cần, thêm hoặc xoá dòng ở đơn đã duyệt mà không huỷ. Chặn: đơn Đóng, Tạm dừng, Đã giao (`:330-340`); số lượng
không nhỏ hơn đã nhận (`:475-485`); không xoá dòng đã nhận hoặc đã lập hoá đơn (`:650-660`); không đổi đơn vị hoặc hệ số quy
đổi sau khi nhận một phần (`:431-455`); số lượng không bằng 0 nếu cài đặt không cho; dòng thuộc đơn mua khung kiểm lại hạn mức
và hạn (`:404-430`); thêm dòng mới phải có kho nếu là hàng kho (`:580-612`). Sau đó máy tính lại tiền, thuế, lịch thanh toán, số đã
đặt và phần trăm. Test: `test_purchase_order.py:295-613`.

**Trạng thái** (`status_updater.py:87-108`): **Nháp**; **Chờ nhận và lập hoá đơn** (`per_received < 100` và `per_billed < 100`);
**Chờ lập hoá đơn** (nhận đủ, chưa lập đủ); **Chờ nhận** (lập đủ, chưa nhận đủ); **Chờ thanh toán** (có phần trả trước
`advance_payment_status = Initiated`); **Hoàn thành** (cả hai 100); Đã giao (giao thẳng); **Tạm dừng**; **Đã đóng**; **Đã huỷ**.
Máy duyệt bảng từ **cuối lên đầu** và lấy dòng đầu tiên khớp (`status_updater.py:295-340 get_status`), nên thứ tự ưu tiên là: Đã
đóng, Tạm dừng, Đã huỷ, Đã giao, Hoàn thành, **Chờ thanh toán**, Chờ nhận và lập hoá đơn, Chờ nhận, Chờ lập hoá đơn, Nháp. Hệ
quả: đơn có trả trước đang chờ (`Initiated`) hiện "Chờ thanh toán" dù chưa nhận hay chưa lập hoá đơn.

**Công thức % đã nhận / % đã lập hoá đơn** (`status_updater.py:739-790`; `purchase_order/services/status.py:46-58`):

- `% đã nhận` = Σ min(`received_qty`, `qty`) / Σ `qty` × 100 trên các dòng **chưa đóng** (mọi dòng đóng thì dùng cả bảng).
- `% đã lập hoá đơn` = Σ min(|`billed_amt`|, |`amount`|) / Σ |`amount`| × 100 cũng trên dòng chưa đóng. **Theo tiền, không theo số
  lượng** (hoá đơn mua cộng `billed_amt` theo `amount`, `purchase_invoice.py:231-247`). Chỉ khi bật "Đặt chi phí mua theo giá hoá đơn"
  thì chuyển sang theo số lượng (`purchase_invoice.py:633`, `status.py:68-77`).
- Từ 99,99 trở lên được coi là 100 (`COMPLETE_PERCENTAGE`, `status_updater.py:791-794`).
- Số `received_qty` ghi theo đơn vị mua = `received_qty × hệ số` của phiếu nhập chia hệ số của dòng đơn (`purchase_receipt.py:165`).

**Lịch thanh toán và trả trước.** Đơn mua có mẫu điều khoản và lịch thanh toán như hoá đơn (kế toán mục 10.1; lập từ mẫu của nhà
cung cấp, nhóm hoặc công ty). Trả trước: phiếu chi trỏ vào đơn mua (hàm `get_payment_entry` `payment_entry.py:2820`; chỉ cho đơn chưa
lập hoá đơn đủ, `:2870`). `advance_paid` = tổng ở **sổ trả trước** (Advance Payment Ledger Entry) của đơn (`accounts/services/advances.py:162`);
`advance_payment_status`: Chưa khởi tạo (không có trả trước), **Đã khởi tạo** (có yêu cầu thanh toán), **Trả một phần**, **Trả đủ**
(`:178-226`, so với tổng làm tròn của đơn). Khi lập hoá đơn, trả trước được kéo vào hoá đơn (kế toán mục 8). Hết trả trước ở
đơn, `advance_paid` giảm.

**Sửa được sau duyệt (ô cho phép sửa trên phiếu đã duyệt):** tiêu đề, ngày cần, số và ngày xác nhận đơn, tiêu đề in, "gộp mặt hàng
giống nhau"; dòng: ngày cần, ngày giao dự kiến, ngắt trang, `actual_qty`, `company_total_stock`, `subcontracted_qty`
(`allow_on_submit` trong `purchase_order.json`, `purchase_order_item.json`).

**Giao thẳng (drop-ship)** (`services/drop_ship.py`): dòng đánh dấu giao thẳng không vào "đã đặt mua" của kho, nhà cung cấp giao tận
khách; số nhận cập nhật tay (`update_dropship_received_qty`) và đẩy "đã giao" về đơn bán. Ngoài phạm vi erp2 nếu chưa có đơn bán.

### 3.5 Đơn mua khung (Blanket Order) — mức tổng quan

**Dùng khi** thoả thuận số lượng và giá cả năm với một nhà cung cấp, rồi gọi hàng từng đợt.

Ô chính (`blanket_order.json`): dãy số, loại (Bán hoặc Mua), nhà cung cấp hay khách, **từ ngày, đến ngày** (bắt buộc), tiền tệ,
tỷ giá, bảng giá, bảng mặt hàng (mặt hàng, **số lượng khung**, giá, `ordered_qty`, cờ đóng). Duyệt như phiếu thường; trạng thái
Nháp, **Đã duyệt**, **Đã đóng**, Đã huỷ (`status_updater.py:198-203`); "hết hạn" không phải trạng thái mà là kiểm theo ngày khi đặt đơn.

- Đơn mua gắn dòng với đơn khung. **Lưu** đơn mua kiểm (`blanket_order.py:414 validate_against_blanket_order`): đơn khung còn mở
  (`:192`), chưa hết hạn và đã bắt đầu so với ngày đơn mua (`:237`), cùng loại, cùng nhà cung cấp, cùng tiền tệ (`:148`), dòng
  chưa đóng, và **tổng đặt ≤ số lượng khung × (1 + biên) − đã đặt** (`:114-132`, biên `blanket_order_allowance` của Cài đặt mua hàng).
  Giá đơn mua khác giá khung chỉ cảnh báo (`:173 set_order_rates`).
- `ordered_qty` của đơn khung = Σ `stock_qty` các dòng đơn mua đã duyệt trỏ vào; đơn đóng hay dòng đóng chỉ tính số đã nhận (`:298`).
- Đóng một dòng khung chỉ khi `ordered_qty < qty` (`:107`). Test: `test_blanket_order.py:25-1080`.
- Chỉ vai trò System Manager có quyền (`blanket_order.json`); vai trò Mua hàng không (xem [mục 4.8](#48-quyền-và-vai-trò-mặc-định)).

### 3.6 Gia công ngoài (Subcontracting) — mức tổng quan

Chưa đọc sâu; chỉ ghi luồng ([mục 8](#8-chỗ-chưa-chắc)).

1. Mặt hàng thành phẩm khai **Định mức gia công** (`Subcontracting BOM`: thành phẩm, mặt hàng dịch vụ, hệ số).
2. Yêu cầu vật tư loại Gia công và đơn mua đánh dấu `is_subcontracted`: dòng là **mặt hàng dịch vụ** (`item_code`) kèm **thành
   phẩm** (`fg_item`, `fg_item_qty`) (`material_request/mapper.py:44-67`).
3. Đơn mua → **Đơn gia công** (`SCO`, `purchase_order/mapper.py:234`), có thể tự tạo (Cài đặt mua hàng). Đơn gia công liệt kê
   nguyên liệu cần cấp cho nhà cung cấp (theo định mức) và số thành phẩm sẽ nhận.
4. **Chuyển nguyên liệu** cho nhà cung cấp bằng phiếu kho (chuyển cho gia công); **Phiếu nhận gia công** (`Subcontracting Receipt`)
   nhận thành phẩm, tính tiêu thụ nguyên liệu, tạo phiếu nhập mua cho dòng dịch vụ nếu bật tự tạo.
5. `per_received` của đơn mua gia công **không** chạy theo phiếu nhận gia công; demo: đơn `PUR-ORD-2026-00003` đã lập hoá đơn đủ
   nhưng `per_received` = 0 và trạng thái "Chờ nhận", trong khi đơn gia công `SC-ORD-2026-00001` Hoàn thành 100%. Suy ra từ mã
   (`subcontracting_receipt.py:952`, `subcontracting_order.py:416-430`) là số nhận của đơn mua chỉ chạy khi có phiếu nhập mua cho
   dòng dịch vụ; chưa kiểm bằng cách chạy.

Cần Sản xuất (định mức BOM) và Kho nhiều bước; erp2 chưa có hai thứ đó.

---

## 4. Luật chạy xuyên phiếu

### 4.1 Giữ nguyên giá

Với `maintain_same_rate` bật: báo giá → đơn mua (`purchase_order.py:290`), đơn mua → phiếu nhập (`purchase_receipt.py:~331`), đơn mua và
phiếu nhập → hoá đơn (`purchase_invoice.py:518-535`) so từng dòng theo liên kết dòng, **chênh từ 0,01 trở lên**
(`transaction_base.py:149-190`: `abs(rate − ref_rate) ≥ 0.01`). Hành động Chặn gom hết lỗi dòng vào một thông báo, vai trò ngoại lệ
chỉ bị cảnh báo. Không áp: trả hàng, nhà cung cấp nội bộ. Demo bật, Chặn: kiểm lại 17 dòng phiếu nhập và 17 dòng hoá đơn có đơn mua, **không dòng nào lệch giá** đơn mua. Cách xử lý chênh giá giữa hoá đơn và phiếu nhập khi tắt: kho mục 7.1.

### 4.2 Biên vượt đặt và nhận

| Loại vượt                                | Biên lấy ở đâu                                                                       | Vai trò vượt được                                                                                                   | Chỗ kiểm                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Đặt vượt yêu cầu vật tư**              | Cài đặt mua hàng `over_order_allowance`                                              | **không ai** (vai trò nhận vượt của kho không áp, `status_updater.py:553-566` và test `test_purchase_order.py:242`) | khi duyệt đơn mua                                                                                 |
| **Nhận vượt đơn mua**                    | Cài đặt kho `over_delivery_receipt_allowance`, hoặc ô cùng tên trên mặt hàng (thắng) | Cài đặt kho `role_allowed_to_over_deliver_receive`                                                                  | khi duyệt phiếu nhập hoặc hoá đơn cập nhật kho (`status_updater.py:537`)                          |
| **Lập hoá đơn vượt đơn mua** (theo tiền) | Cài đặt kế toán `over_billing_allowance`, hoặc ô trên mặt hàng                       | `role_allowed_to_over_bill`                                                                                         | khi duyệt hoá đơn                                                                                 |
| **Đặt vượt hạn mức đơn khung**           | Cài đặt mua hàng `blanket_order_allowance`                                           | không                                                                                                               | khi lưu đơn mua (`blanket_order.py:114`)                                                          |
| **Báo giá**                              | không có biên                                                                        | không                                                                                                               | đặt vượt số lượng báo giá thì lỗi (`status_updater.py:587` loại "Quotation Item" khỏi thông điệp) |

Thông điệp vượt: "Phiếu này vượt giới hạn X … cho mặt hàng …" (`status_updater.py:605-620`). Biên theo mặt hàng được ưu tiên hơn biên
chung; biên bằng 0 coi là chưa đặt thì rơi về biên chung (`get_allowance_for`, `:918-984`). Số nhận tối đa của dòng đơn mua =
`qty × (100 + biên) / 100`, làm tròn xuống số nguyên nếu đơn vị yêu cầu (`purchase_order_item.py:106 max_receivable_qty`); hàm "Tạo
→ Phiếu nhập" lấy `qty − đã nhận`, khi đã nhận đủ mà còn biên thì cho thêm đến mức tối đa (`mapper.py:41-52`).

### 4.3 Bắt buộc đơn mua và phiếu nhập

Xem hai ô `po_required` và `pr_required` ở [mục 2.4](#24-cài-đặt-mua-hàng-buying-settings). Tóm: đơn mua bắt buộc ở **phiếu nhập và hoá đơn**;
phiếu nhập bắt buộc chỉ ở **hoá đơn không cập nhật kho** và chỉ với **mặt hàng kho hoặc tài sản**; nhà cung cấp có cờ miễn;
phiếu trả hàng và nội bộ miễn. Một mặt hàng dịch vụ hay chi phí luôn đi thẳng từ đơn mua (hoặc không có đơn) tới hoá đơn.

### 4.4 Giá mua gần nhất

- **Ghi:** duyệt đơn mua, phiếu nhập, hoá đơn mua ghi `Item.last_purchase_rate` (theo đơn vị gốc) bằng `base_net_rate / hệ số` nếu
  phiếu này **là phiếu mới nhất theo ngày**; phiếu cũ hơn thì giữ giá của phiếu mới nhất. Huỷ phiếu tính lại. Không ghi nếu là
  dòng quà tặng, nhà cung cấp nội bộ, trả hàng, hay cài đặt tắt (`buying/utils.py:14-50`, gọi ở `buying_controller.py:1380-1397`).
- **Đọc (`get_last_purchase_details`, `stock/doctype/item/item.py:1521`):** giữa đơn mua đã duyệt gần nhất và phiếu nhập gần nhất,
  chọn cái **ngày mới hơn** (đơn mua thắng nếu bằng ngày hoặc chưa có phiếu nhập); nếu cả hai không có thì lấy hoá đơn mua. Bỏ
  trả hàng, bỏ chính phiếu đang xét. Kết quả quy về đơn vị gốc rồi nhân hệ số của dòng (`:1521-1578`; truy vấn `:1581`).
- **Dùng ở đâu:** ô `last_purchase_rate` chỉ đọc ở dòng đơn mua (`purchase_order.py:229`); và **làm giá điền sẵn khi bảng giá
  không có giá** (`get_item_details.py:1264-1272`: không phải nhà cung cấp nội bộ, mua hàng, giá bảng giá rỗng).

### 4.5 Nhận từng phần, hàng lỗi, trả hàng

- **Nhận từng phần:** mỗi phiếu nhập chỉ lấy phần còn lại của dòng đơn mua; có nhiều phiếu nhập cho một đơn. Demo: đơn
  `PUR-ORD-2026-00002` 3.000 kg Robusta S18 và 1.500 kg Culi nhận bằng **hai phiếu**: `MAT-PRE-2026-00001` (10/10: 2.826 và 1.105) rồi
  `MAT-PRE-2026-00003` (13/10: 174 và 395); 3.000 và 1.500 đủ, đơn Hoàn thành. `per_received` suy từ [mục 3.4](#34-đơn-mua-purchase-order).
- **Hàng lỗi:** số nhận = chấp nhận + từ chối; từ chối vào kho hàng lỗi; xem kho mục 7.1. Demo không có dòng từ chối nào (tổng 0).
- **Trả hàng nhà cung cấp:** phiếu nhập hoặc hoá đơn đánh dấu trả, trỏ phiếu gốc; cộng `returned_qty` vào dòng đơn mua
  (`purchase_receipt.py:232-248`, `purchase_invoice.py:660-697`); trả theo giá phiếu gốc (kho mục 7.6, kế toán mục 5.3 dạng mua). Trả hàng có
  làm đổi `received_qty` và `per_received` của đơn mua hay không thì chưa kiểm ([mục 8](#8-chỗ-chưa-chắc)). Phiếu trả hàng không bị chặn bởi giữ nhà cung cấp hay đơn mua Đóng.

### 4.6 Giữ chuỗi tiền: lập hoá đơn theo đơn và theo phiếu nhập

Hoá đơn lập từ đơn mua trỏ vào dòng đơn (`po_detail`); lập từ phiếu nhập trỏ vào dòng phiếu (`pr_detail`) và dòng phiếu nhập
trỏ lại dòng đơn. `billed_amt` của dòng đơn cộng tiền các hoá đơn trỏ vào, đã bù hoá đơn lập từ phiếu nhập, với phần chia theo
thứ tự cũ trước cho từng phiếu nhập (`purchase_receipt/services/billing_status.py:30-105`). Hoá đơn nháp "Lấy từ" chỉ kéo phần chưa lập (`mapper.py:160-181`).
Hoá đơn lập tay không trỏ gì không đổi đơn nào.

### 4.7 Ngân sách chặn ở yêu cầu vật tư và đơn mua

Ngân sách (kế toán mục 15.1) có thêm hai cờ: **áp dụng cho yêu cầu vật tư** và **áp dụng cho đơn mua**, mỗi cái có hành động riêng cho cả
năm và cho luỹ kế tháng (Chặn, Cảnh báo, Bỏ qua). Mặc định hành động năm là Chặn, tháng là Cảnh báo, nhưng **cờ áp dụng mặc
định tắt**.

- Yêu cầu vật tư: chỉ kiểm khi duyệt và **chỉ khi tồn tại ngân sách đã duyệt bật cờ yêu cầu vật tư** (`material_request.py:359-361`). Số
  đã yêu cầu = Σ (`stock_qty` − `ordered_qty`) × `rate` / hệ số của yêu cầu loại **Mua** đã duyệt, không Dừng, trong năm tài chính, cùng tài
  khoản chi phí và chiều ngân sách (`budget_controller.py:241-272`).
- Đơn mua: kiểm khi duyệt (`purchase_order.py:463`). Số đã đặt = Σ (`amount` − `billed_amt`) × tỷ giá của đơn mua chưa đóng, dòng chưa
  đóng và còn chưa lập hoá đơn hết, trong năm tài chính, **cùng `expense_account` của dòng** và chiều ngân sách
  (`budget_controller.py:210-239`). Dòng đơn mua không điền tài khoản chi phí thì không vào ngân sách nào.
- Chi phí thực tế khi hoá đơn ghi sổ kiểm riêng (kế toán 15.1); các số đơn mua chưa lập hoá đơn được cộng vào khi xét.
- **Đính chính báo cáo kế toán.** Kế toán mục 15.1 (dòng 798) ghi "Đơn mua và yêu cầu vật tư vượt ngân sách năm thì chặn" trên demo. Kiểm lại ngày
  2026-12-04: cả 6 ngân sách có `applicable_on_material_request` = 0 và `applicable_on_purchase_order` = 0; chỉ `applicable_on_booking_actual_expenses`
  = 1. Giá trị "Chặn" là hành động mặc định ở ô, **không có hiệu lực** khi cờ tắt. Câu đó cần sửa khi sửa báo cáo kế toán.

### 4.8 Quyền và vai trò mặc định

Vai trò dùng trong mua hàng (các `permissions` của JSON):

| Phiếu                | Xem                                                      | Lập, sửa, xoá, duyệt, huỷ, sửa sau huỷ                                                                                   |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Nhà cung cấp         | Purchase User, Stock User/Manager, Accounts User/Manager | **Purchase Manager** sửa; **Purchase Master Manager** tạo, xoá; ô cấp quyền 1: Purchase Master Manager                   |
| Yêu cầu vật tư       | Manufacturing Manager                                    | Purchase Manager, Purchase User, Stock Manager, Stock User: đủ quyền                                                     |
| Yêu cầu báo giá      | Stock User, mọi người dùng cổng (ô cấp 1)                | Purchase Manager đủ; Purchase User tạo, sửa, huỷ, sửa sau huỷ **nhưng không duyệt, không xoá**; Manufacturing Manager đủ |
| Báo giá nhà cung cấp | Stock User                                               | Purchase Manager đủ; Purchase User tạo, sửa, **duyệt**, sửa sau huỷ nhưng không huỷ, không xoá                           |
| Đơn mua              | Stock User                                               | Purchase Manager và Purchase User đều đủ (kể cả duyệt, huỷ)                                                              |
| Cài đặt mua hàng     | Accounts, Stock, Purchase User                           | System Manager, Purchase Manager sửa                                                                                     |
| Đơn mua khung        | không ai ngoài                                           | System Manager                                                                                                           |

Cả phép "Đóng và mở" cần quyền duyệt từng bản (`purchase_order.py:629-660`, `check_permission="submit"`). Phạm vi theo công ty qua quyền
người dùng (User Permission) áp lên cả danh sách và từng phiếu.

**Luật phân quyền duyệt (Authorization Rule)** (`setup/doctype/authorization_rule`; kiểm ở `authorization_control.py:164`, gọi
`purchase_order.py:465`): nếu **không có luật nào** thì không kiểm gì. Có luật thì theo "giao dịch" (Đơn mua, Hoá đơn mua, Phiếu
nhập, …), "dựa trên" (Tổng cộng, chiết khấu trung bình, chiết khấu theo khách hoặc theo mặt hàng), giá trị ngưỡng, và người dùng
hay vai trò được phép duyệt; người lập vượt ngưỡng cần một người duyệt có quyền hơn. Demo không đọc được luật (403).

---

## 5. Báo cáo mua hàng chính và chúng đọc từ đâu

| Báo cáo                                                                                                                                              | Đọc từ                                                         | Cho biết                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Phân tích đơn mua (`buying/report/purchase_order_analysis`)                                                                                          | đơn mua và dòng; phiếu nhập và dòng (`:58-140`)                | từng dòng đơn: đã nhận, còn nhận (`qty − received_qty`), đã lập hoá đơn, tiền chưa lập, % hoàn thành (`:75-175`) |
| Lịch sử mua theo mặt hàng (`item_wise_purchase_history`)                                                                                             | đơn mua và dòng (`:210-250`)                                   | mỗi dòng đơn: mặt hàng, nhà cung cấp, số lượng, giá, thành tiền                                                  |
| Theo dõi mua sắm (`procurement_tracker`)                                                                                                             | dòng đơn mua, nối yêu cầu vật tư, phiếu nhập, hoá đơn (`:202`) | một dòng chạy từ yêu cầu đến hoá đơn                                                                             |
| So sánh báo giá nhà cung cấp (`supplier_quotation_comparison`)                                                                                       | báo giá và dòng (`:34`)                                        | giá các nhà cung cấp cạnh nhau                                                                                   |
| Mặt hàng yêu cầu chờ đặt và nhận (`requested_items_to_order_and_receive`)                                                                            | yêu cầu vật tư loại Mua và dòng (`:38-64`)                     | phần chưa đặt, chưa nhận                                                                                         |
| Yêu cầu vật tư chưa có báo giá (`stock/report/material_requests_for_which_supplier_quotations_are_not_created`)                                      | yêu cầu vật tư, báo giá                                        |                                                                                                                  |
| Xu hướng đơn mua, Phân tích mua (`purchase_order_trends`, `purchase_analytics`)                                                                      | đơn mua                                                        | theo kỳ, nhà cung cấp, mặt hàng, nhóm                                                                            |
| Xu hướng phiếu nhập (`stock/report/purchase_receipt_trends`), Báo cáo chi phí mua hàng (`landed_cost_report`)                                        | phiếu nhập                                                     |                                                                                                                  |
| Nhật ký mua, Mua theo mặt hàng, Xu hướng hoá đơn mua (`accounts/report/purchase_register`, `item_wise_purchase_register`, `purchase_invoice_trends`) | hoá đơn mua                                                    | kế toán mục 14.6                                                                                                 |
| Công nợ phải trả, tổng hợp, sổ nhà cung cấp (`accounts_payable`, `accounts_payable_summary`, `supplier_ledger_summary`)                              | sổ công nợ và sổ cái                                           | kế toán mục 14.5                                                                                                 |
| Bảng điểm nhà cung cấp, 3 báo cáo gia công                                                                                                           | điểm đánh giá, đơn gia công                                    |                                                                                                                  |

Các báo cáo của Mua hàng **đọc trực tiếp bảng phiếu và dòng phiếu** (đơn mua, yêu cầu vật tư, báo giá), không qua sổ nào riêng:
số "còn nhận", "chưa lập hoá đơn" là cột `received_qty`, `billed_amt` của dòng. Báo cáo công nợ mới đọc sổ công nợ.

---

## 6. Demo đang dùng gì

Số liệu ngày 2026-12-04 (đọc qua REST, tài khoản demo; chỉ đọc).

| Loại                                  | Số phiếu | Ghi chú                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------- | -------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nhà cung cấp                          |       56 | 32 cá nhân (nông hộ, hợp tác xã), 24 công ty; 18 nhóm (10 nhóm dùng: Nông hộ 32, Đại lý thu mua 4, Bao bì 3, Nguyên liệu pha chế 2, Máy móc 3, Vận tải 2, Điện nước 4, Thuê mặt bằng 3, Gia công 1, Dịch vụ khác 2); 25 có mã số thuế; **0 tạm giữ, 0 đóng băng, 0 ngừng dùng, 0 cờ cảnh báo/cấm, 0 cờ miễn đơn mua hay phiếu nhập, 0 khấu trừ thuế**; điều khoản: 33 "Trả ngay", 23 "Công nợ 30 ngày"; 1 có tiền tệ USD |
| Yêu cầu vật tư                        |        4 | cả 4 loại Mua, Đã nhận 100%, không tự đặt lại                                                                                                                                                                                                                                                                                                                                                                            |
| Yêu cầu báo giá, báo giá nhà cung cấp | **0, 0** | chưa dùng chuỗi báo giá                                                                                                                                                                                                                                                                                                                                                                                                  |
| Đơn mua                               |       12 | Hoàn thành 9, Chờ nhận 1 (gia công), Chờ lập hoá đơn 1, Chờ nhận và lập hoá đơn 1; cả 12 có lịch thanh toán "Công nợ 30 ngày"; 4 có thuế VAT 8% (bao bì); không có tạm dừng, đóng, trả trước (`advance_paid` = 0, trạng thái "Chưa khởi tạo")                                                                                                                                                                            |
| Phiếu nhập mua                        |       11 | 10 Hoàn thành, 1 Chờ lập hoá đơn; **0 trả hàng, 0 hàng từ chối**                                                                                                                                                                                                                                                                                                                                                         |
| Hoá đơn mua                           |       94 | Đã trả 71, Chưa trả 23; 33 cập nhật kho; chuỗi xem dưới                                                                                                                                                                                                                                                                                                                                                                  |
| Đơn mua khung                         |        0 |                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Đơn gia công                          |        1 | `SC-ORD-2026-00001`, Hoàn thành, nhà cung cấp "Công ty CP Thực phẩm Hòa Tan Long An"                                                                                                                                                                                                                                                                                                                                     |
| Bảng giá (đọc được)                   |        7 | Standard Buying, Standard Selling, và 5 bảng bán (USD xuất khẩu, đại lý, siêu thị, quán, lẻ)                                                                                                                                                                                                                                                                                                                             |
| Mẫu thuế mua                          |        4 | VAT 5%, 8%, 10%, TSCĐ 10%                                                                                                                                                                                                                                                                                                                                                                                                |
| Mẫu điều khoản                        |        6 | Trả ngay, 15, 30, 45, 60 ngày, Cọc 30% còn 30 ngày                                                                                                                                                                                                                                                                                                                                                                       |
| Ngân sách                             |        6 | **cờ đơn mua và yêu cầu vật tư tắt cả 6**                                                                                                                                                                                                                                                                                                                                                                                |
| Phiếu chi cho nhà cung cấp            |       43 | không phiếu nào trả trước theo đơn mua (`advance_paid` = 0 ở cả 12 đơn)                                                                                                                                                                                                                                                                                                                                                  |
| Phân bổ chi phí mua                   |        0 |                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Mặt hàng                              |      136 | có cho phép mua: 54 (34 hàng kho, 20 không kho); bảng giá riêng và bảng nhà cung cấp theo mặt hàng không đọc được (403); `min_order_qty`, `lead_time_days` đều rỗng; 23 mặt hàng có giá mua cuối                                                                                                                                                                                                                         |

**Chuỗi thật đang chạy** (từng phiếu đọc lại):

- **Mua cà phê nhân, đi đủ chuỗi, nhận hai lần.** Đơn `PUR-ORD-2026-00002` (HTX Ea Tân, 8/10, 532.870.500 đ, hạn 30 ngày; dòng
  3.000 kg `NX-R-S18` giá 115.772 và 1.500 kg `NX-CULI-R` giá 123.703, kho "Kho cà phê nhân", tài khoản 6321, trung tâm "Thu mua")
  nhận bằng `MAT-PRE-2026-00001` (10/10: 2.826 và 1.105) và `MAT-PRE-2026-00003` (13/10: 174 và 395), nhận đủ rồi lập hoá đơn; giá trên
  mọi phiếu bằng 115.772 và 123.703 (giữ nguyên giá).
- **Mua bao bì có yêu cầu vật tư và thuế.** Yêu cầu `MAT-MR-2026-00002/3/4` → đơn `PUR-ORD-2026-00006/9/10` (mẫu thuế VAT 8%) → phiếu
  nhập `MAT-PRE-2026-00006/9/10`. `MAT-MR-2026-00001` đẻ ra một đơn 5 dòng `PUR-ORD-2026-00001` (bao bì) nhận bằng phiếu `-00002`.
- **Đơn mua trực tiếp, không yêu cầu vật tư:** 8 trên 12 đơn.
- **Đơn chờ nhận:** `PUR-ORD-2026-00012` (Arabica Langbiang, 96.923.000 đ, 26/11, ngày cần 30/11) chưa có phiếu nhập. `PUR-ORD-2026-00011`
  nhận đủ ở `MAT-PRE-2026-00011`, chờ lập hoá đơn.
- **Gia công:** `PUR-ORD-2026-00003` (1.000 gói `TP-3IN1`, giá gia công 9.500, kho gia công ngoài), lập hoá đơn đủ nhưng `per_received` 0
  ([mục 3.6](#36-gia-công-ngoài-subcontracting--mức-tổng-quan)).
- **Hoá đơn mua theo bốn kiểu:** 50 hoá đơn chi phí không đơn mua, không phiếu nhập, không cập nhật kho (vận tải, điện nước, thuê);
  33 hoá đơn cập nhật kho không đơn (sữa, nguyên liệu nhập thẳng quán); 10 hoá đơn có đơn mua và phiếu nhập; 1 hoá đơn chỉ có đơn mua
  (gia công).

**Điều demo nói về nhu cầu thật.** Phần lớn việc mua (83 trên 94 hoá đơn) không qua đơn mua; chuỗi đủ đơn → nhập → hoá đơn chỉ
dùng cho nguyên liệu và bao bì chính. Chuỗi báo giá (RFQ, báo giá), đơn khung, tạm dừng, đóng, trả trước, hàng lỗi, trả hàng
nhà cung cấp, điểm đánh giá đều **chưa dùng** ở đây, nên chưa chạy thật.

---

## 7. Đối chiếu với erp2 và các điểm cần chủ dự án chốt

Luật của chủ dự án: nghiệp vụ, luồng, nhập liệu theo ERPNext; chỉ lệch khi luật Việt Nam bắt buộc (Thông tư 99/2025) hoặc
hạ tầng erp2 thiếu.

### 7.1 erp2 đã có gì (kiểm ngày 2026-12-04)

**Danh mục** (`server/purchasing/types.ts`, bảng ở `database/main/migrations/202611271100_accounting_parties.ts:179-243`)

- **Nhóm nhà cung cấp:** cây, gốc "Tất cả nhóm nhà cung cấp", điều khoản thanh toán, bảng tài khoản phải trả (`types.ts:32-46`).
- **Nhà cung cấp** (mã `NCC`, `types.ts:49-93`): loại, nhóm, mã số thuế, nhóm thuế, bảng giá mặc định (chỉ bảng giá mua), điều
  khoản, tạm giữ (loại, ngày hết), đóng băng, nước, ngôn ngữ, tiền tệ mặc định, tài khoản ngân hàng mặc định, trang web, ghi chú,
  bảng tài khoản phải trả; đặt tên theo tên hoặc dãy số (`supplierNaming`).
- **Chưa có ở nhà cung cấp:** nhà cung cấp nội bộ và công ty đại diện, đơn vị vận chuyển, cờ miễn bắt buộc đơn mua / phiếu nhập,
  nhóm khấu trừ thuế tại nguồn, giới hạn theo công ty, liên hệ và địa chỉ chính (erp2 không có danh mục Địa chỉ, Liên hệ), người dùng
  cổng, cờ cảnh báo và cấm đơn mua (do điểm đánh giá), mã khách hàng ở nhà cung cấp, bảng điểm đánh giá.
- **Bảng giá** (`server/catalogs/types.ts:626-658`): có cờ **mua** và **bán**; dòng chỉ gồm (mặt hàng, giá), **mỗi mặt hàng một
  dòng** (`unique: ['item']`). **Thiếu** so với Item Price: đơn vị, nhà cung cấp, hiệu lực từ đến, lô, quy cách đóng gói, thời gian giao, tiền tệ.
  Hoá đơn hiện chưa tra giá từ bảng này (ô `buying_price_list` của hoá đơn mua).
- **Mặt hàng** (`catalogs/types.ts:560-620`): có `isPurchaseItem`; bảng mặc định theo công ty có `buyingCostCenter`,
  `defaultSupplier` (liên kết chậm), `expenseAccount`, bảng giá mặc định, tài khoản chiết khấu, tài khoản trả trước chi phí.
  **Chưa có:** đơn vị mua, số lượng đặt tối thiểu, thời gian giao, tồn an toàn, giá mua cuối, bảng nhà cung cấp theo mặt hàng, mặt hàng
  gia công, giao thẳng, biên nhận vượt và biên lập hoá đơn vượt, kiểm tra chất lượng trước mua, hết hạn dùng, bảng quy đổi đơn vị.

**Cài đặt mua hàng** (`202611302900_erp_settings_tables.ts:52-60`; `server/settings/erp-settings.ts:96-110`): **3 ô** (`suppMasterName`,
`supplierGroup`, `buyingPriceList`) trong tổng **27** ô của Buying Settings. **Thiếu 24 ô**, trong đó phải có ngay khi làm chuỗi: `po_required`,
`pr_required`, `maintain_same_rate` + hành động + vai trò, `allow_multiple_items`, `over_order_allowance`,
`disable_last_purchase_rate`, `bill_for_rejected_quantity_in_purchase_invoice`, `set_valuation_rate_for_rejected_materials`,
`set_landed_cost_based_on_purchase_invoice_rate`, `use_transaction_date_exchange_rate`, `blanket_order_allowance`, `allow_zero_qty_*`,
`fixed_email`, `project_update_frequency`, `allow_negative_rates_for_items`; ba ô gia công làm cùng gia công.
Cài đặt kho và kế toán cần thêm biên nhận vượt, biên lập hoá đơn vượt và hai vai trò của chúng (erp2 chưa có,
tìm `overBilling`, `overDelivery` trong `server/` không có).

**Hoá đơn mua** (`server/accounting/invoice-rules.ts`, `invoice-fields.ts`, `.agents/rules/accounting.md` mục B6b)

- Có: nhà cung cấp bị tắt, đóng băng, tạm giữ theo loại (**hoá đơn** hoặc **tất cả**) và ngày hết giữ (`invoice-rules.ts:1326-1352`);
  số hoá đơn nhà cung cấp không trùng trong năm (`:1487-1520`); tính tiền, thuế, chiết khấu, lịch thanh toán; trả ngay; trả hàng (phiếu
  nợ); tạm ứng cấn trừ; phân bổ nhiều kỳ; tài sản cố định tự lập thẻ; chiều kế toán; làm tròn; đa tiền tệ.
- **Chưa có** (đang chờ Mua hàng và Kho, ghi ở `docs/design/accounting-fields/hoa-don.md`): `purchase_order` / `po_detail`,
  `purchase_receipt` / `pr_detail`, `material_request` / `material_request_item` trên dòng; `update_billed_amount_in_purchase_order`,
  `update_billed_amount_in_purchase_receipt`, `per_received`, `received_qty`, `rejected_qty`, `update_stock`, `set_warehouse`,
  `rejected_warehouse` ở đầu phiếu và dòng (`invoice-fields.ts:395-440` chỉ có `purchaseInvoiceItem`, `stockUomRate`,
  trường quy đổi đơn vị); luật `po_required`, `pr_required`, `maintain_same_rate`, "không vượt đơn mua".
  Các ô này đã được đánh dấu "Kho" (11 ô đầu phiếu, 20 ô dòng) hoặc "Không làm" ở `hoa-don.md:22-23`.
- Hạch toán: dòng hàng hoá ghi vào `expenseAccount` của dòng, mặc định mặt hàng rồi `defaultExpenseAccount` 6321 (`invoice-rules.ts:~620-631`);
  khi có Kho phải đổi sang "hàng đã nhận chưa có hoá đơn" hoặc tài khoản kho (kho mục 11.2).

**Trả trước và công nợ theo đơn mua**

- Phiếu chi và phiếu kế toán đã chấp nhận loại tham chiếu `purchaseOrder`: `PAYMENT_REFERENCE_TYPES`, `REFERENCE_TYPES_OF_PARTY`
  (`server/accounting/payment-types.ts:28-44`), ghi sổ cái từng dòng tham chiếu loại đơn (`payment-entry.ts:359-378`), phiếu kế toán nợ
  trả trước (`journal-rules.ts:684,961`). **Nhưng không có chứng từ đơn mua**: phiếu chi trỏ vào đơn mua bị từ chối "Payments against
  purchaseOrder are not available yet" cho tới khi đơn mua tự đăng ký bộ kiểm tham chiếu (`payment-rules.ts:489-496`,
  `journalReferencesToken`; ghi rõ trong `journal-references.ts:10-25`). Bộ kiểm cần: đã duyệt, chưa lập hoá đơn đủ, không đóng,
  cùng nhà cung cấp, trả trước không vượt tổng (`journal-references.ts:15-18`).

**Ngân sách** (`server/accounting/budget-types.ts:139-150`): ô `applicableOnMaterialRequest`, `applicableOnPurchaseOrder` và sáu ô
hành động đã khai và lưu; **không có chỗ nào kiểm** vì chưa có phiếu (`budget-check.ts:88-89` chỉ đọc cờ chi phí thực tế và luỹ kế).

**Hệ thống chung**: dãy số tự đặt cho chứng từ (hoá đơn `HDM-{YYYY}-{#####}`), quyền theo vai trò từng phiếu, nhật ký thay đổi,
luồng duyệt và Hộp thư, khoá sổ, chiều kế toán, đa tiền tệ, tạm ứng cấn trừ đều sẵn dùng cho phiếu mới
(`.agents/rules/documents.md`, `approval.md`). Mua hàng chưa có chứng từ nào ngoài hoá đơn mua: **chưa có Yêu cầu vật tư, Yêu cầu báo
giá, Báo giá, Đơn mua, Đơn mua khung, Phiếu nhập mua, gia công** (`server/purchasing/` chỉ có `types.ts` của hai danh mục).

### 7.2 Mua hàng sẽ cắm vào đâu

| Chỗ cắm                                                                  | Làm gì                                                                                                   |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `server/purchasing/`                                                     | thêm chứng từ theo `defineDocumentType`, đăng ký sau nhà cung cấp trong `server/providers/purchasing.ts` |
| Hoá đơn mua (`invoice-fields.ts`, `invoice-rules.ts`)                    | thêm ô đơn mua, phiếu nhập, yêu cầu vật tư; luật bắt buộc, giữ giá, cập nhật `billed_amt`                |
| Bộ kiểm tham chiếu (`journalReferencesToken`)                            | đơn mua đăng ký để phiếu chi và phiếu kế toán trả trước được                                             |
| Ngân sách (`budget-check.ts`)                                            | thêm kiểm khi duyệt yêu cầu vật tư và đơn mua                                                            |
| Cài đặt chung (`server/settings/erp-settings.ts`, bảng `buyingSettings`) | thêm 24 ô; migration mới (không sửa migration cũ)                                                        |
| Danh mục (`catalogs/types.ts`)                                           | ô mua trên mặt hàng, bảng giá có hiệu lực theo nhà cung cấp, bảng quy đổi đơn vị                         |
| Kho (chưa có)                                                            | `Bin.ordered_qty`/`indented_qty`, kho nhận, phiếu nhập mua, tồn, giá vốn                                 |

### 7.3 Thứ tự làm, theo đường phụ thuộc (chung với Kho)

1. **Bù hạ tầng danh mục** (không cần Kho): đủ 27 ô Cài đặt mua hàng, ô mua trên mặt hàng, bảng quy đổi đơn vị, bảng giá có
   hiệu lực và theo nhà cung cấp (Item Price), ô còn thiếu của nhà cung cấp; kiểm "nhà cung cấp đóng băng, tạm giữ" cho mọi phiếu mới.
2. **Yêu cầu vật tư (loại Mua) và đơn mua**, cùng **bảng tồn tối thiểu** của Kho (chỉ hai cột `indented_qty`, `ordered_qty` và kho
   nhận); khuôn "cập nhật số về phiếu trước" (status_updater) làm một lần cho cả chuỗi. Duyệt đơn mua kiểm ngân sách. Đơn mua
   cho **hàng dịch vụ và chi phí không cần Kho**, cho nên có thể chạy trước phiếu nhập.
3. **Nối hoá đơn mua với đơn mua**: các ô liên kết, `billed_amt`, % đã lập hoá đơn, "giữ nguyên giá", bắt buộc đơn mua, hoá đơn "Lấy từ" đơn mua.
4. **Trả trước theo đơn mua**: bộ kiểm tham chiếu, `advance_paid`, `advance_payment_status`, trạng thái "Chờ thanh toán".
5. **Phiếu nhập mua** cùng **sổ kho, giá vốn, tài khoản SRBNB** của Kho (kho mục 11.3); khi đó mở `pr_required`, nhận từng phần, hàng lỗi,
   trả hàng.
6. **Tạm dừng, đóng đơn, đóng dòng, "Cập nhật mặt hàng" sau duyệt.**
7. **Chuỗi báo giá**: yêu cầu báo giá, báo giá nhà cung cấp, báo cáo so sánh (không phụ thuộc Kho; có thể làm sớm hơn nếu cần).
8. **Đơn mua khung.**
9. **Điểm đánh giá nhà cung cấp.**
10. **Gia công ngoài** (chờ có Sản xuất và Kho nhiều bước).

Bước 2 và 5 là chỗ phải bàn cùng Kho: hai bên dùng chung `ordered_qty`, kho nhận, quy đổi đơn vị, và sổ cái "hàng đã nhận chưa có hoá đơn".

### 7.4 Các quyết định chỉ chủ dự án chốt được

Chỉ giữ những chỗ ERPNext trái luật Việt Nam hoặc hạ tầng erp2 thiếu, và thứ tự làm.

| Câu hỏi                                                                                | Lựa chọn và hệ quả                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mã tài khoản cho "hàng đã nhận chưa có hoá đơn" (SRBNB), PPV, chi phí tính vào giá kho | Chung với Kho (kho mục 11.4); chỉ cần khi làm phiếu nhập. Đơn mua không ghi sổ cái nên chưa cần. Tài khoản 33882 hiện là "Tài khoản tạm đầu kỳ" nên tránh dùng.                                                                                    |
| Cổng nhà cung cấp                                                                      | RFQ của ERPNext mời nhà cung cấp trả lời qua cổng (người dùng bên ngoài). erp2 chưa có người dùng ngoài. Hạ tầng thiếu: hoặc làm cổng, hoặc người mua nhập giá hộ bằng nút "Báo giá nhà cung cấp" (ERPNext cũng có đường này, `rfq/mapper.py:17`). |
| Bảng quy đổi đơn vị                                                                    | Hạ tầng thiếu (kho mục 11.1). Đơn mua và báo giá có `uom`, `conversion_factor`, `stock_qty`; cần bảng này trước bước 2.                                                                                                                            |
| Luật phân quyền duyệt theo giá trị đơn                                                 | ERPNext chỉ kiểm khi khai luật (Authorization Rule). erp2 có luồng duyệt riêng (`approval.md`) nhưng chưa có luật theo ngưỡng. Cần nói có giữ hình thức ERPNext (khai luật) hay nối luồng duyệt của erp2.                                          |
| Thứ tự làm                                                                             | Gợi ý ở [mục 7.3](#73-thứ-tự-làm-theo-đường-phụ-thuộc-chung-với-kho).                                                                                                                                                                              |

Các chỗ còn lại **theo ERPNext, không cần hỏi lại**: chuỗi phiếu và "Tạo →", cập nhật số đi ngược, biên vượt, giữ nguyên giá, giá mua gần
nhất, đơn mua tạm dừng và đóng, cập nhật mặt hàng sau duyệt, đơn mua khung, giữ nhà cung cấp, điểm đánh giá, ngân sách ở yêu
cầu vật tư và đơn mua. Thông tư 99/2025 không đụng tới luồng đơn mua (đơn mua không ghi sổ cái).

---

## 8. Chỗ chưa chắc

Đã kiểm bằng đọc mã và đọc dữ liệu demo ngày 2026-12-04. Còn lại:

- **Không đọc được trên demo (tài khoản demo thiếu quyền 403):** `Item Price`, `Item Supplier`, `Item Default`, `Supplier Scorecard`,
  `Authorization Rule`, các cờ mua/bán của bảng giá. Mô tả các phần này **chỉ dựa vào mã**; không biết demo có khai luật duyệt,
  điểm đánh giá hay giá theo nhà cung cấp hay không. Giá mua nhà cung cấp trên 12 đơn demo đều có sẵn trong dòng đơn, nên
  không dựa được vào bảng giá để kiểm cách chọn giá.
- **Chuỗi báo giá, đơn mua khung, tạm dừng, đóng, cập nhật mặt hàng, trả trước theo đơn mua, nhận hàng lỗi, trả hàng nhà cung cấp,
  giữ nhà cung cấp, điểm đánh giá, luật duyệt:** demo không có dữ liệu (0 phiếu hoặc 0 cờ). Chỉ dựa vào mã và bộ test, **chưa thấy
  chạy thật**.
- **Ô "biên đặt vượt theo mặt hàng"**: `purchase_order.py:176-181` khai `item_allowance_field = "over_order_allowance"` nhưng không thấy ô này
  trong `item.json` hay `item.py`; hiểu là chỉ biên chung của Cài đặt mua hàng chạy. Chưa chạy để xác nhận.
- **Huỷ đơn mua có phiếu nhập hay hoá đơn đã duyệt bị Frappe chặn:** suy ra từ `ignore_linked_doctypes` của `purchase_order.py:476-481` (chỉ bỏ sổ cái và
  đối trừ), không có test riêng ở máy này. Tương tự cho huỷ yêu cầu vật tư có đơn mua.
- **Gia công:** chỉ đọc mức tổng quan; chưa đọc `subcontracting_receipt.py` (1.000 dòng), tính nguyên liệu tiêu thụ, lùi nguyên liệu, `subcontracted_qty`. Số
  nhận của đơn mua gia công không chạy theo phiếu nhận gia công là suy từ một đơn demo và từ mã; chưa kiểm.
- **Số "trả hàng" trong `per_received`:** công thức không trừ `returned_qty`; chưa kiểm bằng test trả hàng thật.
- **Cổng nhà cung cấp, thư RFQ:** đọc mã gửi, tạo người dùng cổng, liên kết; không chạy, vì không được gửi thư hay tạo người dùng.
- **Số liệu phân bố nhóm nhà cung cấp**: lấy từ danh sách nhà cung cấp; nhóm "Nông hộ - Hợp tác xã" 32 là mặc định hiện tại, chưa kiểm
  nếu có nhà cung cấp nào đổi nhóm.
- **Báo cáo kế toán dòng 798** cần sửa theo [mục 4.7](#47-ngân-sách-chặn-ở-yêu-cầu-vật-tư-và-đơn-mua); báo cáo này không sửa tệp đó.
- Mọi đọc trên demo đều chỉ đọc. Không có dữ liệu nào bị tạo, sửa, duyệt hay huỷ. Không chạy test ERPNext, không đụng container
  ERPNext.
