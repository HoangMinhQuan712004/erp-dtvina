# Phân hệ Kho của ERPNext: báo cáo tìm hiểu

Ngày 2026-11-27. **Kiểm lại ngày 2026-12-04:** đối chiếu từng khẳng định với mã nguồn hiện tại và demo, sửa các chỗ sai
(ghi `tệp:dòng`), bổ sung luồng từng phiếu, chốt kỳ kho, giá định mức, tồn đầu kỳ, chuyển kho hai bước, hoá đơn mua khác
giá, báo cáo; giải lại [mục 12](#12-chỗ-chưa-chắc); viết lại [mục 11](#11-đối-chiếu-với-erp2-và-các-điểm-cần-chủ-dự-án-chốt)
theo hiện trạng erp2.

Viết cho chủ dự án erp2 để hiểu ERPNext làm kho thế nào trước khi thiết kế Kho cho erp2. Đây là tài liệu tham khảo, không
phải bản thiết kế.

**Nguồn.** Mã nguồn ERPNext ở `/root/jobs/erpnext/erpnext` (chủ yếu `stock/`, `controllers/`, `accounts/` phần hoá đơn)
và bộ test đi kèm. Số dòng ghi `tệp:dòng` là của bản mã trên máy này ngày 2026-12-04 và có thể xê dịch ít dòng ở bản khác.
Đối chiếu thêm bằng dữ liệu thật trên máy ERPNext demo (localhost:8090), chỉ đọc. Chỗ nào chưa kiểm được ghi ở
[mục 12](#12-chỗ-chưa-chắc).

**Lưu ý về demo.** Máy demo chứa dữ liệu của **Công ty Cổ phần Cà phê Mộc Lam**: nhà máy rang xay ở Buôn Ma Thuột, kho
phân phối và chuỗi quán. Mọi ví dụ trong báo cáo này lấy từ dữ liệu cà phê hiện tại. Số liệu ngày 2026-12-04: 136 mặt hàng
(104 có theo dõi tồn, 69 có lô, 0 serial; 8 mẫu và 48 biến thể), **17 kho** (13 kho lá, 4 kho nhóm), 223 bảng tồn,
5.179 dòng sổ kho (3.940 từ phiếu kho, 1.028 phiếu giao, 156 kiểm kê, 35 hoá đơn mua, 17 phiếu nhập, 3 nhập gia công), 573
phiếu kho, 11 phiếu nhập, 319 phiếu giao, 94 hoá đơn mua (33 có cập nhật kho), 383 hoá đơn bán (không cái nào cập nhật
kho), 2.880 gói lô/serial, 387 lô.

---

## 0. Tóm tắt

Kho của ERPNext có năm phần, phần sau dựa trên phần trước:

1. **Khai báo:** mặt hàng, kho, đơn vị tính, lô, số serial, cùng các tài khoản kế toán gắn với chúng.
2. **Phiếu:** nhập mua, giao hàng, phiếu kho (xuất dùng, chuyển kho, sản xuất…), kiểm kê, phân bổ chi phí mua, trả hàng.
3. **Sổ kho:** mỗi lần hàng vào hay ra một kho là một dòng sổ. Dòng sổ mang số tồn và giá trị tồn sau giao dịch. Kèm
   theo là một bảng tồn nhanh cho từng cặp mặt hàng–kho, có cả số đã đặt mua, đã giữ cho đơn bán và tồn dự kiến.
4. **Giá vốn:** FIFO, bình quân gia quyền sau mỗi lần nhập, LIFO hoặc giá định mức. Ghi lùi ngày thì máy chạy nền tính
   lại mọi dòng sổ phía sau.
5. **Kế toán:** mỗi dòng sổ kho mang "chênh lệch giá trị". Máy ghi đúng số đó vào sổ cái: một vế là tài khoản của kho,
   vế kia tuỳ loại phiếu. Nhờ vậy giá trị kho và sổ cái luôn khớp.

Ba điểm phải biết ngay:

- **Phần khó nhất là ghi lùi ngày.** Số tồn và giá vốn của mỗi dòng phụ thuộc mọi dòng trước nó, nên chèn một phiếu vào
  quá khứ làm sai mọi dòng sau. ERPNext giải bằng một việc chạy nền tính lại cả sổ kho lẫn sổ cái, cùng nhiều lớp khoá.
- **Hai chỗ không khớp với Việt Nam:** ERPNext không có **bình quân gia quyền cuối kỳ** (cả tháng một giá), và có LIFO mà
  Thông tư 200 không cho dùng.
- **Sổ kho là nguồn của kế toán kho, không ngược lại.** Cuối kỳ, phiếu kết chuyển (Period Closing Voucher) chỉ được
  xác nhận khi số dư các tài khoản kho khớp giá trị kho và đã có phiếu chốt kỳ kho hoàn thành ([mục 5.3](#53-chốt-kỳ-kho-stock-closing-entry)).

---

## 1. Bức tranh chung

```text
Khai báo                Phiếu (người dùng lập)            Máy tự ghi
─────────               ──────────────────────            ──────────
Mặt hàng   ─┐           Đơn mua → Phiếu nhập mua ─┐
Kho        ─┤           Đơn bán → Phiếu giao hàng ─┤
Đơn vị tính ┼──────▶    Phiếu kho (xuất/chuyển/SX) ─┼──▶  Sổ kho ──▶ Bảng tồn
Lô / serial ┤           Kiểm kê, Trả hàng          ─┤        │
Tài khoản  ─┘           Phân bổ chi phí mua        ─┘        └──▶ Sổ cái kế toán
```

Đơn mua và đơn bán **không** làm đổi tồn thực. Chúng chỉ đổi các con số "đã đặt mua" và "đã giữ cho đơn bán" trong
bảng tồn. Tồn thực chỉ đổi khi có phiếu nhập, phiếu giao, phiếu kho, kiểm kê, hoặc hoá đơn có đánh dấu "cập nhật kho".

Thứ tự trên mọi phiếu kho khi xác nhận (Submit) là cố định: **ghi sổ kho, rồi ghi sổ cái, rồi (nếu có dòng sau) tạo việc
tính lại.** Ví dụ phiếu giao `delivery_note.py:542`, phiếu kho `stock_entry.py:416`: `update_stock_ledger` →
`make_gl_entries` → `repost_future_sle_and_gle`.

---

## 2. Khai báo

### 2.1 Mặt hàng

Mã mặt hàng chính là khoá (`item_code`). Cài đặt kho quyết định mã do người dùng gõ hay theo bộ đánh số. Các trường
xếp theo khối:

**Nhận diện**

- Mã, tên, nhóm hàng, đơn vị tính gốc, thương hiệu, ảnh, mô tả.
- **Ngừng dùng (`disabled`)** và **ngày hết vòng đời (`end_of_life`, mặc định 2099-12-31):** quá ngày đó thì mặt hàng
  không dùng được trong giao dịch nào (`item.py:1491`).

**Kho**

- **Có theo dõi tồn (`is_stock_item`):** tắt là hàng dịch vụ hoặc chi phí. Sổ kho từ chối dòng của mặt hàng không theo
  dõi tồn.
- **Phương pháp giá vốn:** để trống thì lấy theo công ty (xem [mục 4](#4-giá-vốn)).
- **Tồn đầu kỳ và giá vốn đầu kỳ (`opening_stock`, `valuation_rate`):** chỉ nhập được lúc tạo mặt hàng, xem
  [mục 7.4](#74-kiểm-kê-stock-reconciliation-và-nhập-tồn-đầu-kỳ).
- **Cho phép tồn âm riêng mặt hàng này.**
- **Số ngày sử dụng (`shelf_life_in_days`):** dùng để tính hạn dùng của lô.
- **Thời hạn bảo hành (`warranty_period`):** ghi hạn bảo hành cho từng số serial lúc giao.
- **Trọng lượng một đơn vị:** chứng từ lấy sang để cộng tổng trọng lượng.

**Lô và serial:** có lô, tự tạo lô, bộ đánh số lô, có hạn dùng, giữ mẫu, có số serial, bộ đánh số serial, tính giá theo
từng serial. Chi tiết ở [mục 2.6](#26-lô-và-số-serial).

**Tồn tối thiểu**

- **Bảng mức đặt hàng lại theo kho:** gồm kho, mức tồn, số lượng đặt, loại yêu cầu. Hằng ngày máy tự tạo yêu cầu vật tư
  khi tồn dự kiến xuống dưới mức, với điều kiện cài đặt kho bật tự đặt hàng lại (`reorder_item.py:14-70`).
- **Số ngày chờ hàng:** cộng vào ngày cần hàng của yêu cầu tự tạo.
- **Tồn an toàn:** chỉ dùng trong kế hoạch sản xuất.
- **Số lượng đặt tối thiểu:** đơn mua đặt ít hơn mức này bị chặn.

**Mua**

- Cho phép mua, đơn vị mua mặc định.
- Hàng khách cấp: không mua được, không có giá vốn.
- Nhà cung cấp giao thẳng cho khách (drop-ship): dòng đó không trừ kho.
- Mã hàng của nhà cung cấp, xuất xứ, mã HS hải quan.
- **Bắt buộc kiểm tra chất lượng trước khi nhận.**
- **% nhận vượt đơn:** để trống thì lấy theo cài đặt kho.
- **% lập hoá đơn vượt đơn:** để trống thì lấy theo cài đặt kế toán.

**Bán**

- Cho phép bán, đơn vị bán mặc định.
- **Chiết khấu tối đa:** chặn cả dòng bán lẫn quy tắc giá vượt mức này.
- **Bắt buộc kiểm tra chất lượng trước khi giao.**
- Mã hàng của khách.
- **Giá bán chuẩn:** lúc tạo mặt hàng, máy ghi giá này vào bảng giá bán mặc định.

**Kế toán**

- Doanh thu nhận trước, chi phí trả trước (kèm số tháng phân bổ).
- **Bảng thuế theo mặt hàng.**
- **Đánh dấu tài sản cố định:** khi đó mặt hàng bắt buộc không theo dõi tồn.

**Khác:** mã vạch (không được trùng giữa các mặt hàng), cho phép hàng thay thế, giới hạn công ty được dùng.

**Các trường bị khoá sau khi đã có giao dịch.** _Sửa so với bản cũ._ Hàm `cant_change` (`item.py:1248-1290`) chỉ khoá bốn
trường: **có theo dõi tồn, có serial, có lô, phương pháp giá vốn**, và chỉ khi đã có chứng từ đã xác nhận liên quan đến mặt
hàng (`_get_linked_submitted_documents`, `item.py:1355`). Các điểm khác:

- Phương pháp giá vốn **đổi được giữa FIFO, bình quân gia quyền và LIFO**; không đổi vào hoặc ra khỏi giá định mức khi
  đã có dòng sổ kho (`item.py:~1225`). Bản cũ viết "chỉ đổi từ FIFO sang bình quân" là sai.
- Biến thể và thuộc tính khoá ở chỗ khác: mặt hàng mẫu đã có biến thể có tồn thì không đổi được (`item.py:1094`
  `validate_stock_exists_for_template_item`). "Hàng khách cấp" không nằm trong danh sách khoá.
- Đơn vị tính gốc không đổi được khi đã có bảng tồn (`check_stock_uom_with_bin`, `item.py:1628`).
- Tắt tính giá theo serial thì máy ép phương pháp về bình quân (`item.py:1308`).

### 2.2 Biến thể

Một **mặt hàng mẫu** (bật `has_variants`) khai bộ thuộc tính, ví dụ "Dạng: Hạt/Bột" và "Trọng lượng: 250g/500g/1kg".
Mặt hàng mẫu không có tồn kho. Mỗi tổ hợp thuộc tính là một mặt hàng thật:

- mã tự sinh theo dạng `{mã mẫu}-{viết tắt}` (`item_variant.py:572`);
- mô tả ghép từ mô tả mẫu và các thuộc tính;
- máy chặn tạo hai biến thể trùng bộ thuộc tính.

Biến thể kế thừa từ mẫu những trường có trong danh sách của cài đặt biến thể. Sửa mẫu thì máy đẩy thay đổi xuống các
biến thể, chạy nền khi có hơn 30 biến thể.

Demo có 8 mặt hàng mẫu và 48 biến thể, ví dụ `TP-HN-B-500g` là cà phê Hạt Ngon, dạng bột, gói 500g.

### 2.3 Mặc định theo công ty và thứ tự tra

Mỗi mặt hàng có một **bảng mặc định theo công ty** (Item Default), mỗi công ty một dòng:

- **chung:** kho mặc định, bảng giá mặc định, tài khoản kho (chỉ dùng khi công ty bật "tài khoản kho theo mặt hàng");
- **mua:** nhà cung cấp mặc định, trung tâm chi phí mua, tài khoản chi phí, tài khoản chênh lệch giá mua (PPV), tài khoản
  chênh lệch sản xuất, tài khoản ghi tạm;
- **bán:** trung tâm chi phí bán, tài khoản doanh thu, tài khoản giá vốn (`default_cogs_account`).

Nhóm hàng và thương hiệu có bảng giống hệt.

Khi lập phiếu, máy tra mặc định theo thứ tự **mặt hàng → nhóm hàng → thương hiệu → công ty** (`get_item_details.py:514`).
Hai điểm dễ nhầm:

- **Nhóm hàng chỉ xét nhóm trực tiếp, không leo lên nhóm cha** (`item_group.py:89`).
- **Thuế thì có leo:** máy thử thuế của mặt hàng trước, rồi lần lượt nhóm hàng và các nhóm cha
  (`get_item_details.py:945`).

**Tài khoản giá vốn của dòng phiếu giao.** _Sửa so với bản cũ._ Thứ tự là `default_cogs_account` của mặt hàng → của nhóm →
của thương hiệu → `default_expense_account` của công ty (`get_item_details.py:1118 get_default_expense_account`). Trường
`expense_account` của Item Default **không** nằm trong chuỗi này.

Mặt hàng mới chưa có dòng mặc định thì lúc lưu, máy chép dòng từ nhóm hàng sang.

### 2.4 Kho

**Cấu trúc**

- Kho xếp thành **cây**. Kho nhóm chỉ để gom, không dùng được trong giao dịch.
- Tên kho tự gắn đuôi viết tắt công ty, ví dụ "Kho cà phê nhân - MLC".
- **Không đổi tên và không gộp được kho** (JSON của Warehouse không bật `allow_rename`).

**Tài khoản kho.** Chỉ dùng khi công ty bật kế toán kho thường xuyên (perpetual inventory). Máy tìm theo thứ tự
(`stock/__init__.py:64-100 get_warehouse_account`):

1. tài khoản của chính kho;
2. tài khoản của kho tổ tiên gần nhất có tài khoản (tìm theo khoảng `lft`/`rgt` của cây);
3. tài khoản kho mặc định của công ty (`default_inventory_account`);
4. tài khoản loại "Tồn kho" duy nhất của công ty.

Không tìm được thì báo lỗi. Tài khoản của kho phải loại Stock và không phải tài khoản nhóm (`warehouse.py:169`). Đổi tài
khoản của một kho đã có sổ thì máy chỉ cảnh báo, không chặn (`warehouse.py:244`).

**Các loại kho đặc biệt**

- **Kho đi đường (loại "Transit"):** chứa hàng đang chuyển giữa hai nơi.
- **Kho hàng lỗi (`is_rejected_warehouse`):** chứa hàng bị từ chối lúc nhận. Phiếu soạn hàng bỏ qua kho này.
- **Kho gắn khách hàng:** chỉ dùng cho hàng khách gửi gia công.

**Ngừng dùng và xoá**

- Ngừng dùng kho chỉ được khi mọi bảng tồn của kho bằng 0 (`warehouse.py:100`).
- Xoá kho bị chặn khi còn bất kỳ con số tồn nào, còn dòng sổ kho, hoặc còn kho con (`warehouse.py:213`).
- Đổi kho thường thành kho nhóm bị chặn khi kho đã có sổ, có tồn, hoặc đang là kho mặc định của mặt hàng
  (`warehouse.py:145`).

Cây kho trên demo (mỗi kho lá gắn một tài khoản theo Thông tư 200):

```text
Tất cả Kho
├── Nhà máy Buôn Ma Thuột
│   ├── Kho cà phê nhân ............ 1521 Nguyên liệu – cà phê nhân
│   ├── Kho bao bì vật tư .......... 1522 Bao bì, vật tư sản xuất
│   ├── Kho rang mộc ............... 154  Chi phí SXKD dở dang
│   ├── Kho sản xuất dở dang ....... 154
│   ├── Kho thành phẩm nhà máy ..... 155  Sản phẩm
│   └── Kho phế liệu ............... 1528 Phế liệu thu hồi
├── Kho phân phối
│   ├── Kho hàng hóa TP.HCM ........ 156  Hàng hóa
│   ├── Kho trung chuyển Hà Nội .... 155
│   ├── Hàng đi đường (Transit) .... 151  Hàng mua đang đi đường
│   └── Kho gia công ngoài ......... 154
└── Chuỗi quán
    ├── Kho quán Quận 1 ............ 1523 Nguyên liệu pha chế tại quán
    ├── Kho quán Thủ Đức ........... 1523
    └── Kho quán Hoàn Kiếm ......... 1523
```

(13 kho lá + 4 kho nhóm = 17 kho. Bản cũ ghi 19 là sai.)

### 2.5 Đơn vị tính và quy đổi

**Danh mục đơn vị tính.** Mỗi đơn vị có tên, ký hiệu, nhóm đơn vị (khối lượng, thể tích…) và cờ **phải là số nguyên**.
Bật cờ này thì phiếu nhập số lẻ bị từ chối (`transaction_base.py:638`).

**Hai lớp quy đổi**

- **Bảng quy đổi chung** giữa hai đơn vị cùng nhóm, ví dụ 1 kg = 1.000 g.
- **Bảng quy đổi trên từng mặt hàng**, ví dụ 1 thùng = 24 gói. Dòng của đơn vị gốc luôn có hệ số 1. Hệ số để trống thì
  máy tự dò từ bảng chung, kể cả tra ngược hoặc qua một đơn vị trung gian.

**Quy tắc vàng: sổ kho, bảng tồn và mọi báo cáo kho chỉ tính bằng đơn vị gốc.** Phiếu ghi đơn vị khác thì máy tính
`số lượng theo đơn vị gốc = số lượng × hệ số` trước khi ghi sổ. Giá vốn cũng tính cho mỗi đơn vị gốc.

Các báo cáo có tuỳ chọn hiển thị lại theo một đơn vị khác. Cài đặt kho có `allow_uom_with_conversion_rate_defined_in_item`
(chỉ chọn những đơn vị đã khai trên mặt hàng) và ba cài đặt cho gõ thẳng số lượng theo đơn vị gốc trên phiếu bán, mua, kho.

### 2.6 Lô và số serial

**Lô**

- Mỗi lô có mã, mặt hàng, ngày sản xuất, **hạn dùng** (ngày sản xuất + số ngày sử dụng), nhà cung cấp, số lượng còn.
- Mã lô tự sinh theo bộ đánh số của mặt hàng (demo dùng dạng `TP-GD-H-1kg-.YY.MM.-.###`), rồi tới bộ chung trong cài
  đặt kho.
- Lô tách được thành nhiều lô.

**Số serial**

- Mỗi cái hàng có một mã riêng.
- Trạng thái serial do sổ kho tự đổi (`serial_batch_bundle.py:40-100`): **Đang có** (Active, còn trong kho), **Không còn**
  (Inactive: nhập mua đã huỷ, trả nhà cung cấp…), **Đã giao** (Delivered), **Đã dùng** (Consumed).
- Khi giao, máy tự ghi hạn bảo hành (`serial_batch_bundle.py:537`).
- Người dùng không sửa tay được kho hay trạng thái của serial.

**Gói lô/serial (Serial and Batch Bundle, SBB).** Mỗi dòng phiếu có lô hoặc serial kèm một gói ghi rõ lấy hay nhập lô
nào, bao nhiêu.

- Gói có `type_of_transaction`: Inward (nhập), Outward (xuất), Maintenance, Asset Repair; các dòng của gói là Serial and
  Batch Entry (mã serial hoặc lô, số lượng, kho).
- Gói được ghi cùng sổ kho: dòng sổ trỏ tới gói, và giá trị dòng sổ là tổng giá trị các dòng của gói.
- Lúc xuất, máy tự chọn lô theo nhập trước, nhập sau, hoặc hạn gần trước (demo chọn FEFO,
  `pick_serial_and_batch_based_on`). Lô đã hết hạn bị loại.
- Trả hàng phải trả đúng lô hoặc serial của phiếu gốc.
- Công tắc tổng `enable_serial_and_batch_no_for_item` trong cài đặt kho bật hoặc tắt cả tính năng lô và serial (demo
  bật). `use_serial_batch_fields` cho nhập lô/serial ngay trên dòng phiếu thay vì mở hộp thoại gói (demo bật).

Demo: 69/136 mặt hàng quản lý theo lô có hạn dùng (365 ngày, riêng cà phê nhân 720 ngày), không mặt hàng nào có serial.
Ví dụ phiếu giao `MAT-DN-2026-00319` lấy 12 gói từ lô tạo trước và 36 gói từ lô tạo sau, đúng kiểu nhập trước xuất trước.

### 2.7 Chiều tồn kho (Inventory Dimension)

Dùng để theo dõi tồn theo thêm một chiều ngoài mặt hàng và kho, ví dụ dự án, kệ, chủ sở hữu hàng, mà không phải lập kho
giả.

- Doctype khai: tên chiều, loại chứng từ nguồn (hoặc áp cho mọi chứng từ), loại giao dịch (nhập hoặc xuất), bắt buộc hay
  không, `validate_negative_stock`.
- Khai xong, máy tự thêm trường đó vào các phiếu kho và vào dòng sổ kho; chiều thành một phần của khoá bảng tồn.
- Có thể chặn tồn âm riêng theo từng giá trị của chiều (`stock_ledger_entry.py:116`).
- Phiếu chốt kỳ kho cũng lưu số dư theo khoá chiều.

Demo không dùng (0 chiều).

---

## 3. Sổ kho và bảng tồn

### 3.1 Sổ kho (Stock Ledger Entry)

**Mỗi dòng sổ gồm:**

- mặt hàng, kho, ngày giờ ghi sổ, phiếu gốc và dòng của phiếu gốc;
- số lượng thay đổi theo đơn vị gốc (dương là nhập, âm là xuất);
- giá nhập (với dòng nhập), giá xuất chỉ định (với trả hàng mua, chuyển kho);
- **ba con số máy tự tính:** tồn sau giao dịch, giá vốn một đơn vị sau giao dịch, tổng giá trị tồn sau giao dịch;
- **chênh lệch giá trị:** giá trị tồn sau trừ giá trị tồn trước. Đây là con số duy nhất đi sang sổ cái kế toán;
- **hàng đợi giá (`stock_queue`):** chỉ có với FIFO và LIFO.

**Thứ tự.** Sổ được xếp theo từng cặp mặt hàng–kho, theo ngày giờ ghi sổ; trùng giờ thì theo thời điểm tạo. Vì mỗi dòng
mang số tồn và giá trị chạy, **thêm, huỷ hay sửa một dòng ở giữa làm đổi mọi dòng sau nó.**

**Kiểm kê ghi khác.** _Sửa so với bản cũ._ Phiếu kiểm kê ghi dòng có số lượng thay đổi bằng 0 và "tồn sau giao dịch" bằng
đúng số đếm (`stock_reconciliation.py:1165 get_sle_for_items`): nó **khẳng định số dư**. Chênh lệch giá trị trên dòng sổ
là giá trị mới trừ giá trị trước. Bản cũ viết "ghi phần chênh chứ không ghi số tuyệt đối" là diễn đạt sai: phiếu ghi số
tuyệt đối, phần chênh là kết quả tính ra.

**Huỷ phiếu** (`stock_ledger.py:232 make_sl_entries`):

1. Đánh dấu "đã huỷ" (`is_cancelled`) mọi dòng gốc.
2. Ghi thêm dòng đảo dấu `actual_qty`, cũng mang dấu "đã huỷ".
3. Mọi phép tính số dư bỏ qua cả hai loại dòng này; chúng chỉ còn để tra vết.
4. Số lượng các dòng sau được dịch lại ngay. Giá vốn các dòng sau để việc chạy nền tính lại ([mục 5](#5-ghi-lùi-ngày-tính-lại-và-khoá-sổ)).

Dòng sổ không bao giờ bị sửa tay.

### 3.2 Bảng tồn nhanh (Bin)

Mỗi cặp mặt hàng–kho có một dòng giữ sẵn:

| Con số                     | Nghĩa                                                       | Ai làm đổi                  |
| -------------------------- | ----------------------------------------------------------- | --------------------------- |
| Tồn thực                   | Đang có trong kho, lấy từ dòng sổ cuối                      | Mọi phiếu có ghi sổ kho     |
| Đã đặt mua                 | Đơn mua còn chờ nhận (theo đơn vị gốc)                      | Đơn mua, phiếu nhập         |
| Đã yêu cầu                 | Yêu cầu vật tư chưa thành đơn                               | Yêu cầu vật tư              |
| Kế hoạch sản xuất          | Lệnh sản xuất chưa làm xong                                 | Lệnh sản xuất               |
| Giữ cho đơn bán            | Đơn bán chưa giao                                           | Đơn bán, phiếu giao         |
| Giữ cho sản xuất, gia công | Nguyên liệu đã dành cho lệnh                                | Lệnh sản xuất, đơn gia công |
| Giữ cho kế hoạch sản xuất  | Nguyên liệu đã dành cho kế hoạch sản xuất                   | Kế hoạch sản xuất           |
| Đã giữ thật (`reserved_stock`) | Tổng các phiếu giữ hàng thật còn hiệu lực ([mục 7.9](#79-giữ-hàng-thật-stock-reservation-entry)) | Phiếu giữ hàng |

**Tồn dự kiến = tồn thực + đã đặt mua + đã yêu cầu + kế hoạch sản xuất − giữ cho đơn bán − giữ cho sản xuất − giữ cho
gia công − giữ cho kế hoạch sản xuất** (`bin.py:104-114`). _Sửa so với bản cũ:_ thiếu số hạng "giữ cho kế hoạch sản xuất"
(`reserved_qty_for_production_plan`). Con số "đã giữ thật" **không** nằm trong công thức này mà chỉ dùng ở phép chặn tồn
âm ([mục 4.6](#46-tồn-âm)). Báo cáo tồn dự kiến còn trừ thêm hàng giữ cho bán lẻ tại quầy.

Bảng tồn không cộng dồn mà mỗi lần được **tính lại** từ các chứng từ còn mở. Vì thế lệch thì sửa được bằng cách tính lại.

Ví dụ demo, mặt hàng `HH-PHIN-INOX`: tồn thực 3, giữ cho đơn bán 324, tồn dự kiến −321. Đơn bán đã nhận nhiều hơn số
đang có. Đây chính là chỗ phòng mua phải nhìn để đặt hàng.

---

## 4. Giá vốn

### 4.1 Chọn phương pháp

Máy lấy phương pháp ghi trên mặt hàng. Để trống thì lấy của **công ty**, và chỉ khi không biết công ty mới lấy cài đặt
kho (`stock/utils.py:519-529 get_valuation_method`). Demo: cài đặt kho ghi bình quân gia quyền sau mỗi lần nhập, nhưng
công ty ghi FIFO, nên mọi mặt hàng không khai riêng thực tế chạy FIFO.

Phương pháp ở cấp công ty chỉ chọn được FIFO, bình quân sau mỗi lần nhập hoặc LIFO (`company.json`). **Giá định mức chỉ
đặt được trên từng mặt hàng.**

Bốn phương pháp:

- **Nhập trước xuất trước (FIFO):** máy giữ một hàng đợi `[số lượng, giá]` (`valuation.py`). Nhập thì thêm vào cuối hàng
  đợi; nếu cùng giá với lớp **cuối cùng** thì cộng dồn. Xuất thì lấy dần từ đầu hàng đợi. Khi dòng xuất có giá xuất chỉ
  định (`outgoing_rate > 0`, ví dụ chuyển kho hoặc trả hàng mua) thì máy tìm lớp có đúng giá đó trước; không thấy mới lấy
  từ đầu. _Sửa so với bản cũ:_ bản cũ nói chỉ trả hàng mua mới tìm theo giá, thực tế mọi dòng xuất có giá chỉ định đều
  tìm theo giá.
- **Bình quân gia quyền sau mỗi lần nhập** (ERPNext gọi là Moving Average, dịch máy thành "bình quân di động"): nhập thì
  giá mới = (tồn trước × giá trước + số nhập × giá nhập) / tồn mới; tồn trước ≤ 0 thì giá mới bằng giá nhập
  (`stock_ledger.py:2131 get_moving_average_values`). Xuất thường giữ nguyên giá, nhưng dòng xuất có giá xuất chỉ định
  cũng làm giá đổi, nên "xuất giữ nguyên giá" chỉ đúng trong đa số trường hợp.
- **Nhập sau xuất trước (LIFO):** như FIFO nhưng lấy từ cuối hàng đợi; chỉ chọn lớp theo giá khi trả hàng mua. Thông tư
  200 không cho dùng.
- **Giá định mức (Standard Cost):** xem [mục 4.7](#47-giá-định-mức-standard-cost).

Tồn âm với FIFO giữ một lớp âm; nhập bù thì lấp lớp âm trước.

**Không có bình quân gia quyền cuối kỳ** (cả tháng tính một giá, cuối tháng mới chốt). Chuẩn mực kế toán Việt Nam số 02
cho tính bình quân gia quyền theo hai cách: theo thời kỳ, hoặc mỗi khi nhập một lô hàng về. ERPNext chỉ có cách thứ hai.

### 4.2 Ví dụ thật: nguyên liệu RM-EXCELSA ở Kho rang mộc (FIFO)

Đây là các dòng sổ kho thật trên demo, đã đọc lại qua API ngày 2026-12-04 và khớp bản cũ:

| Phiếu                   | Thay đổi                           | Tồn sau | Hàng đợi sau                      | Chênh lệch giá trị |
| ----------------------- | ---------------------------------- | ------- | --------------------------------- | ------------------ |
| MAT-RECO-2026-00001     | kiểm kê đầu kỳ                     | 170     | [170 @ 126.439]                   | +21.494.630        |
| MAT-STE-2026-00009      | xuất 7,2                           | 162,8   | [162,8 @ 126.439]                 | −910.361           |
| MAT-STE-2026-00024      | nhập 500 @ 125.972                 | 662,8   | [162,8 @ 126.439] [500 @ 125.972] | +62.986.000        |
| MAT-STE-2026-00026      | xuất 36                            | 626,8   | [126,8 @ 126.439] [500 @ 125.972] | −4.551.804         |
| STE-00027, 00042, 00043 | xuất 10,8 + 43,2 + 14,4            | 558,4   | [58,4 @ 126.439] [500 @ 125.972]  | −8.648.428         |
| MAT-STE-2026-00066      | chuyển 220 sang Kho gia công ngoài | 338,4   | [338,4 @ 125.972]                 | −27.741.113        |
| MAT-STE-2026-00067      | nhập 300 @ 125.972                 | 638,4   | [638,4 @ 125.972]                 | +37.791.600        |

Đọc bảng như sau:

- 36 kg xuất ở phiếu STE-26 lấy hết từ lớp cũ nhất: 36 × 126.439 = 4.551.804.
- 220 kg chuyển đi ở phiếu STE-66 lấy 58,4 kg còn lại của lớp cũ, rồi 161,6 kg của lớp mới:
  58,4 × 126.439 + 161,6 × 125.972 = 27.741.112,8, khớp đúng số trên dòng sổ.
- Cũng phiếu STE-66 ghi một dòng sổ thứ hai ở Kho gia công ngoài: nhập 220 kg, giá trị +27.741.112,8, tức giá
  126.095,97/kg. Kho đích nhận đúng giá trị kho nguồn xuất ra. Bút toán: chuyển bao bì 154 / 1522 = 4.800.000 (phiếu này
  chạm hai tài khoản kho khác nhau).
- STE-67 nhập cùng giá 125.972 với lớp đang có, nên máy cộng dồn vào lớp đó chứ không thêm lớp mới.
- Cột "giá vốn một đơn vị" trên dòng sổ chỉ là giá trị tồn chia số tồn (126.086,71 sau STE-24). Giá xuất thật lấy từ
  hàng đợi.

### 4.3 Giá nhập lấy ở đâu

- **Mua hàng:** (thành tiền thuần + thuế không được khấu trừ + phí phân bổ + chênh lệch theo hoá đơn) / số lượng theo đơn
  vị gốc (`buying_controller.py:735-800`): `(base_net_amount + item_tax_amount + landed_cost_voucher_amount +
  amount_difference_with_purchase_invoice) / stock_qty`.
- **Chuyển kho:** kho đích nhận đúng giá trị kho nguồn xuất ra, cộng chi phí thêm nếu có. Đổi giá ở kho nguồn thì giá ở
  kho đích đổi theo.
- **Sản xuất, đóng gói lại:** thành phẩm nhận đúng giá trị nguyên liệu tiêu hao, cộng chi phí thêm.
- **Kiểm kê:** giá nhập tay trên phiếu.

### 4.4 Trả hàng

Hàm tìm giá trả là `get_rate_for_return` (`sales_and_purchase_return.py:938`):

- **Trả hàng mua** (có phiếu gốc): hàng xuất ra đúng `incoming_rate` của dòng sổ gốc. Với FIFO, máy tìm đúng lớp có giá đó.
- **Trả hàng bán** (có phiếu gốc): hàng nhập lại kho đúng giá vốn lúc bán, tức |chênh lệch giá trị / số lượng| của dòng sổ
  gốc, không theo giá hiện tại.
- **Trả không ghi phiếu gốc:** lấy `incoming_rate` trên dòng, rồi giá theo phương pháp tại thời điểm trả, rồi giá trên
  dòng nếu không cho giá 0.
- **Lô đã hết hạn:** có cờ `set_zero_rate_for_expired_batch` cho giá 0.
- **Ngoại lệ:** mặt hàng bình quân gia quyền, không có lô hay serial thì trả ở giá bình quân hiện tại.

### 4.5 Lô và serial

- Lô bật "tính giá riêng theo lô" thì xuất theo giá bình quân của riêng lô đó. Không bật thì dùng chung giá của mặt hàng.
  Cài đặt kho có `do_not_use_batchwise_valuation` để tắt hẳn.
- Serial bật "tính giá theo serial" thì xuất đúng giá lúc serial đó được nhập.

Demo: hàng có lô không có hàng đợi; giá chạy kiểu bình quân. Ví dụ cà phê nhân NX-R-S18 sau khi nhập 2.826 kg giá
115.772 có giá bình quân 117.055,52.

### 4.6 Tồn âm

**Mặc định không cho tồn âm.** Phép kiểm (`stock_ledger.py:1660 validate_negative_stock`) tính
`tồn sau giao dịch − số đã giữ thật`; âm và vượt ngưỡng thì báo `NegativeStockError` với câu "cần thêm N đơn vị X ở kho W".
Máy kiểm cả về sau: chèn một phiếu xuất lùi ngày mà làm một thời điểm phía sau bị âm cũng bị chặn. Phép kiểm chỉ chạy khi
không bật cho phép tồn âm; `is_negative_stock_allowed` (`stock_ledger.py:3109`) xét cả cờ riêng của mặt hàng.

**Khi cho phép tồn âm** (cài đặt kho, hoặc riêng từng mặt hàng):

- Với FIFO, hàng đợi giữ một lớp âm. Lúc nhập bù, lớp âm được lấp trước.
- Giá dùng cho lúc âm (`stock_ledger.py:2625 get_valuation_rate`) lấy lần lượt: giá dòng sổ trước (nếu ≥ 0), giá vốn khai
  trên mặt hàng, giá bán chuẩn của mặt hàng, rồi giá mua trong bảng giá.
- Không có giá nào mà công ty bật kế toán kho và mặt hàng không cho giá 0 thì báo lỗi "thiếu giá vốn" (Valuation Rate Missing).

Cờ tồn âm toàn hệ thống và giữ hàng thật loại trừ nhau (`stock_settings.py:222-260`). Có thêm cờ riêng cho lô
(`allow_negative_stock_for_batch`).

Ví dụ trong bộ test ERPNext: nhập 10 giá 10, xuất 15 thì tồn −5 và giá trị −50. Nhập tiếp 15 giá 15 thì tồn 5 giá trị 75,
chênh lệch giá trị +175.

### 4.7 Giá định mức (Standard Cost)

**Khai báo.** Doctype Item Standard Cost (`item_standard_cost.py`) có mặt hàng, công ty, giá định mức (phải > 0), ngày hiệu
lực (mặc định hôm nay, không ở tương lai) và phiếu định giá lại sinh ra. Điều kiện:

- Mặt hàng phải theo dõi tồn và mang phương pháp "Standard Cost" (đặt trên Item).
- Ngày hiệu lực của bản sau phải lớn hơn bản trước. Bản đầu chỉ tạo được khi chưa có dòng sổ nào; các bản sau không được
  trước ngày dòng sổ cuối.
- Cấm tồn âm lúc xác nhận.

**Khi xác nhận:** máy tự tạo một phiếu kiểm kê định giá lại toàn bộ tồn theo giá mới, tại ngày hiệu lực. **Huỷ** chỉ được
khi chưa có giao dịch nào từ ngày hiệu lực.

**Cách tính** (`stock_ledger.py:1233 process_standard_cost`): giá là bản có ngày hiệu lực ≤ ngày phiếu (không có thì lỗi);
giá trị tồn = số lượng × giá; hàng đợi là `[[số lượng, giá]]`.

**Chặn ghi lùi** (`stock_ledger.py:100 validate_standard_cost_posting_date`): cấm ghi phiếu có ngày giờ trước ngày hiệu lực
của bản mới nhất ("Backdated Entry Not Allowed").

**Chênh lệch.** Phần chênh giữa giá thực và giá định mức đi vào:

- tài khoản chênh lệch giá mua (PPV): `purchase_price_variance_account` của mặt hàng, hoặc
  `default_purchase_price_variance_account` của công ty; thiếu cả hai thì lỗi. Áp cho nhập mua và nhập khác;
- tài khoản chênh lệch sản xuất (`default_manufacturing_variance_account`) cho phiếu sản xuất và đóng gói lại.

Demo không dùng (0 bản giá định mức; PPV và chênh lệch sản xuất để trống).

---

## 5. Ghi lùi ngày, tính lại và khoá sổ

### 5.1 Việc tính lại giá vốn (Repost Item Valuation)

**Khi nào máy tạo việc** (`stock_ledger_service.py:219 repost_future_sle_and_gle`). Huỷ phiếu thì luôn tạo. Xác nhận thì chỉ
tạo khi cùng cặp mặt hàng–kho đã có dòng sổ sau ngày giờ đó (hoặc `repost_required_for_queue`). Cài đặt
`item_based_reposting` (mặc định bật) tạo việc theo cặp mặt hàng–kho; tắt thì tạo một việc theo phiếu.

**Doctype** có `based_on` (theo phiếu, hoặc theo mặt hàng và kho), trạng thái (Queued, In Progress, Completed, Skipped,
Failed, Cancelled), `allow_negative_stock` (mặc định bật), `recalculate_valuation_rate`, `via_landed_cost_voucher`.

**Ngay lúc xác nhận**, máy chỉ tính đúng các dòng của chính phiếu đó và dịch số lượng các dòng sau. Giá vốn của các dòng
sau để việc chạy nền tính.

**Việc chạy nền làm:**

1. Duyệt lại từng dòng sổ kho của cặp mặt hàng–kho từ thời điểm bị chèn trở đi. Tính lại tồn, giá, giá trị, hàng đợi;
   khoá từng lô 500 dòng.
2. Lan sang các cặp phụ thuộc. Chuyển kho thì lan sang kho đích; sản xuất thì lan sang thành phẩm. Cứ thế lan tiếp.
3. Ghi lại giá mới vào dòng của các phiếu bị ảnh hưởng.
4. Cập nhật bảng tồn.
5. Nếu công ty bật kế toán kho: dựng lại bút toán của mọi phiếu bị ảnh hưởng, so với sổ cái; khác thì xoá đi ghi lại.
   Cài đặt `enable_separate_reposting_for_gl` cho tách phần sổ cái thành việc riêng.

**Lịch chạy** (`hooks.py` + `repost_item_valuation.py`):

- mỗi giờ: `repost_entries` xử lý tuần tự, trong khung giờ cấu hình;
- mỗi 15 phút: `run_parallel_reposting` khi bật `enable_parallel_reposting` (mặc định 4 việc song song);
- mỗi tuần: `repost_incorrect_valuation_entries` khi bật cờ tự quét chỗ lệch.

Lỗi tạm thời thì tự chạy lại; lỗi khác thì báo lỗi và gửi thư cho vai trò nhận báo lỗi. Tiến độ được lưu để chạy tiếp từ chỗ dừng.

**Trong lúc còn việc chưa xong,** mọi báo cáo kho hiện cảnh báo "đang tính lại giá vốn, số liệu có thể sai".

Ví dụ lan truyền trong bộ test (`test_stock_ledger_entry.py:116`):

- Kiểm kê ngày 10/4 ở kho A: 50 cái giá 100.
- Chuyển 10 cái sang kho B ngày 30/4, đóng gói lại ngày 5/5.
- Sau đó thêm một phiếu kiểm kê lùi về ngày 12/4 với giá 150.
- Kết quả: giá chuyển kho thành 150, giá bình quân ở kho B thành 175, thành phẩm thành 790.

### 5.2 Các lớp khoá

1. **Ngày khoá sổ kho (`stock_frozen_upto`) và khoá phiếu cũ hơn N ngày (`stock_frozen_upto_days`).** Phiếu có ngày
   ≤ mốc bị chặn, trừ vai trò `stock_auth_role` (`stock_ledger_entry.py:488 check_stock_frozen_date`).
2. **Vai trò được ghi lùi ngày (`role_allowed_to_create_edit_back_dated_transactions`).** Nếu có đặt, người khác vai trò
   đó không được tạo phiếu có ngày giờ sớm hơn dòng cuối của cặp mặt hàng–kho (`stock_ledger_entry.py:423`).
3. **Ngày khoá sổ kế toán của công ty.** Việc tính lại cũng không được chạm vào trước ngày này.
4. **Phiếu chốt kỳ kho (Stock Closing Entry):** xem [mục 5.3](#53-chốt-kỳ-kho-stock-closing-entry).
5. **Kiểm kê loại "điều chỉnh" (Adjustment Entry):** đặt lại giá trị tồn từ một ngày mà không phải tính lại kỳ cũ đã
   đóng. Dùng khi phát hiện sai ở kỳ đã khoá.

Demo chưa dùng lớp khoá nào (`stock_frozen_upto` trống), chưa có lần tính lại nào.

### 5.3 Chốt kỳ kho (Stock Closing Entry)

**Làm gì.** Chụp số dư kho theo mặt hàng, kho, lô và khoá chiều tới một ngày, ghi vào **Stock Closing Balance** (số lượng,
chênh lệch giá trị, giá vốn, giá trị tồn, hàng đợi FIFO). Báo cáo tồn kho đọc số đầu kỳ từ đây thay vì quét cả sổ
(`stock_balance.py:98-160`).

**Doctype** (`stock_closing_entry.py`): công ty, trạng thái (Draft, Queued, In Progress, Completed, Outdated, Failed,
Cancelled), từ ngày, đến ngày, phiếu gốc nếu sửa lại.

**Luật**

- Từ ngày = ngày sau "đến ngày" của phiếu chốt trước (`set_from_date`); các phiếu nối tiếp, không chồng lấn
  (`validate_duplicate`). "Đến ngày" không được ở tương lai.
- Không tạo được khi còn việc tính lại chờ (`validate_no_pending_reposts`).
- Xác nhận thì đẩy việc nền tạo Stock Closing Balance. Trong lúc chạy hoặc sau khi xong, **hễ có dòng sổ nào đăng vào
  khoảng đã chốt, phiếu chuyển thành Outdated** (`stock_ledger.py:211 mark_closing_entries_outdated`).
- **Chặn ghi sau khi chốt** (`stock_ledger.py:185 validate_stock_frozen_by_closing_entry`): ngày ≤ "đến ngày" của phiếu
  chốt Completed (toàn công ty) bị chặn, kèm lời nhắc "huỷ phiếu kết chuyển trước".
- **Huỷ** chỉ được khi không có phiếu chốt sau nó (`before_cancel`) và không có phiếu kết chuyển cuối kỳ kế toán nào có
  ngày ≥ "đến ngày" (`validate_closed_period_lock`).

**Nối kế toán.** Phiếu kết chuyển (`period_closing_voucher.py:~195-345`, `before_submit`) với công ty bật kế toán kho
thường xuyên và có dòng sổ kho tới ngày cuối kỳ:

1. `validate_stock_accounts_balance`: số dư các tài khoản loại Stock phải khớp giá trị kho tính từ sổ kho
   (`get_stock_value_on`) trong dung sai `STOCK_VALUE_TOLERANCE_PERCENT = 1` (%); khoản chênh trong dung sai phải khớp
   `stock_value_difference` ghi trên phiếu kết chuyển.
2. `validate_stock_closing_entry`: bắt buộc có phiếu chốt kỳ kho toàn công ty với "đến ngày" = ngày cuối kỳ, trạng thái
   Completed, và chưa có dòng sổ nào bị sửa sau lúc nó tạo. Thiếu, Outdated hay chưa xong đều chặn.

Demo chưa có phiếu chốt nào và chưa có phiếu kết chuyển nào.

---

## 6. Kho nối với kế toán

**Bật hay tắt** bằng cờ kế toán kho thường xuyên (`enable_perpetual_inventory`) trên công ty. Mặc định bật; demo bật.

**Nguyên tắc** (`base_stock_gl_composer.py`). Mỗi dòng sổ kho sinh hai vế sổ cái bằng đúng chênh lệch giá trị của nó:

- một vế vào tài khoản của kho;
- vế kia vào tài khoản đối ứng (`expense_account`) của dòng phiếu, hoặc tài khoản kho đích với chuyển kho.

Nhập thì Nợ tài khoản kho, xuất thì Có tài khoản kho. Vì số tiền lấy thẳng từ sổ kho, giá vốn được tính lại thì bút
toán cũng được dựng lại theo.

Các luật chung của bút toán kho:

- `check_expense_account`: nếu `enforce_pl_expense_account` bật thì tài khoản đối ứng phải là lãi lỗ, và tài khoản lãi
  lỗ cần trung tâm chi phí.
- Chuyển kho giữa hai kho thuộc hai công ty liên nội bộ có thêm dòng làm tròn vào `default_expense_account`.
- Accounts Settings có `book_stock_expense_gl_entries`: bật thì ghi thêm cặp "chi phí tính vào giá kho"
  (`expenses_added_to_stock_account`). Demo tắt.

Đối ứng theo từng loại phiếu, kèm bút toán thật trên demo (đã đọc lại ngày 2026-12-04):

| Phiếu                         | Bút toán                                                                                 | Demo                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Phiếu nhập mua                | Nợ tài khoản kho / Có "hàng đã nhận chưa có hoá đơn" (SRBNB)                             | MAT-PRE-2026-00001: Nợ 1521 / Có 33882, 463.863.487                        |
| Hoá đơn mua (sau phiếu nhập)  | Nợ SRBNB (đủ tiền hoá đơn) + Nợ thuế đầu vào / Có phải trả                               |                                                                            |
| Hoá đơn mua có cập nhật kho   | Nợ tài khoản kho thẳng / Có phải trả                                                     | 33 hoá đơn mua cho các quán                                                |
| Phiếu giao hàng               | Nợ giá vốn / Có tài khoản kho                                                            | MAT-DN-2026-00001: Nợ 6321 45.902.208 / Có 155 43.694.208 + Có 156 2.208.000 |
| Xuất dùng                     | Nợ tài khoản chi phí chọn trên dòng / Có tài khoản kho                                   | MAT-STE-2026-00004: Nợ 6321 / Có 1523, 58.256,21                           |
| Chuyển kho                    | Cùng tài khoản thì không ghi gì; khác thì Nợ tài khoản kho đích / Có tài khoản kho nguồn | MAT-STE-2026-00066: 154 / 1522, 4.800.000 (bao bì)                         |
| Chuyển qua kho đi đường       | Bước 1: Nợ kho Transit (151) / Có kho nguồn; bước 2: đảo lại                             | MAT-STE-2026-00044 rồi 00054: 179.353.289,6                                |
| Sản xuất                      | Nợ kho thành phẩm / Có kho nguyên liệu, cộng chi phí thêm; **các cặp chênh lệch qua tài khoản điều chỉnh tồn kho (6322), không qua chi phí** | MAT-STE-2026-00026: Có 622 432.000, các cặp 155/1522/154 qua 6322 |
| Kiểm kê định kỳ               | Chênh lệch vào tài khoản điều chỉnh tồn kho (`stock_adjustment_account`) của công ty     | Tài khoản 6322 trên demo                                                   |
| Kiểm kê tồn đầu kỳ            | Nợ các tài khoản kho / Có tài khoản loại Tạm thời (Temporary)                            | MAT-RECO-2026-00001: Có 33884, 8.762.690.031                               |
| Trả hàng bán vào kho phế liệu | Nợ 1528 / Có 6321                                                                        | MAT-DN-2026-00270: 2.831.736,33                                            |

_Sửa so với bản cũ:_ dòng "sản xuất" phải ghi rõ cặp đối ứng đi qua 6322; bản cũ chỉ nêu 622.

**Phiếu nhập mua** (`purchase_receipt/services/gl_composer.py`): Nợ kho theo dòng sổ / Có SRBNB bằng `base_net_amount`.
Phần chênh giữa giá trị chứng từ và giá trị thực vào kho đi vào `default_expense_account`, hoặc PPV nếu mặt hàng giá định
mức. Chi phí phân bổ bằng phiếu phân bổ chi phí mua (LCV) Có tài khoản chi phí của LCV. Hàng từ chối chỉ ghi sổ cái nếu bật
`set_valuation_rate_for_rejected_materials` hoặc là chuyển nội bộ.

**Hoá đơn mua** (`purchase_invoice/services/gl_composer.py`). Dòng hàng tồn kho của hoá đơn **không** cập nhật kho luôn Nợ
SRBNB bằng đúng số tiền hoá đơn, kể cả khi chưa có phiếu nhập (để phiếu nhập về sau Có SRBNB): "clear SRBNB at the full
billed amount". Hoá đơn **có** cập nhật kho thì Nợ tài khoản kho thẳng, chênh giá đi qua `make_stock_adjustment_entry`.

**Hàng đã giao chưa lập hoá đơn (SDBNB).** Tuỳ chọn `enable_stock_delivered_but_not_billed` trên công ty, mặc định tắt (demo
tắt). Khi bật, `get_item_details.py:~604-621` đổi tài khoản đối ứng của dòng phiếu giao thành `stock_delivered_but_not_billed`
(Nợ tài khoản tạm thay cho giá vốn). Khi lập hoá đơn bán không cập nhật kho, máy đảo SDBNB sang giá vốn theo giá vốn của
dòng sổ phiếu giao (`sales_invoice/services/gl_composer.py:164`); `disable_sdbnb_in_sr` tắt phần này cho phiếu trả.

**Chênh lệch giá mua.** Xem [mục 7.1](#71-phiếu-nhập-hàng-mua-purchase-receipt-và-hoá-đơn-mua-giá-khác-phiếu-nhập).

**Đối chiếu.** Báo cáo "so sánh giá trị kho và tài khoản" so từng phiếu: tổng chênh lệch giá trị trên sổ kho với số phát sinh
của các tài khoản kho trên sổ cái (`stock_and_account_value_comparison.py`; lọc chênh > 0,1, kèm các phiếu có sổ cái mà không
có dòng sổ kho). Có thêm việc hằng tuần tự quét chỗ lệch và tạo việc tính lại.

**Tắt kế toán kho thường xuyên:** sổ kho, giá vốn, bảng tồn vẫn chạy bình thường, chỉ không sinh bút toán nào. Kế toán
phải tự hạch toán kho theo cách kiểm kê định kỳ.

**Cài đặt công ty liên quan** (`company.json`): `enable_perpetual_inventory`, `default_inventory_account`,
`stock_adjustment_account`, `default_purchase_price_variance_account`, `default_manufacturing_variance_account`,
`stock_received_but_not_billed`, `enable_stock_delivered_but_not_billed` + `stock_delivered_but_not_billed` +
`disable_sdbnb_in_sr`, `default_in_transit_warehouse`, `valuation_method`, `enable_item_wise_inventory_account` (đã có sổ
kho thì không đổi được), ghi tạm cho hàng không tồn kho (`enable_provisional_accounting_for_non_stock_items` +
`default_provisional_account`), `expenses_added_to_stock_account`. Demo: tồn kho thường xuyên bật, FIFO, kho mặc định 155,
điều chỉnh tồn kho 6322, SRBNB 33882, chi phí mặc định 6321; PPV và chênh lệch sản xuất trống, SDBNB tắt.

---

## 7. Các phiếu

Mọi phiếu kho theo cùng vòng đời: **Lưu** (Draft, chỉ kiểm, chưa ghi sổ nào), **Xác nhận** (Submit: ghi sổ kho, sổ cái, tính
lại; kiểm các luật chặn ở [mục 4.6](#46-tồn-âm) và [mục 5.2](#52-các-lớp-khoá)), **Huỷ** (Cancel: đảo dòng sổ, đảo bút toán,
tạo việc tính lại), **Sửa sau huỷ** (Amend: tạo bản nháp mới có hậu tố `-1`, trỏ `amended_from` về phiếu đã huỷ).

### 7.1 Phiếu nhập hàng mua (Purchase Receipt) và hoá đơn mua giá khác phiếu nhập

**Dùng khi** kho nhận hàng nhà cung cấp giao, trước hoặc cùng lúc với hoá đơn.

**Mỗi dòng** có số nhận, số chấp nhận, số từ chối, kho nhận, kho hàng lỗi. Ngoài ra là các phần lô/serial, kiểm tra chất
lượng, quy tắc cất hàng.

**Kiểm khi lưu**

- Số nhận phải bằng chấp nhận cộng từ chối. Có từ chối thì bắt buộc có kho hàng lỗi, và kho này phải khác kho nhận.
- Không ghi ngày tương lai.
- Nhà cung cấp, mặt hàng, đơn vị phải khớp đơn mua.
- Đơn mua đang tạm giữ hoặc đã đóng thì bị chặn.
- Tuỳ chọn bắt buộc phải có đơn mua.
- Tuỳ chọn giữ nguyên giá theo đơn mua `maintain_same_rate` (Buying Settings; mặc định tắt, demo bật với hành động Stop).
- Mặt hàng bắt buộc kiểm tra chất lượng thì phiếu kiểm phải đã xác nhận mới cho xác nhận phiếu nhập.

**Nhận vượt.** Nhận vượt đơn mua chỉ được trong % cho phép. Vượt hơn thì bị chặn, trừ vai trò được phép. Demo để 0%.

**Khi xác nhận**

1. Cộng số đã nhận vào đơn mua.
2. Ghi sổ kho: hàng chấp nhận vào kho nhận, hàng từ chối vào kho hàng lỗi (mặc định giá 0).
3. Ghi sổ cái (Nợ kho / Có SRBNB).
4. Tính lại các dòng sổ sau nếu có.

**Huỷ:** đảo sổ kho và sổ cái; bị chặn nếu đã có hoá đơn mua hay phiếu trả trỏ tới.

**Trạng thái:** Nháp, Chờ lập hoá đơn, Đã lập hoá đơn một phần, Hoàn thành, Trả hàng, Đã huỷ, Đã đóng.

**Tạo từ** đơn mua (chỉ phần chưa nhận). **Tạo tiếp được ("Tạo →"):** hoá đơn mua, trả hàng (kể cả trả riêng phần từ
chối), phiếu chuyển kho, phân bổ chi phí mua.

Demo: 11 phiếu (10 hoàn thành, `MAT-PRE-2026-00011` chờ lập hoá đơn). Chuỗi thật:

- đơn mua `PUR-ORD-2026-00002` của HTX cà phê Ea Tân;
- phiếu nhập `MAT-PRE-2026-00001`: 2.826 + 1.105 kg, mỗi dòng có phiếu kiểm tra chất lượng;
- hoá đơn `ACC-PINV-2026-00035`, đã trả.

**Hoá đơn mua giá khác phiếu nhập: phần chênh đi đâu.** _Giải mục 12 của bản cũ._

1. **Chặn từ đầu.** Với `maintain_same_rate` bật (demo bật, hành động Stop), hoá đơn và phiếu nhập không được đổi giá so
   với đơn mua (`purchase_invoice.py:~518`). Demo vì thế không có chênh giá.
2. **Tuỳ chọn tên đúng là `set_landed_cost_based_on_purchase_invoice_rate`** (Buying Settings; chỉ hiện khi
   `maintain_same_rate` tắt; demo tắt).
3. **Khi bật:** lúc xác nhận hoá đơn mua, máy ghi trên dòng phiếu nhập
   `amount_difference_with_purchase_invoice = giá hoá đơn / số lượng hoá đơn × số lượng phiếu nhập − thành tiền phiếu
   nhập` (`billing_status.py:~228` gọi `set_amount_difference_with_purchase_invoice`, `:511`). Sau đó
   `adjust_incoming_rate_for_pr` ghi lại phiếu nhập theo giá hoá đơn: giá nhập kho đổi, phần chênh được ghi Có SRBNB, và
   hoá đơn Nợ SRBNB đủ tiền hoá đơn nên SRBNB về 0. % lập hoá đơn của phiếu nhập tính theo số lượng.
4. **Khi tắt:** máy không làm gì thêm. Phiếu nhập giữ giá cũ; hoá đơn vẫn Nợ SRBNB bằng **đủ tiền hoá đơn** (cùng
   `purchase_invoice/services/gl_composer.py`, "clear SRBNB at the full billed amount"), nên **phần chênh nằm lại ở SRBNB**
   như bản cũ đoán. Đây suy ra từ mã; không có test nào khẳng định riêng số dư SRBNB còn lại khi tắt.
5. **Test khẳng định khi bật** (`accounts/doctype/purchase_invoice/test_purchase_invoice.py`):
   - `test_adjust_incoming_rate` (`:2308`): phiếu nhập giá 0, hoá đơn 150 thì chênh lệch giá trị của phiếu nhập thành 150;
     hoá đơn 50 thì 100.
   - `test_adjust_incoming_rate_for_rejected_item` (`:~2418`).
   - `test_adjust_incoming_rate_from_pi_with_multi_currency` (`:~3422`): thêm phân bổ chi phí 3.000, hoá đơn giá 1,1 thì
     giá nhập 7.230 × 10.
   - hai test giá thấp, giá cao (`:~3476-3540`): giá 9 thì giá nhập 50.350; giá 12 thì 54.766,667.
   - `stock/doctype/purchase_receipt/test_purchase_receipt.py:7860 test_srbnb_with_inclusive_tax_and_rate_change_in_pi`:
     khi bật, SRBNB bị Có đúng `base_net_amount` của hoá đơn.
   - `test_purchase_invoice_with_exchange_rate_difference` (`test_purchase_invoice.py:694`, tắt tuỳ chọn): hoá đơn lệch
     tỷ giá thì `insert` lỗi.

### 7.2 Phiếu giao hàng (Delivery Note)

**Dùng khi** xuất hàng giao khách, trừ kho, tính giá vốn.

**Kiểm** (`delivery_note.py:296` validate)

- Khách, mặt hàng, đơn vị phải khớp đơn bán. Đơn bán đang tạm giữ hoặc đã đóng thì bị chặn.
- Tài khoản giá vốn của dòng hợp lệ (`validate_expense_account`).
- Kiểm hạn mức nợ của khách khi xác nhận (trừ phiếu trả).
- Không đủ tồn thì bị chặn.
- Nếu có hàng giữ cho đơn bán thì phải lấy đúng kho đã giữ (`validate_against_stock_reservation_entries`).
- Đã đóng gói thì số đóng gói phải bằng số giao.

**Giao từng phần** là mặc định: lập phiếu giao từ đơn bán chỉ lấy phần còn thiếu. % đã giao của đơn bán tính theo tổng
số lượng. Ví dụ thật:

- đơn `SAL-ORD-2026-00106`: dòng 1 đặt 30, dòng 2 đặt 18;
- phiếu giao `MAT-DN-2026-00281` giao 24 của dòng 1;
- đơn còn ở trạng thái "Chờ giao và lập hoá đơn", đã giao 24/48 = 50%.

**Combo (Product Bundle).** Mặt hàng combo phải là hàng không theo dõi tồn. Lúc lưu phiếu giao, máy bung combo thành các
hàng con, rồi chỉ trừ kho các hàng con. Demo không dùng.

**Khi xác nhận**

1. Cộng số đã giao vào đơn bán.
2. Trừ kho theo giá vốn, kèm lô/serial.
3. Ghi sổ cái: Nợ giá vốn (hoặc SDBNB nếu bật), Có tài khoản kho.

**Huỷ** bị chặn nếu đã có hoá đơn bán trỏ tới phiếu này.

**Tạo tiếp được:** hoá đơn bán, trả hàng, phiếu đóng gói, lô hàng gửi, chuyến giao.

Demo: 319 phiếu giao, 3 phiếu trả.

### 7.3 Phiếu kho (Stock Entry)

Một loại phiếu dùng cho nhiều mục đích. Mục đích khai ở doctype "Loại phiếu kho" (Stock Entry Type, 13 loại chuẩn). Loại
phiếu còn có cờ `add_to_transit`, `batch_split`, `is_standard`.

| Mục đích                      | Làm gì                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------- |
| Xuất dùng (Material Issue)    | Trừ kho, chi phí vào tài khoản chọn trên dòng (bắt buộc có khi bật kế toán kho) |
| Nhập khác (Material Receipt)  | Cộng kho, phải có giá nhập                                                      |
| Chuyển kho (Material Transfer)| Trừ kho nguồn, cộng kho đích theo cùng giá trị                                  |
| Chuyển cho sản xuất / Tiêu hao cho sản xuất | Đưa nguyên liệu vào kho sản xuất dở dang / trừ nguyên liệu             |
| Sản xuất (Manufacture), Đóng gói lại (Repack), Tháo dỡ (Disassemble) | Hàng nguồn thành hàng đích, giá đích bằng giá trị nguồn cộng chi phí thêm |
| Gia công                      | Gửi vật tư đi gia công; nhận hàng gia công; trả vật tư; nhận hàng khách cấp; trả khách |

**Chi phí thêm** (bốc xếp, nhân công) cộng thẳng vào giá nhập của phiếu.

**Trường bắt buộc và mặc định.** Mặc định tài khoản chênh lệch trên dòng là `stock_adjustment_account` của công ty
(`stock_entry.py:1603 _apply_account_defaults`). `validate_expense_account` (`stock_entry_detail.py:147`): bắt buộc có khi
bật kế toán kho; không được là loại Stock; riêng phiếu đầu kỳ phải là tài khoản bảng cân đối; dùng loại Giá vốn hàng bán
ngoài Xuất dùng thì chỉ cảnh báo.

**Cấm nguồn bằng đích** chỉ khi bật `validate_material_transfer_warehouses` (mặc định tắt, demo tắt).

**Vòng đời:** Lưu kiểm theo `validate` (`stock_entry.py:343`); xác nhận (`:416`) ghi sổ kho rồi sổ cái rồi tính lại; huỷ
(`:442`) đảo.

**Chuyển kho hai bước qua kho đi đường** (`material_transfer.py`):

1. **Bước 1:** lập Chuyển kho với `add_to_transit = 1`. Kho đích của mọi dòng phải là kho loại Transit cùng công ty
   (`validate_transit_warehouses:42`). Kho đi đường mặc định lấy ở công ty hoặc kho (`default_in_transit_warehouse`,
   phải là loại Transit và không phải kho nhóm). Bút toán: Nợ kho Transit / Có kho nguồn.
2. **Bước 2:** từ phiếu bước 1 bấm "Nhận tại kho" (`make_stock_in_entry`, `stock_entry.py:2013`). Phiếu mới là Chuyển
   kho với `add_to_transit = 0`, `outgoing_stock_entry` trỏ về phiếu 1, kho nguồn là kho Transit, **kho đích để trống cho
   người dùng chọn**, số lượng = đã gửi − đã nhận. `validate_stock_in_rows` kiểm đúng mặt hàng và kho; `update_transferred_qty`
   không cho nhận quá số đã gửi. Yêu cầu vật tư gốc chuyển trạng thái "đang đi đường" rồi "hoàn thành".

Demo có 573 phiếu: 376 sản xuất, 174 xuất dùng, 14 chuyển kho thường, **8 chuyển kho có đi đường**, 1 gửi gia công. Chuỗi
đi đường thật: `MAT-STE-2026-00044` chuyển từ kho thành phẩm nhà máy vào "Hàng đi đường", rồi `MAT-STE-2026-00054` nhận vào
Kho trung chuyển Hà Nội, 179.353.289,6. (Bản cũ ghi "22 chuyển kho" gộp cả hai loại.)

### 7.4 Kiểm kê (Stock Reconciliation) và nhập tồn đầu kỳ

**Ba mục đích** (`stock_reconciliation.py`):

- **Tồn đầu kỳ (Opening Stock):** chỉ dùng cho cặp mặt hàng–kho chưa có giao dịch nào (`validate_opening_stock:1311`).
  Đối ứng là một tài khoản loại **Tạm thời (Temporary)** (bắt buộc có, phải là tài khoản bảng cân đối;
  `validate_expense_account:1288`). Chọn tài khoản lãi lỗ thì lỗi `OpeningEntryAccountError`.
- **Kiểm kê định kỳ:** nhập số đếm, có thể cả giá. Chênh lệch vào `stock_adjustment_account` của công ty
  (`get_difference_account:2001`); bật kế toán kho thì bắt buộc có và không được là loại Stock.
- **Điều chỉnh (Adjustment Entry):** đặt lại giá trị theo báo cáo đối chiếu, không đếm số lượng ([mục 5.2](#52-các-lớp-khoá)).

**Dòng không đổi** bị máy bỏ (`remove_items_with_no_change:720`); không còn dòng nào thì báo `EmptyStockReconciliationItemsError`.
Cách ghi sổ: [mục 3.1](#31-sổ-kho-stock-ledger-entry).

**Nhập tồn đầu kỳ từ mặt hàng.** Tạo mặt hàng mới có `opening_stock` và `valuation_rate` thì sau khi lưu (`item.py:~214,
370-425 after_insert → set_opening_stock`) máy tạo một phiếu kiểm kê "Opening Stock" tại kho mặc định của dòng Item Default,
nếu không có thì kho mặc định của công ty, nếu không có thì kho "Stores". Đối ứng là tài khoản Tạm thời nói trên. Quá 10.000
dòng và có serial thì chạy nền (`create_opening_stock_reconciliation`, `item.py:2064`).

Demo: 2 phiếu tồn đầu kỳ ngày 2026-09-30, đối ứng tài khoản 33884, tổng 8,76 tỷ và 0,63 tỷ. Chưa có lần kiểm kê định kỳ nào.

### 7.5 Phân bổ chi phí mua (Landed Cost Voucher)

**Dùng khi** cước vận chuyển, thuế nhập khẩu, bốc xếp về sau mới có hoá đơn.

**Cách làm:** chọn các phiếu nhập đã xác nhận (hoặc hoá đơn mua có cập nhật kho, phiếu kho nhập, phiếu nhập gia công),
nhập các khoản chi phí (tài khoản chi phí không được là loại Stock hay tài khoản nhóm), chia theo số lượng, theo giá trị,
hoặc chia tay.

**Khi xác nhận,** phiếu này **không tạo phiếu kho mới** (`landed_cost_voucher.py:513 update_landed_cost`) mà cập nhật
`landed_cost_voucher_amount` trên dòng phiếu gốc, ghi lại sổ kho và sổ cái của phiếu đó (huỷ rồi ghi lại cùng ngày, cờ
`via_landed_cost_voucher`), rồi tính lại các dòng sau. Demo chưa dùng (0 phiếu).

### 7.6 Trả hàng

Trả hàng dùng chung một cơ chế: lập phiếu cùng loại với phiếu gốc, đánh dấu "trả lại", ghi phiếu gốc, số lượng âm.

**Kiểm** (`sales_and_purchase_return.py:33 validate_return_against`, `validate_returned_items`)

- Không trả quá phần còn lại sau các lần trả trước.
- **Ngày giờ trả không được trước ngày giờ của phiếu gốc** ("Posting timestamp must be after…"). _Sửa so với bản cũ:_ bản
  cũ viết "phải sau ngày", thực tế so cả giờ và cho phép bằng.
- Cùng đối tượng, cùng tỷ giá. Hoá đơn bán trả không được cập nhật kho nếu hoá đơn gốc không cập nhật kho.
- Hàng có lô hay serial phải trả đúng lô hay serial cũ.

**Giá:** theo [mục 4.4](#44-trả-hàng).

**Trả hàng bán**

- Hàng về kho. Có thể chọn kho mặc định cho hàng trả, khác kho gốc.
- Đánh dấu "lập hoá đơn giảm" thì máy tự tạo hoá đơn giảm trừ cho phần đã lập hoá đơn.
- Hoá đơn trả hàng không có cập nhật kho thì chỉ giảm doanh thu, không nhập lại kho.

Demo: 3 phiếu giao trả hàng ngày 20/11 nhập vào **Kho phế liệu**, kèm 3 hoá đơn giảm trừ; chưa có phiếu trả hàng mua.

### 7.7 Hoá đơn có "cập nhật kho"

Hoá đơn bán hoặc hoá đơn mua đánh dấu cập nhật kho (`update_stock`) thì tự trừ hoặc cộng kho, thay cho phiếu giao hoặc phiếu
nhập. Một phiếu vừa ghi công nợ vừa ghi kho. Khi đó dòng của hoá đơn không được trỏ tới phiếu giao hay phiếu nhập đã có.
Hoá đơn mua có cập nhật kho Nợ tài khoản kho thẳng ([mục 6](#6-kho-nối-với-kế-toán)).

Demo dùng cách này cho 33 hoá đơn mua sữa và nguyên liệu nhập thẳng vào kho quán, không qua đơn mua. Hoá đơn bán thì
không cái nào (383 hoá đơn bán, 0 cập nhật kho): bán hàng đi qua phiếu giao.

### 7.8 Yêu cầu vật tư và tự đặt hàng lại

**Loại yêu cầu:** mua, chuyển kho, xuất dùng, sản xuất, gia công, khách cấp. Xác nhận yêu cầu chỉ cộng vào số "đã yêu
cầu", không ghi sổ kho.

**Tạo tiếp được:** đơn mua, yêu cầu báo giá, phiếu kho, phiếu soạn hàng.

**Tự động** (`reorder_item.py:14-70`): hằng ngày máy xét mức đặt hàng lại của từng mặt hàng và kho. Điều kiện
`tồn dự kiến ≤ mức`; nếu `tồn dự kiến + số đặt ≤ mức` thì tăng số đặt thêm phần thiếu (`reorder_qty += mức − tồn dự kiến`).
Gom thành yêu cầu, tự xác nhận, có thể gửi thư cho người phụ trách mua. Cài đặt kho có `auto_indent` (demo bật).

Demo: 4 yêu cầu mua, đều đã nhận đủ, không cái nào tự tạo.

### 7.9 Giữ hàng thật (Stock Reservation Entry)

Bật trong cài đặt kho. Tính năng này và cho phép tồn âm không bật cùng lúc được. Demo tắt, 0 phiếu giữ.

**Phiếu giữ hàng** có loại chứng từ nguồn (đơn bán, lệnh sản xuất, đơn gia công, kế hoạch sản xuất…), kho, số giữ, cách
giữ (theo số lượng hoặc theo lô/serial) và trạng thái (Draft, Partially Reserved, Reserved, Partially Delivered, Partially
Used, Delivered, Cancelled, Closed).

**Cách giữ:** giữ một số lượng, hoặc đúng lô hay serial, ở một kho cho một dòng đơn bán đã xác nhận. Số giữ tối đa là
nhỏ hơn giữa (tồn còn trống) và (số đặt − đã giao − tổng đã giữ) (`stock_reservation_entry.py:687`). Có thể giữ một phần.

**Hiệu lực**

- Hàng đã giữ thì phiếu xuất của đơn khác bị chặn: phép kiểm tồn âm trừ `reserved_stock` ([mục 4.6](#46-tồn-âm);
  `stock_ledger.py:839, 3092`).
- Phiếu giao của đúng đơn đó tiêu phần giữ qua số đã giao và phải lấy từ kho đã giữ.

**Tự giữ** được lúc xác nhận đơn bán (`auto_reserve_stock`), hoặc lúc nhận hàng mua về cho đơn bán.

Khác với con số "giữ cho đơn bán" trong bảng tồn ([mục 3.2](#32-bảng-tồn-nhanh-bin)): con số kia chỉ để tính tồn dự kiến,
không chặn ai lấy hàng. Giữ hàng ở đây là chặn thật.

### 7.10 Soạn hàng, đóng gói, cất hàng

- **Phiếu soạn hàng (Pick List):** chỉ cho người soạn lấy ở kho nào, lô nào, bao nhiêu. Phiếu này không ghi sổ kho. Từ nó
  lập ra phiếu giao hoặc phiếu chuyển kho.
- **Phiếu đóng gói (Packing Slip):** chia hàng của một phiếu giao còn nháp thành từng kiện, kèm trọng lượng. Không động
  tới kho.
- **Quy tắc cất hàng (Putaway Rule):** mỗi mặt hàng có danh sách kho kèm sức chứa và thứ tự ưu tiên. Lúc nhập, máy tự chia
  hàng vào các kho theo chỗ trống.

Demo không dùng cả ba.

### 7.11 Vận chuyển

- **Chuyến giao (Delivery Trip):** xe, tài xế, các điểm dừng kèm phiếu giao. Trạng thái đi từ đã lên lịch, đang đi, tới
  hoàn thành.
- **Lô hàng gửi (Shipment):** gửi qua hãng vận chuyển, có mã vận đơn.

Cả hai đều không ghi sổ kho. Demo không dùng.

---

## 8. Cài đặt kho (Stock Settings)

**Chung**

- Cách đặt mã mặt hàng.
- Nhóm hàng và đơn vị tính mặc định cho mặt hàng mới.
- Phương pháp giá vốn mặc định. Lưu ý là phương pháp của công ty được ưu tiên hơn.
- Hiện ô quét mã vạch trên phiếu.

**Giá:** tự ghi giá trên phiếu vào bảng giá khi bảng giá chưa có, hoặc cập nhật giá đã có (`update_price_list_based_on`).

**Tồn âm:** cho phép tồn âm toàn hệ thống; cho phép lô bị âm.

**Đặt hàng lại:** bật việc tự tạo yêu cầu vật tư (`auto_indent`); gửi thư khi tạo.

**Khoá:** ngày khoá sổ kho; khoá phiếu cũ hơn N ngày; vai trò được sửa khi đã khoá; vai trò được ghi lùi ngày.

**Dung sai:** % nhận hoặc giao vượt đơn (kèm vai trò được vượt), % chuyển vượt yêu cầu vật tư, % soạn vượt.

**Kiểm tra chất lượng**

- Hành động khi chưa có phiếu kiểm: chặn hoặc cảnh báo.
- Hành động khi phiếu kiểm không đạt: chặn hoặc cảnh báo.
- Cho lập phiếu kiểm sau khi đã nhận hoặc giao.

**Lô và serial**

- Công tắc tổng.
- Nhập lô/serial ngay trên dòng phiếu hay trong hộp thoại riêng.
- Tự tạo gói lô/serial khi xuất.
- Cách tự chọn lô (nhập trước, nhập sau, hạn gần trước).
- Cho nhập lại serial đã có.
- Không tính giá riêng theo lô.

**Giữ hàng:** bật tính năng, cho giữ một phần, tự giữ khi xác nhận đơn, tự giữ khi nhận hàng mua.

**Khác**

- Cấm chuyển kho từ một kho sang chính nó (`validate_material_transfer_warehouses`).
- Giao dịch nội bộ theo giá người dùng nhập (`allow_internal_transfer_at_arms_length_price`).
- Chỉ cho chọn đơn vị đã khai trên mặt hàng.
- Cho sửa số lượng theo đơn vị gốc trên phiếu bán, mua, kho.
- Tự ghép nguyên liệu với thành phẩm (`auto_map_raw_materials_to_finished_goods`).

**Cài đặt tính lại giá vốn (Stock Reposting Settings):** khung giờ chạy (`start_time`, `end_time`), giới hạn khung giờ,
`item_based_reposting`, vai trò nhận báo lỗi, `enable_parallel_reposting` + số việc song song (mặc định 4),
`enable_separate_reposting_for_gl`, `repost_incorrect_valuation_entries`.

Demo đang chọn:

- nhập lô ngay trên dòng phiếu, tự tạo gói lô khi xuất, chọn lô hạn gần trước;
- chặn khi chưa có phiếu kiểm chất lượng, chỉ cảnh báo khi phiếu kiểm không đạt;
- bật tự đặt hàng lại nhưng không mặt hàng nào có mức đặt;
- không cho tồn âm, không dung sai vượt, không giữ hàng, không khoá sổ.

---

## 9. Báo cáo kho

Nguồn đọc ghi theo mã `stock/report/*`.

| Báo cáo                          | Trả lời câu hỏi                                                       | Đọc từ                                                   |
| -------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------- |
| Sổ kho chi tiết (Stock Ledger)   | Mặt hàng này vào ra lúc nào, bao nhiêu, tồn và giá sau mỗi lần        | Dòng sổ kho, kèm mặt hàng, kho, gói lô/serial            |
| Tồn kho (Stock Balance)          | Đầu kỳ, nhập, xuất, cuối kỳ theo mặt hàng và kho, có giá trị          | Dòng sổ kho + **phiếu chốt kỳ kho** cho số đầu kỳ        |
| Tồn theo kho (Warehouse Wise Stock Balance) | Mỗi kho đang giữ bao nhiêu                         | Dòng sổ kho                                              |
| Tuổi tồn kho (Stock Ageing)      | Hàng nằm kho bao lâu, bao nhiêu tiền ở nhóm 0–30, 30–60, 60–90 ngày…   | Dòng sổ kho, gói lô/serial (dựng lại hàng đợi theo lô)   |
| Tồn dự kiến (Stock Projected Qty)| Tồn thực, đặt mua, giữ, tồn dự kiến, mức đặt lại                      | Bảng tồn (Bin)                                           |
| Hàng sắp thiếu (Item Shortage)   | Mặt hàng có tồn dự kiến âm                                            | Bảng tồn                                                 |
| Tổng quan tồn (Total Stock Summary) | Tồn gộp theo kho hoặc công ty                                      | Bảng tồn                                                 |
| Hàng đang giữ (Reserved Stock)   | Giữ cho đơn nào, bao nhiêu                                            | Bảng tồn + phiếu giữ hàng                                |
| Phân tích tồn (Stock Analytics)  | Xu hướng nhập xuất theo thời gian                                     | Dòng sổ kho                                              |
| Lịch sử số dư theo lô (Batch-wise Balance History) | Lô này đi từ đâu tới đâu, còn hạn bao lâu | Dòng sổ kho + dòng gói + phiếu giữ                       |
| So sánh giá trị kho và tài khoản | Sổ kho và sổ cái có lệch ở phiếu nào không (lọc chênh > 0,1)           | Dòng sổ kho theo phiếu so với sổ cái của tài khoản kho   |
| Các báo cáo kiểm tra sổ          | Dòng sổ nào có tồn, giá hay hàng đợi sai so với cách tính độc lập     | Dòng sổ kho: `incorrect_stock_value_report`, `stock_ledger_invariant_check`, `fifo_queue_vs_qty_after_transaction_comparison`, `incorrect_balance_qty_after_transaction`, `stock_ledger_variance` (cái cuối đọc cả bảng tồn) |

---

## 10. Demo đang dùng gì: tín hiệu về những gì một doanh nghiệp thật cần

Dữ liệu cà phê Mộc Lam (30/09 đến 04/12/2026) cho thấy một doanh nghiệp sản xuất và bán lẻ cỡ vừa dùng tới đâu:

**Dùng nhiều**

- Cây kho 3 cấp, mỗi kho một tài khoản theo Thông tư 200.
- FIFO; lô có hạn dùng; biến thể.
- Tồn đầu kỳ bằng phiếu kiểm kê.
- Phiếu nhập kèm kiểm tra chất lượng cho nguyên liệu.
- Giao hàng từng phần.
- Phiếu kho xuất dùng và chuyển kho, chuyển qua kho đi đường.
- Sản xuất, gia công.
- Hoá đơn mua có cập nhật kho cho các quán.
- Trả hàng vào kho phế liệu.

**Có bật nhưng chưa có dữ liệu:** tự đặt hàng lại.

**Không dùng (đã đếm trên demo ngày 2026-12-04: bằng 0):**

- số serial;
- giá định mức, phân bổ chi phí mua, chiều tồn kho;
- giữ hàng, soạn hàng, đóng gói, quy tắc cất hàng, combo, lô hàng gửi;
- phiếu chốt kỳ kho, việc tính lại, phiếu kết chuyển, huỷ phiếu nào;
- khoá sổ, ghi lùi ngày.

Quy mô: 136 mặt hàng, 17 kho, 223 bảng tồn, 5.179 dòng sổ kho trong 2 tháng.

---

## 11. Đối chiếu với erp2 và các điểm cần chủ dự án chốt

Luật của chủ dự án: nghiệp vụ, luồng, nhập liệu theo ERPNext; chỉ lệch khi luật Việt Nam bắt buộc (Thông tư 99/2025) hoặc
hạ tầng erp2 thiếu.

### 11.1 erp2 đã có gì (kiểm ngày 2026-12-04)

**Danh mục** (`server/catalogs/types.ts`)

- Đơn vị tính: tên, ký hiệu, mã quốc tế, mô tả, nhóm, cờ số nguyên.
- Nhóm hàng: **cây**.
- Kho: **cây** (kho nhóm bị chặn khi đã dùng), có email, điện thoại, địa chỉ, thành phố, tỉnh, mã bưu chính. **Chưa có**
  tài khoản kho, loại kho, công ty, kho đi đường mặc định, cờ kho hàng lỗi.
- Mặt hàng: nhóm, đơn vị, loại (hàng hoá hoặc dịch vụ, tương ứng "có theo dõi tồn"), giá chuẩn, chiết khấu tối đa, kho mặc
  định, mô tả, ghi chú, cờ mua, cờ bán, cờ phân bổ nhiều kỳ và tài sản cố định; bảng mặc định theo công ty có bảng giá,
  tài khoản chiết khấu, trung tâm chi phí mua và bán, nhà cung cấp, `expenseAccount`, `incomeAccount`, doanh thu và chi phí
  trả trước. **Chưa có** trên mặt hàng: phương pháp giá vốn, lô, serial, mức đặt lại, quy đổi đơn vị; **chưa có** trên bảng
  mặc định: kho mặc định, tài khoản kho, tài khoản giá vốn, PPV, chênh lệch sản xuất.

**Kế toán** (`server/accounting/`, `docs/design/accounting.md`)

- Hệ thống tài khoản Thông tư 99 (`charts/vn_tt99_2025.json`): các tài khoản loại Stock **151, 152, 153, 154, 155, 156,
  157, 158**; 6321 loại Giá vốn hàng bán là `default_expense_account` công ty; **6322** "Chênh lệch giá trị kho" loại
  Stock Adjustment là `stock_adjustment_account`; `default_inventory_account` = 156.
- **Chưa có tài khoản** loại SRBNB ("hàng đã nhận chưa có hoá đơn"), tài khoản chi phí tính vào giá kho, PPV, SDBNB. Tài
  khoản **33882 trong erp2 là "Tài khoản tạm đầu kỳ" (loại Temporary)**, khác 33882 trên demo (SRBNB). erp2 chưa có 33884.
- Bảng công ty **chưa có** cột `enable_perpetual_inventory`, `default_inventory_account`, `stock_received_but_not_billed`,
  PPV, SDBNB, `default_in_transit_warehouse`, `valuation_method`… (`COMPANY_ACCOUNT_FIELDS` ở `server/accounting/constants.ts`
  và `DEFAULT_ACCOUNT_BY_TYPE` không có cột kho).
- Đã có: sổ cái bất biến, ghi lại sổ (Repost) kế toán, hàng đợi duyệt phiếu lớn (Submission Queue), khoá sổ, phiếu kết
  chuyển cuối kỳ (`period-closing.ts`; trường `stockValueDifference` đã khai và "không ghi cho tới khi có kho",
  `period-closing-type.ts:66-67,131`). Phiếu kết chuyển erp2 chưa có hai phép kiểm của kho ([mục 5.3](#53-chốt-kỳ-kho-stock-closing-entry)).

**Phiếu** — erp2 chỉ có **hoá đơn mua và hoá đơn bán** (cùng phiếu thanh toán, bút toán, tài sản). **Chưa có** đơn mua,
đơn bán, phiếu nhập mua, phiếu giao hàng, phiếu kho, kiểm kê, trả hàng kho, yêu cầu vật tư. Hoá đơn mua đang đứng vị trí
của phiếu nhập để tạo thẻ tài sản (`asset-purchase.ts`). Hạn mức nợ chưa tính phần chưa lập hoá đơn vì chưa có đơn bán
và phiếu giao (`credit-limit.ts`). `docs/design/accounting.md:9`: "Trong lúc chưa có Kho, hoá đơn bán không có giá vốn."

### 11.2 Kho sẽ cắm vào đâu: các ô đã được đánh dấu chờ Kho

Đánh dấu trong `docs/design/accounting-fields/khai-bao.md` và `hoa-don.md`:

- **Công ty (18 trường):** kế toán kho thường xuyên, kho mặc định, tài khoản kho, SRBNB, PPV, chênh lệch sản xuất,
  điều chỉnh tồn kho, SDBNB, kho đi đường, phương pháp giá vốn, tài khoản kho theo mặt hàng, ghi tạm cho hàng không tồn kho…
- **Mặt hàng (5), Mặc định mặt hàng (18):** kho mặc định, tài khoản kho, tài khoản giá vốn, PPV, chênh lệch sản xuất, ghi tạm…
- **Dòng thuế mua (1):** `allocate_full_amount_to_stock_items`. **Cài đặt kế toán (1):** `book_stock_expense_gl_entries`.
- **Hoá đơn bán, đầu phiếu:** `update_stock`, `set_warehouse`, địa chỉ giao và gửi, `total_net_weight`,
  `update_billed_amount_in_delivery_note`. **Dòng:** `expense_account`, `warehouse`, `batch_no`, `serial_no`,
  `serial_and_batch_bundle`, `use_serial_batch_fields`, `actual_qty`, `actual_batch_qty`, `delivery_note`, `dn_detail`,
  `delivered_qty`, `incoming_rate`, `allow_zero_valuation_rate`, `company_total_stock`, `against_pick_list`,
  `pick_list_item`, `weight_*`.
- **Hoá đơn mua, đầu phiếu:** `update_stock`, `set_warehouse`, `rejected_warehouse`, `update_billed_amount_in_purchase_receipt`,
  `per_received`, `claimed_landed_cost_amount`, địa chỉ giao và gửi, `total_net_weight`. **Dòng:** `received_qty`,
  `rejected_qty`, `warehouse`, `rejected_warehouse`, `batch_no`, `serial_no`, `rejected_serial_no`, `purchase_receipt`,
  `pr_detail`, `valuation_rate`, `item_tax_amount`, `landed_cost_voucher_amount`, `serial_and_batch_bundle`,
  `rejected_serial_and_batch_bundle`, `use_serial_batch_fields`, `sales_incoming_rate`, `allow_zero_valuation_rate`, `weight_*`.
- **Bút toán chờ Kho:** hoá đơn bán 4c (giá vốn Nợ giá vốn / Có kho) và 5 (SDBNB); hoá đơn mua 2c (Nợ kho hoặc hàng về
  chưa có hoá đơn, phân bổ phí, chênh giá) và 2d (ghi tạm chi phí không nhập kho).
- Hiện hoá đơn chỉ có `stockUom`, `uom`, `conversionFactor`, `stockQty`, `stockUomRate` (`invoice-fields.ts`). Dòng hoá đơn
  mua hàng hoá đang ghi vào `expenseAccount` của dòng, mặc định mặt hàng rồi `defaultExpenseAccount` 6321
  (`invoice-rules.ts:~620-631`); khi có Kho phải đổi sang SRBNB hoặc tài khoản kho.

### 11.3 Việc tối thiểu để Kho chạy cùng bán hàng và kế toán (theo cách ERPNext làm)

1. **Hạ tầng thiếu cần thêm:** cột công ty và tài khoản SRBNB, PPV, SDBNB, chi phí tính vào giá kho; tài khoản và loại cho
   kho; trường mặt hàng và mặc định mặt hàng; chỗ xử lý xung đột mã 33882.
2. **Sổ kho và bảng tồn:** tồn thực, đã đặt mua, giữ cho đơn bán, tồn dự kiến; tính theo đơn vị gốc; chênh lệch giá trị mỗi dòng.
3. **Giá vốn:** FIFO và bình quân sau mỗi lần nhập; hàng đợi; tính lại khi ghi lùi.
4. **Kế toán kho:** bút toán sinh từ chênh lệch giá trị, theo bảng ở [mục 6](#6-kho-nối-với-kế-toán).
5. **Phiếu:** đơn mua, đơn bán, nhập mua, giao hàng (giao từng phần), phiếu kho (xuất dùng, nhập khác, chuyển kho, chuyển
   qua kho đi đường), kiểm kê (kể cả tồn đầu kỳ), trả hàng theo giá phiếu gốc, hoá đơn cập nhật kho.
6. **Chặn tồn âm, khoá sổ kho, ghi lùi ngày** và liên kết với khoá sổ kế toán sẵn có.
7. **Chốt kỳ kho** và hai phép kiểm của phiếu kết chuyển, để tài khoản kho khớp giá trị kho.

### 11.4 Các quyết định chỉ chủ dự án chốt được

Chỉ giữ những chỗ ERPNext trái luật Việt Nam hoặc không có, và thứ tự làm:

| Câu hỏi                      | Lựa chọn và hệ quả                                                                                                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bình quân gia quyền cuối kỳ  | ERPNext không có; giá vốn chỉ chốt cuối tháng nên phiếu xuất trong kỳ chưa có giá thật. Phổ biến ở Việt Nam. Làm thêm hay bỏ.                                                           |
| LIFO                         | ERPNext có; Thông tư 200 không cho dùng, cần kiểm lại trong Thông tư 99/2025 trước khi quyết định khoá hay bỏ LIFO.                                                                     |
| Tài khoản SRBNB và các tài khoản kho còn thiếu | Hệ thống tài khoản TT99 của erp2 không có mã nào tương ứng (33882 đang là tài khoản tạm đầu kỳ). Chọn mã cho SRBNB, PPV, SDBNB, chi phí tính vào giá kho.                  |
| Thứ tự làm                   | Gợi ý bám đường phụ thuộc: danh mục và cột công ty, rồi đơn mua và nhập mua, sổ kho, giao hàng và giá vốn, phiếu kho, kiểm kê và tồn đầu kỳ, trả hàng, phân bổ chi phí, chốt kỳ.       |

Các chỗ còn lại (FIFO hay bình quân sau mỗi lần nhập, ghi lùi ngày, lô và serial, kho cha–con, quy đổi đơn vị, hoá đơn cập
nhật kho, giữ hàng thật) **theo ERPNext**, không cần hỏi lại; kho cha–con erp2 đã làm (kho là cây); quy đổi đơn vị erp2
chưa có bảng, thêm khi làm Kho.

---

## 12. Chỗ chưa chắc

Đã giải bằng đọc mã và test ở lần kiểm 2026-12-04:

- **Giá định mức, phiếu điều chỉnh, báo cáo kiểm tra sổ:** đã đọc mã (`item_standard_cost.py`, `stock_ledger.py`,
  `stock_reconciliation.py`, các báo cáo `stock/report/*`) nên khẳng định có thật trong bản mã trên máy này. Vẫn **chưa đối
  chiếu với bản ERPNext công khai**, vì máy này không có mạng tới nguồn chuẩn; không đoán.
- **Hoá đơn mua khác giá phiếu nhập:** đã giải ở [mục 7.1](#71-phiếu-nhập-hàng-mua-purchase-receipt-và-hoá-đơn-mua-giá-khác-phiếu-nhập)
  kèm danh sách test. Phần "tắt tuỳ chọn thì chênh nằm lại SRBNB" suy ra từ mã, không có test riêng.
- **Trạng thái serial "hết hạn":** không có chỗ nào trong mã tự gán; bốn trạng thái là Đang có, Không còn, Đã giao, Đã dùng
  ([mục 2.6](#26-lô-và-số-serial)).

Còn lại, không kiểm được:

- Không đọc được trên demo (tài khoản demo thiếu quyền, chưa thử lại ngày 2026-12-04): cờ tính giá riêng theo lô của từng
  lô, bảng quy đổi đơn vị chung, bảng mức đặt hàng lại, chuyến giao, cài đặt biến thể. Các phần này chỉ dựa vào mã nguồn.
- Demo chưa có huỷ phiếu kho, ghi lùi ngày, tính lại, chốt kỳ kho, khoá sổ nào (0 phiếu huỷ, 0 việc tính lại, 0 phiếu chốt).
  Các phần đó chỉ dựa vào mã nguồn và bộ test, chưa thấy chạy thật.
- Chưa đọc kỹ: tính giá xuất cho chuyển kho (`get_incoming_outgoing_rate`), Pick List và Putaway Rule ở mức mã, luồng
  `update_stock` chi tiết của hoá đơn bán. Mô tả ở trên cho các phần này là mức tổng quan.
- Mọi đọc trên demo đều chỉ đọc. Không có dữ liệu nào bị tạo hay sửa.
