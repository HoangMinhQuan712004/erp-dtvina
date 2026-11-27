# Phân hệ Kho của ERPNext: báo cáo tìm hiểu

Ngày 2026-11-27. Viết cho chủ dự án erp2 để hiểu ERPNext làm kho thế nào trước khi thiết kế Kho và Kế toán cho erp2.
Đây là tài liệu tham khảo, không phải bản thiết kế.

**Nguồn.** Mã nguồn ERPNext ở `/root/jobs/erpnext/erpnext` (chủ yếu `stock/`, `controllers/stock_controller.py`,
`stock/stock_ledger.py`, `stock/valuation.py`) và bộ test đi kèm. Đối chiếu thêm bằng dữ liệu thật trên máy ERPNext
demo (localhost:8090), chỉ đọc. Chỗ nào chưa kiểm được đều ghi ở [mục 12](#12-chỗ-chưa-chắc).

**Lưu ý về demo.** Từ chiều 2026-11-27, máy demo chứa dữ liệu của **Công ty Cổ phần Cà phê Mộc Lam**: nhà máy rang xay ở
Buôn Ma Thuột, kho phân phối và chuỗi quán. Đây không còn là công ty in ấn tôi lấy ví dụ trong các câu trả lời trước.
Có người đã nạp lại dữ liệu và đổi mật khẩu quản trị, nên các số hiệu phiếu cũ (ACC-SINV-2026-00025…) không còn ứng
với nội dung tôi kể. Mọi ví dụ trong báo cáo này lấy từ dữ liệu cà phê hiện tại.

---

## 0. Tóm tắt

Kho của ERPNext có năm phần, phần sau dựa trên phần trước:

1. **Khai báo:** mặt hàng, kho, đơn vị tính, lô, số serial, cùng các tài khoản kế toán gắn với chúng.
2. **Phiếu:** nhập mua, giao hàng, phiếu kho (xuất dùng, chuyển kho, sản xuất…), kiểm kê, phân bổ chi phí mua, trả hàng.
3. **Sổ kho:** mỗi lần hàng vào hay ra một kho là một dòng sổ. Dòng sổ mang số tồn và giá trị tồn sau giao dịch. Kèm
   theo là một bảng tồn nhanh cho từng cặp mặt hàng–kho, có cả số đã đặt mua, đã giữ cho đơn bán và tồn dự kiến.
4. **Giá vốn:** tính theo nhập trước xuất trước (FIFO), bình quân gia quyền sau mỗi lần nhập, LIFO hoặc giá định mức. Ghi lùi ngày thì
   máy chạy nền tính lại mọi dòng sổ phía sau.
5. **Kế toán:** mỗi dòng sổ kho mang "chênh lệch giá trị". Máy ghi đúng số đó vào sổ cái: một vế là tài khoản của kho,
   vế kia tuỳ loại phiếu. Nhờ vậy giá trị kho và sổ cái luôn khớp.

Có hai điểm phải biết ngay:

- **Phần khó nhất là ghi lùi ngày.** Vì số tồn và giá vốn của mỗi dòng phụ thuộc mọi dòng trước nó, chèn một phiếu vào
  quá khứ làm sai mọi dòng sau. ERPNext giải quyết bằng một việc chạy nền tính lại cả sổ kho lẫn sổ cái, cùng ba lớp
  khoá để hạn chế ghi lùi.
- **Có hai chỗ không khớp với Việt Nam:**
  - ERPNext không có **bình quân gia quyền cuối kỳ** (cả tháng một giá), cách nhiều doanh nghiệp Việt Nam dùng.
  - ERPNext có LIFO, mà Thông tư 200 không cho dùng.

  Riêng hệ thống tài khoản thì demo đã tự khai theo Thông tư 200 (151, 152x, 154, 155, 156, 632x), và ERPNext
  chạy được với cách khai đó.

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
- **Tồn đầu kỳ và giá vốn đầu kỳ (`opening_stock`, `valuation_rate`):** chỉ nhập được lúc tạo mặt hàng. Lưu xong, máy
  tự tạo một phiếu kiểm kê "tồn đầu kỳ" (`item.py:188`).
- **Cho phép tồn âm riêng mặt hàng này.**
- **Số ngày sử dụng (`shelf_life_in_days`):** dùng để tính hạn dùng của lô.
- **Thời hạn bảo hành (`warranty_period`):** ghi hạn bảo hành cho từng số serial lúc giao.
- **Trọng lượng một đơn vị:** chứng từ lấy sang để cộng tổng trọng lượng.

**Lô và serial:** có lô, tự tạo lô, bộ đánh số lô, có hạn dùng, giữ mẫu, có số serial, bộ đánh số serial, tính giá theo
từng serial. Chi tiết ở [mục 2.6](#26-lô-và-số-serial).

**Tồn tối thiểu**

- **Bảng mức đặt hàng lại theo kho:** gồm kho, mức tồn, số lượng đặt, loại yêu cầu. Hằng ngày máy tự tạo yêu cầu vật tư
  khi tồn dự kiến xuống dưới mức, với điều kiện cài đặt kho bật tự đặt hàng lại (`reorder_item.py:21`).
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

**Các trường bị khoá sau khi đã có giao dịch** (`item.py:1248`):

- Không đổi được: có theo dõi tồn, có lô, có serial, có biến thể, có phải hàng khách cấp.
- Phương pháp giá vốn chỉ được đổi từ FIFO sang bình quân gia quyền sau mỗi lần nhập. Không đổi vào hoặc ra khỏi giá định mức.
- Đơn vị tính gốc không đổi được khi đã có sổ kho.

Muốn sửa những thứ này thì phải tạo mặt hàng mới.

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

Mỗi mặt hàng có một **bảng mặc định theo công ty**, mỗi công ty một dòng:

- **chung:** kho mặc định, bảng giá mặc định, tài khoản kho (chỉ dùng khi công ty bật "tài khoản kho theo mặt hàng");
- **mua:** nhà cung cấp mặc định, trung tâm chi phí mua, tài khoản chi phí, tài khoản chênh lệch giá mua;
- **bán:** trung tâm chi phí bán, tài khoản doanh thu, tài khoản giá vốn.

Nhóm hàng và thương hiệu có bảng giống hệt.

Khi lập phiếu, máy tra mặc định theo thứ tự **mặt hàng → nhóm hàng → thương hiệu → công ty** (`get_item_details.py:514`).
Hai điểm dễ nhầm:

- **Nhóm hàng chỉ xét nhóm trực tiếp, không leo lên nhóm cha** (`item_group.py:89`, tôi đã kiểm lại code).
- **Thuế thì có leo:** máy thử thuế của mặt hàng trước, rồi lần lượt nhóm hàng và các nhóm cha
  (`get_item_details.py:945`).

Mặt hàng mới chưa có dòng mặc định thì lúc lưu, máy chép dòng từ nhóm hàng sang.

### 2.4 Kho

**Cấu trúc**

- Kho xếp thành **cây**. Kho nhóm chỉ để gom, không dùng được trong giao dịch.
- Tên kho tự gắn đuôi viết tắt công ty, ví dụ "Kho cà phê nhân - MLC".
- **Không đổi tên và không gộp được kho.**

**Tài khoản kho.** Chỉ dùng khi công ty bật kế toán kho thường xuyên (perpetual inventory). Máy tìm theo thứ tự
(`stock/__init__.py:67`):

1. tài khoản của chính kho;
2. tài khoản của kho cha gần nhất;
3. tài khoản kho mặc định của công ty;
4. tài khoản loại "Tồn kho" duy nhất của công ty.

Không tìm được thì báo lỗi. Đổi tài khoản của một kho đã có sổ thì máy chỉ cảnh báo, không chặn.

**Các loại kho đặc biệt**

- **Kho đi đường (loại "Transit"):** chứa hàng đang chuyển giữa hai nơi.
- **Kho hàng lỗi:** chứa hàng bị từ chối lúc nhận. Phiếu soạn hàng bỏ qua kho này.
- **Kho gắn khách hàng:** chỉ dùng cho hàng khách gửi gia công.

**Ngừng dùng và xoá**

- Ngừng dùng kho chỉ được khi tồn bằng 0.
- Xoá kho bị chặn khi còn bất kỳ con số tồn nào, còn dòng sổ kho, hoặc còn kho con.
- Đổi kho thường thành kho nhóm bị chặn khi kho đã có sổ.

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

### 2.5 Đơn vị tính và quy đổi

**Danh mục đơn vị tính.** Mỗi đơn vị có tên, ký hiệu, nhóm đơn vị (khối lượng, thể tích…) và cờ **phải là số nguyên**.
Bật cờ này thì phiếu nhập số lẻ bị từ chối (`transaction_base.py:638`).

**Hai lớp quy đổi**

- **Bảng quy đổi chung** giữa hai đơn vị cùng nhóm, ví dụ 1 kg = 1.000 g.
- **Bảng quy đổi trên từng mặt hàng**, ví dụ 1 thùng = 24 gói. Dòng của đơn vị gốc luôn có hệ số 1. Hệ số để trống thì
  máy tự dò từ bảng chung, kể cả tra ngược hoặc qua một đơn vị trung gian.

**Quy tắc vàng: sổ kho, bảng tồn và mọi báo cáo kho chỉ tính bằng đơn vị gốc.** Phiếu ghi đơn vị khác thì máy tính
`số lượng theo đơn vị gốc = số lượng × hệ số` trước khi ghi sổ. Giá vốn cũng tính cho mỗi đơn vị gốc.

Các báo cáo có tuỳ chọn hiển thị lại theo một đơn vị khác. Một cài đặt kho cho phép chỉ chọn những đơn vị đã khai trên
mặt hàng. Ba cài đặt khác cho phép gõ thẳng số lượng theo đơn vị gốc trên phiếu bán, phiếu mua và phiếu kho.

### 2.6 Lô và số serial

**Lô**

- Mỗi lô có mã, mặt hàng, ngày sản xuất, **hạn dùng** (ngày sản xuất + số ngày sử dụng), nhà cung cấp, số lượng còn.
- Mã lô tự sinh theo bộ đánh số của mặt hàng (demo dùng dạng `TP-GD-H-1kg-.YY.MM.-.###`), rồi tới bộ chung trong cài
  đặt kho.
- Lô tách được thành nhiều lô.

**Số serial**

- Mỗi cái hàng có một mã riêng.
- Trạng thái serial do sổ kho tự đổi: nhập vào là đang có, giao đi là đã giao, đưa vào sản xuất là đã dùng.
- Khi giao, máy tự ghi hạn bảo hành.
- Người dùng không sửa tay được kho hay trạng thái của serial.

**Trên phiếu:** mỗi dòng có lô hoặc serial kèm một **gói lô/serial** (Serial and Batch Bundle) ghi rõ lấy hay nhập lô
nào, bao nhiêu.

- Lúc xuất, máy tự chọn lô theo nhập trước, nhập sau, hoặc hạn gần trước. Lô đã hết hạn bị loại.
- Trả hàng phải trả đúng lô hoặc serial của phiếu gốc.
- Một công tắc tổng trong cài đặt kho bật hoặc tắt cả tính năng lô và serial.

Demo: 69/136 mặt hàng quản lý theo lô có hạn dùng (365 ngày, riêng cà phê nhân 720 ngày), không mặt hàng nào có serial.
Ví dụ phiếu giao `MAT-DN-2026-00319` lấy 12 gói từ lô tạo trước và 36 gói từ lô tạo sau, đúng kiểu nhập trước xuất trước.

### 2.7 Chiều tồn kho (Inventory Dimension)

Dùng để theo dõi tồn theo thêm một chiều ngoài mặt hàng và kho, ví dụ dự án, kệ, chủ sở hữu hàng, mà không phải lập kho
giả. Khai báo xong, máy tự thêm trường đó vào các phiếu kho và vào sổ kho. Có thể chặn tồn âm riêng theo từng giá trị của
chiều. Demo không dùng.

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

**Kiểm kê ghi khác.** Phiếu kiểm kê ghi dòng có số lượng thay đổi bằng 0, tồn sau giao dịch bằng đúng số đếm, giá bằng
giá nhập tay. Nghĩa là nó **đặt lại** số dư chứ không cộng hay trừ.

**Huỷ phiếu** (`stock_ledger.py:232`):

1. Đánh dấu "đã huỷ" mọi dòng gốc.
2. Ghi thêm dòng đảo dấu, cũng mang dấu "đã huỷ".
3. Mọi phép tính số dư bỏ qua cả hai loại dòng này; chúng chỉ còn để tra vết.
4. Số lượng các dòng sau được dịch lại ngay. Giá vốn các dòng sau để việc chạy nền tính lại ([mục 5](#5-ghi-lùi-ngày-tính-lại-và-khoá-sổ)).

Dòng sổ không bao giờ bị sửa tay.

### 3.2 Bảng tồn nhanh (Bin)

Mỗi cặp mặt hàng–kho có một dòng giữ sẵn:

| Con số                     | Nghĩa                                  | Ai làm đổi                  |
| -------------------------- | -------------------------------------- | --------------------------- |
| Tồn thực                   | Đang có trong kho, lấy từ dòng sổ cuối | Mọi phiếu có ghi sổ kho     |
| Đã đặt mua                 | Đơn mua còn chờ nhận (theo đơn vị gốc) | Đơn mua, phiếu nhập         |
| Đã yêu cầu                 | Yêu cầu vật tư chưa thành đơn          | Yêu cầu vật tư              |
| Kế hoạch sản xuất          | Lệnh sản xuất chưa làm xong            | Lệnh sản xuất               |
| Giữ cho đơn bán            | Đơn bán chưa giao                      | Đơn bán, phiếu giao         |
| Giữ cho sản xuất, gia công | Nguyên liệu đã dành cho lệnh           | Lệnh sản xuất, đơn gia công |

**Tồn dự kiến = tồn thực + đã đặt mua + đã yêu cầu + kế hoạch sản xuất − giữ cho đơn bán − giữ cho sản xuất và gia
công** (`bin.py:100`). Câu hỏi "còn bán hay dùng được bao nhiêu" dựa vào con số này. Báo cáo tồn dự kiến còn trừ thêm
hàng giữ cho bán lẻ tại quầy.

Bảng tồn không cộng dồn mà mỗi lần được **tính lại** từ các chứng từ còn mở. Vì thế lệch thì sửa được bằng cách tính lại.

Ví dụ demo, mặt hàng `HH-PHIN-INOX`: tồn thực 3, giữ cho đơn bán 324, tồn dự kiến −321. Đơn bán đã nhận nhiều hơn số
đang có. Đây chính là chỗ phòng mua phải nhìn để đặt hàng.

---

## 4. Giá vốn

### 4.1 Chọn phương pháp

Máy lấy phương pháp ghi trên mặt hàng. Để trống thì lấy của **công ty**, và chỉ khi không biết công ty mới lấy cài đặt
kho (`stock/utils.py:524`, đã kiểm lại). Demo: cài đặt kho ghi bình quân gia quyền sau mỗi lần nhập, nhưng công ty ghi FIFO, nên mọi mặt hàng
thực tế chạy FIFO.

Bốn phương pháp:

- **Nhập trước xuất trước (FIFO):** máy giữ một hàng đợi `[số lượng, giá]`. Nhập thì thêm vào cuối hàng đợi; nếu cùng
  giá với phần cuối thì cộng dồn. Xuất thì lấy dần từ đầu hàng đợi.
- **Bình quân gia quyền sau mỗi lần nhập** (còn gọi là bình quân liên hoàn; ERPNext gọi là Moving Average, dịch máy
  thành "bình quân di động"): mỗi lần nhập tính lại giá bình quân = (tồn trước × giá trước + số nhập × giá nhập) / tồn mới.
  Xuất thì giữ nguyên giá. Nếu tồn trước ≤ 0 thì giá mới bằng giá nhập.
- **Nhập sau xuất trước (LIFO):** như FIFO nhưng lấy từ cuối hàng đợi. Thông tư 200 không cho dùng.
- **Giá định mức (Standard Cost):** mỗi mặt hàng có giá định mức kèm ngày hiệu lực. Mọi nhập xuất định giá bằng giá này.
  Phần chênh giữa giá mua và giá định mức đi vào tài khoản chênh lệch giá mua. Ưu điểm: ghi lùi ngày không phải tính lại.
  Nhược điểm: cấm ghi lùi trước ngày hiệu lực của giá định mức mới nhất. Phần này có trong bản ERPNext ở máy này, tôi chưa
  đối chiếu với bản ERPNext công khai.

**Không có bình quân gia quyền cuối kỳ** (cả tháng tính một giá, cuối tháng mới chốt). Chuẩn mực kế toán Việt Nam
số 02 cho tính bình quân gia quyền theo hai cách: theo thời kỳ, hoặc mỗi khi nhập một lô hàng về. ERPNext chỉ có cách thứ
hai. Đây là cách nhiều doanh nghiệp
Việt Nam và phần mềm MISA dùng.

### 4.2 Ví dụ thật: nguyên liệu RM-EXCELSA ở Kho rang mộc (FIFO)

Đây là các dòng sổ kho thật trên demo, tôi đã tự đọc lại qua API:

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
  126.095,97/kg. Kho đích nhận đúng giá trị kho nguồn xuất ra.
- STE-67 nhập cùng giá 125.972 với lớp đang có, nên máy cộng dồn vào lớp đó chứ không thêm lớp mới.
- Cột "giá vốn một đơn vị" trên dòng sổ chỉ là giá trị tồn chia số tồn (126.086,71 sau STE-24). Giá xuất thật lấy từ
  hàng đợi.

### 4.3 Giá nhập lấy ở đâu

- **Mua hàng:** (thành tiền + thuế không được khấu trừ + phí phân bổ + chênh lệch theo hoá đơn) / số lượng theo đơn vị
  gốc (`buying_controller.py:723`).
- **Chuyển kho:** kho đích nhận đúng giá trị kho nguồn xuất ra, cộng chi phí thêm nếu có. Đổi giá ở kho nguồn thì giá ở
  kho đích đổi theo.
- **Sản xuất, đóng gói lại:** thành phẩm nhận đúng giá trị nguyên liệu tiêu hao, cộng chi phí thêm.
- **Kiểm kê:** giá nhập tay trên phiếu.

### 4.4 Trả hàng

- **Trả hàng bán** (có ghi phiếu gốc): hàng nhập lại kho đúng **giá vốn lúc bán**, không theo giá hiện tại.
- **Trả hàng mua:** hàng xuất ra đúng giá lúc nhận. Với FIFO, máy tìm đúng lớp có giá đó trong hàng đợi để rút.
- **Ngoại lệ:** mặt hàng tính bình quân gia quyền sau mỗi lần nhập, không có lô hay serial thì trả ở giá bình quân hiện tại.
- **Trả không ghi phiếu gốc:** lấy giá theo phương pháp tại thời điểm trả.

### 4.5 Lô và serial

- Lô bật "tính giá riêng theo lô" thì xuất theo giá bình quân của riêng lô đó. Không bật thì dùng chung giá của mặt hàng.
- Serial bật "tính giá theo serial" thì xuất đúng giá lúc serial đó được nhập.

Demo: hàng có lô không có hàng đợi; giá chạy kiểu bình quân. Ví dụ cà phê nhân NX-R-S18 sau khi nhập 2.826 kg giá
115.772 có giá bình quân 117.055,52.

### 4.6 Tồn âm

**Mặc định không cho tồn âm.** Phiếu xuất quá số đang có tại thời điểm của phiếu bị chặn với lỗi "cần thêm X đơn vị".
Máy kiểm cả về sau: chèn một phiếu xuất lùi ngày mà làm một thời điểm phía sau bị âm cũng bị chặn. Phép kiểm có tính cả
hàng đang giữ cho đơn bán.

**Khi cho phép tồn âm** (cài đặt kho, hoặc riêng từng mặt hàng):

- Với FIFO, hàng đợi giữ một lớp âm. Lúc nhập bù, lớp âm được lấp trước.
- Giá dùng cho lúc âm lấy lần lượt: giá dòng sổ trước, rồi giá vốn khai trên mặt hàng, rồi giá bán chuẩn, rồi giá mua
  trong bảng giá.
- Không có giá nào mà công ty bật kế toán kho thì báo lỗi "thiếu giá vốn".

Ví dụ trong bộ test ERPNext: nhập 10 giá 10, xuất 15 thì tồn −5 và giá trị −50. Nhập tiếp 15 giá 15 thì tồn 5 giá trị 75,
chênh lệch giá trị +175.

---

## 5. Ghi lùi ngày, tính lại và khoá sổ

### 5.1 Việc tính lại giá vốn (Repost Item Valuation)

**Khi nào máy tạo việc.** Sau khi xác nhận hoặc huỷ một phiếu, nếu cùng cặp mặt hàng–kho đã có dòng sổ mang ngày giờ sau
đó. Huỷ phiếu thì luôn tạo việc.

**Ngay lúc xác nhận**, máy chỉ tính đúng các dòng của chính phiếu đó và dịch số lượng các dòng sau. Giá vốn của các dòng
sau để việc chạy nền tính.

**Việc chạy nền làm:**

1. Duyệt lại từng dòng sổ kho của cặp mặt hàng–kho từ thời điểm bị chèn trở đi. Tính lại tồn, giá, giá trị, hàng đợi;
   khoá từng lô 500 dòng.
2. Lan sang các cặp phụ thuộc. Chuyển kho thì lan sang kho đích; sản xuất thì lan sang thành phẩm. Cứ thế lan tiếp.
3. Ghi lại giá mới vào dòng của các phiếu bị ảnh hưởng.
4. Cập nhật bảng tồn.
5. Nếu công ty bật kế toán kho: dựng lại bút toán của mọi phiếu bị ảnh hưởng, so với sổ cái; khác thì xoá đi ghi lại.

**Lịch chạy.** Mặc định mỗi giờ một lần, xử lý tuần tự. Có thể bật chạy song song (4 việc, mỗi 15 phút) và giới hạn
khung giờ chạy. Lỗi tạm thời thì tự chạy lại; lỗi khác thì báo lỗi và gửi thư cho quản lý kho. Tiến độ được lưu lại để
chạy tiếp từ chỗ dừng.

**Trong lúc còn việc chưa xong,** mọi báo cáo kho hiện cảnh báo "đang tính lại giá vốn, số liệu có thể sai".

Ví dụ lan truyền trong bộ test (`test_stock_ledger_entry.py:116`):

- Kiểm kê ngày 10/4 ở kho A: 50 cái giá 100.
- Chuyển 10 cái sang kho B ngày 30/4, đóng gói lại ngày 5/5.
- Sau đó thêm một phiếu kiểm kê lùi về ngày 12/4 với giá 150.
- Kết quả: giá chuyển kho thành 150, giá bình quân ở kho B thành 175, thành phẩm thành 790.

### 5.2 Các lớp khoá

1. **Ngày khoá sổ kho, hoặc khoá mọi phiếu cũ hơn N ngày.** Phiếu có ngày trước mốc bị chặn, trừ một vai trò được phép.
2. **Vai trò được ghi lùi ngày.** Nếu có đặt, người khác vai trò đó không được tạo phiếu có ngày giờ sớm hơn dòng cuối
   của cặp mặt hàng–kho.
3. **Ngày khoá sổ kế toán của công ty.** Việc tính lại cũng không được chạm vào trước ngày này.
4. **Phiếu chốt kỳ kho (Stock Closing Entry):**
   - chụp số dư theo mặt hàng, kho và lô tới một ngày;
   - báo cáo đọc số đầu kỳ từ đây thay vì quét cả sổ;
   - các phiếu chốt nối tiếp nhau, không chồng lên nhau;
   - đi cùng phiếu kết chuyển cuối kỳ kế toán thì mọi phiếu kho trước ngày chốt bị chặn, tới khi huỷ phiếu kết chuyển.
5. **Phiếu điều chỉnh (kiểm kê loại "điều chỉnh"):** đặt lại giá trị tồn từ một ngày mà không phải tính lại kỳ cũ đã
   đóng. Dùng khi phát hiện sai ở kỳ đã khoá.

Demo chưa dùng lớp khoá nào và chưa có lần tính lại nào.

---

## 6. Kho nối với kế toán

**Bật hay tắt** bằng cờ kế toán kho thường xuyên trên công ty. Demo bật.

**Nguyên tắc** (`base_stock_gl_composer.py:28`). Mỗi dòng sổ kho sinh hai vế sổ cái bằng đúng chênh lệch giá trị của nó:

- một vế vào tài khoản của kho;
- vế kia vào tài khoản đối ứng của dòng phiếu.

Nhập thì Nợ tài khoản kho, xuất thì Có tài khoản kho. Vì số tiền lấy thẳng từ sổ kho, giá vốn được tính lại thì bút
toán cũng được dựng lại theo.

Đối ứng theo từng loại phiếu, kèm bút toán thật trên demo:

| Phiếu                         | Bút toán                                                                                 | Demo                                                                |
| ----------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Phiếu nhập mua                | Nợ tài khoản kho / Có "hàng đã nhận chưa có hoá đơn"                                     | MAT-PRE-2026-00001: Nợ 1521 / Có 33882, 463.863.487                 |
| Hoá đơn mua (sau phiếu nhập)  | Nợ "hàng đã nhận chưa có hoá đơn" + Nợ thuế đầu vào / Có phải trả                        |                                                                     |
| Hoá đơn mua có cập nhật kho   | Nợ tài khoản kho thẳng / Có phải trả                                                     | 33 hoá đơn mua cho các quán                                         |
| Phiếu giao hàng               | Nợ giá vốn / Có tài khoản kho                                                            | MAT-DN-2026-00001: Nợ 6321 / Có 155 và 156 (hai kho, hai tài khoản) |
| Xuất dùng                     | Nợ tài khoản chi phí chọn trên dòng / Có tài khoản kho                                   | MAT-STE-2026-00004 xuất nguyên liệu cho quán Quận 1, đối ứng 6321   |
| Chuyển kho                    | Cùng tài khoản thì không ghi gì; khác thì Nợ tài khoản kho đích / Có tài khoản kho nguồn |                                                                     |
| Sản xuất                      | Nợ kho thành phẩm / Có kho nguyên liệu, cộng chi phí thêm                                | MAT-STE-2026-00026 có Có 622 (nhân công) 432.000                    |
| Kiểm kê định kỳ               | Chênh lệch vào tài khoản điều chỉnh tồn kho của công ty                                  | Tài khoản 6322 trên demo                                            |
| Kiểm kê tồn đầu kỳ            | Nợ các tài khoản kho / Có tài khoản tạm số dư đầu kỳ                                     | MAT-RECO-2026-00001: Có 33884, 8.762.690.031                        |
| Trả hàng bán vào kho phế liệu | Nợ 1528 / Có 6321                                                                        | MAT-DN-2026-00270: 2.831.736                                        |

**Hàng đã giao chưa lập hoá đơn.** Đây là tuỳ chọn, mặc định tắt và demo cũng tắt. Khi bật, phiếu giao ghi Nợ một tài
khoản tạm thay cho giá vốn; tới khi lập hoá đơn bán, máy mới chuyển từ tài khoản tạm sang giá vốn. Mục đích là cho giá
vốn rơi đúng kỳ với doanh thu.

**Chênh lệch giá mua.** Nếu giá trên phiếu nhập khác giá trị thực vào kho thì máy ghi một dòng chênh lệch. Có tuỳ chọn
lấy giá hoá đơn mua để sửa lại giá nhập của phiếu nhập. Tôi chưa chắc chuyện gì xảy ra khi tắt tuỳ chọn đó mà giá hoá đơn
khác giá phiếu nhập; nhiều khả năng phần chênh nằm lại ở tài khoản "hàng đã nhận chưa có hoá đơn".

**Đối chiếu.** Báo cáo "so sánh giá trị kho và tài khoản" so từng phiếu: tổng chênh lệch giá trị trên sổ kho với số
phát sinh của các tài khoản kho trên sổ cái. Có thêm việc hằng tuần tự quét chỗ lệch và tạo việc tính lại.

**Tắt kế toán kho thường xuyên:** sổ kho, giá vốn, bảng tồn vẫn chạy bình thường, chỉ không sinh bút toán nào. Kế toán
phải tự hạch toán kho theo cách kiểm kê định kỳ.

---

## 7. Các phiếu

### 7.1 Phiếu nhập hàng mua (Purchase Receipt)

**Dùng khi** kho nhận hàng nhà cung cấp giao, trước hoặc cùng lúc với hoá đơn.

**Mỗi dòng** có số nhận, số chấp nhận, số từ chối, kho nhận, kho hàng lỗi. Ngoài ra là các phần lô/serial, kiểm tra chất
lượng, quy tắc cất hàng.

**Kiểm khi lưu**

- Số nhận phải bằng chấp nhận cộng từ chối. Có từ chối thì bắt buộc có kho hàng lỗi, và kho này phải khác kho nhận.
- Không ghi ngày tương lai.
- Nhà cung cấp, mặt hàng, đơn vị phải khớp đơn mua.
- Đơn mua đang tạm giữ hoặc đã đóng thì bị chặn.
- Tuỳ chọn bắt buộc phải có đơn mua.
- Tuỳ chọn giữ nguyên giá theo đơn mua (demo bật).
- Mặt hàng bắt buộc kiểm tra chất lượng thì phiếu kiểm phải đã xác nhận mới cho xác nhận phiếu nhập.

**Nhận vượt.** Nhận vượt đơn mua chỉ được trong % cho phép. Vượt hơn thì bị chặn, trừ vai trò được phép. Demo để 0%.

**Khi xác nhận**

1. Cộng số đã nhận vào đơn mua.
2. Ghi sổ kho: hàng chấp nhận vào kho nhận, hàng từ chối vào kho hàng lỗi (mặc định giá 0).
3. Ghi sổ cái.
4. Tính lại các dòng sổ sau nếu có.

**Trạng thái:** Nháp, Chờ lập hoá đơn, Đã lập hoá đơn một phần, Hoàn thành, Trả hàng, Đã huỷ, Đã đóng.

**Tạo từ** đơn mua (chỉ phần chưa nhận). **Tạo tiếp được:** hoá đơn mua, trả hàng (kể cả trả riêng phần từ chối), phiếu
chuyển kho, phân bổ chi phí mua.

Demo: 11 phiếu. Chuỗi thật:

- đơn mua `PUR-ORD-2026-00002` của HTX cà phê Ea Tân;
- phiếu nhập `MAT-PRE-2026-00001`: 2.826 + 1.105 kg, mỗi dòng có phiếu kiểm tra chất lượng;
- hoá đơn `ACC-PINV-2026-00035`, đã trả.

### 7.2 Phiếu giao hàng (Delivery Note)

**Dùng khi** xuất hàng giao khách, trừ kho, tính giá vốn.

**Kiểm**

- Khách, mặt hàng, đơn vị phải khớp đơn bán. Đơn bán đang tạm giữ hoặc đã đóng thì bị chặn.
- Kiểm hạn mức nợ của khách.
- Không đủ tồn thì bị chặn.
- Nếu có hàng giữ cho đơn bán thì phải lấy đúng kho đã giữ.
- Đã đóng gói thì số đóng gói phải bằng số giao.

**Giao từng phần** là mặc định: lập phiếu giao từ đơn bán chỉ lấy phần còn thiếu. % đã giao của đơn bán tính theo tổng
số lượng. Ví dụ thật:

- đơn `SAL-ORD-2026-00106`: dòng 1 đặt 30, dòng 2 đặt 18;
- phiếu giao `MAT-DN-2026-00281` giao 24 của dòng 1;
- đơn còn ở trạng thái "Chờ giao và lập hoá đơn", đã giao 24/48 = 50%.

**Combo (Product Bundle).** Mặt hàng combo phải là hàng không theo dõi tồn. Lúc lưu phiếu giao, máy bung combo thành các
hàng con, rồi chỉ trừ kho các hàng con.

**Khi xác nhận**

1. Cộng số đã giao vào đơn bán.
2. Trừ kho theo giá vốn, kèm lô/serial.
3. Ghi sổ cái: Nợ giá vốn, Có tài khoản kho.

**Huỷ** bị chặn nếu đã có hoá đơn bán trỏ tới phiếu này.

**Tạo tiếp được:** hoá đơn bán, trả hàng, phiếu đóng gói, lô hàng gửi, chuyến giao.

### 7.3 Phiếu kho (Stock Entry)

Một loại phiếu dùng cho nhiều mục đích:

| Mục đích                      | Làm gì                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------- |
| Xuất dùng                     | Trừ kho, chi phí vào tài khoản chọn trên dòng (bắt buộc có khi bật kế toán kho) |
| Nhập khác                     | Cộng kho, phải có giá nhập                                                      |
| Chuyển kho                    | Trừ kho nguồn, cộng kho đích theo cùng giá trị                                  |
| Chuyển qua kho đi đường       | Phiếu 1 chuyển vào kho Transit; phiếu 2 nhận từ đó, không nhận quá số đã gửi    |
| Đóng gói lại (Repack)         | Hàng nguồn thành hàng đích, giá đích bằng giá trị hàng nguồn                    |
| Sản xuất, tháo dỡ             | Theo lệnh sản xuất: trừ nguyên liệu, nhập thành phẩm                            |
| Gia công, nhận hàng khách cấp | Gửi vật tư đi gia công, nhận vật tư khách gửi                                   |

**Chi phí thêm** (bốc xếp, nhân công) cộng thẳng vào giá nhập của phiếu.

Demo có 573 phiếu: 376 sản xuất, 174 xuất dùng, 22 chuyển kho, 1 gửi gia công. Chuỗi đi đường thật:
`MAT-STE-2026-00044` chuyển từ kho thành phẩm nhà máy vào kho "Hàng đi đường", rồi `MAT-STE-2026-00054` nhận vào Kho
trung chuyển Hà Nội.

### 7.4 Kiểm kê (Stock Reconciliation)

Có ba mục đích:

- **Tồn đầu kỳ:** chỉ dùng cho cặp mặt hàng–kho chưa có giao dịch nào. Đối ứng là tài khoản tạm số dư đầu kỳ.
- **Kiểm kê định kỳ:** nhập số đếm, có thể cả giá. Chênh lệch vào tài khoản điều chỉnh tồn kho.
- **Điều chỉnh:** đặt lại giá trị theo báo cáo đối chiếu, không đếm số lượng ([mục 5.2](#52-các-lớp-khoá)).

Dòng nào không khác sổ thì máy tự bỏ. Không còn dòng nào khác thì báo lỗi. Máy ghi phần chênh chứ không ghi số tuyệt đối.

Demo: 2 phiếu tồn đầu kỳ ngày 30/09, trị giá 8,76 tỷ và 0,63 tỷ. Chưa có lần kiểm kê định kỳ nào.

### 7.5 Phân bổ chi phí mua (Landed Cost Voucher)

**Dùng khi** cước vận chuyển, thuế nhập khẩu, bốc xếp về sau mới có hoá đơn.

**Cách làm:** chọn các phiếu nhập đã xác nhận (hoặc hoá đơn mua có cập nhật kho), nhập các khoản chi phí, chia theo số
lượng, theo giá trị, hoặc chia tay.

**Khi xác nhận,** phiếu này **không tạo phiếu kho mới** mà sửa giá nhập của phiếu nhập cũ: ghi lại sổ kho và sổ cái của
phiếu nhập đó, rồi tính lại các dòng sau. Demo chưa dùng.

### 7.6 Trả hàng

Trả hàng dùng chung một cơ chế: lập phiếu cùng loại với phiếu gốc, đánh dấu "trả lại", ghi phiếu gốc, số lượng âm.

**Kiểm**

- Không trả quá phần còn lại sau các lần trả trước.
- Ngày trả phải sau ngày của phiếu gốc.
- Hàng có lô hay serial phải trả đúng lô hay serial cũ.

**Giá:** theo [mục 4.4](#44-trả-hàng).

**Trả hàng bán**

- Hàng về kho. Có thể chọn kho mặc định cho hàng trả, khác kho gốc.
- Đánh dấu "lập hoá đơn giảm" thì máy tự tạo hoá đơn giảm trừ cho phần đã lập hoá đơn.
- Hoá đơn trả hàng không có cập nhật kho thì chỉ giảm doanh thu, không nhập lại kho.

Demo: 3 phiếu trả hàng ngày 20/11 nhập vào **Kho phế liệu** (hàng trả bị coi là phế liệu), kèm hoá đơn giảm trừ.

### 7.7 Hoá đơn có "cập nhật kho"

Hoá đơn bán hoặc hoá đơn mua đánh dấu cập nhật kho thì tự trừ hoặc cộng kho, thay cho phiếu giao hoặc phiếu nhập. Một
phiếu vừa ghi công nợ vừa ghi kho. Khi đó dòng của hoá đơn không được trỏ tới phiếu giao hay phiếu nhập đã có.

Demo dùng cách này cho 33 hoá đơn mua sữa và nguyên liệu nhập thẳng vào kho quán, không qua đơn mua.

### 7.8 Yêu cầu vật tư và tự đặt hàng lại

**Loại yêu cầu:** mua, chuyển kho, xuất dùng, sản xuất, gia công, khách cấp. Xác nhận yêu cầu chỉ cộng vào số "đã yêu
cầu", không ghi sổ kho.

**Tạo tiếp được:** đơn mua, yêu cầu báo giá, phiếu kho, phiếu soạn hàng.

**Tự động:** hằng ngày máy xét mức đặt hàng lại của từng mặt hàng và kho. Tồn dự kiến ≤ mức thì gom thành yêu cầu, tự
xác nhận, có thể gửi thư cho người phụ trách mua.

Demo: 4 yêu cầu mua, đều đã nhận đủ, không cái nào tự tạo.

### 7.9 Giữ hàng cho đơn bán (Stock Reservation)

Bật trong cài đặt kho. Tính năng này và cho phép tồn âm không bật cùng lúc được.

**Cách giữ:** giữ một số lượng, hoặc đúng lô hay serial, ở một kho cho một dòng đơn bán đã xác nhận. Số giữ được tối đa
là phần nhỏ hơn giữa (tồn còn trống) và (số đặt − đã giao − đã giữ). Có thể giữ một phần.

**Hiệu lực**

- Hàng đã giữ thì phiếu giao của đơn khác không lấy được.
- Phiếu giao của đúng đơn đó phải lấy từ kho đã giữ.

**Tự giữ** được lúc xác nhận đơn bán, hoặc lúc nhận hàng mua về cho đơn bán. Demo tắt.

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

Cả hai đều không ghi sổ kho.

---

## 8. Cài đặt kho (Stock Settings)

**Chung**

- Cách đặt mã mặt hàng.
- Nhóm hàng và đơn vị tính mặc định cho mặt hàng mới.
- Phương pháp giá vốn mặc định. Lưu ý là phương pháp của công ty được ưu tiên hơn.
- Hiện ô quét mã vạch trên phiếu.

**Giá:** tự ghi giá trên phiếu vào bảng giá khi bảng giá chưa có, hoặc cập nhật giá đã có.

**Tồn âm:** cho phép tồn âm toàn hệ thống; cho phép lô bị âm.

**Đặt hàng lại:** bật việc tự tạo yêu cầu vật tư; gửi thư khi tạo.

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

- Cấm chuyển kho từ một kho sang chính nó.
- Giao dịch nội bộ theo giá người dùng nhập.
- Chỉ cho chọn đơn vị đã khai trên mặt hàng.
- Cho sửa số lượng theo đơn vị gốc trên phiếu bán, mua, kho.

Ngoài ra còn **cài đặt tính lại giá vốn**: khung giờ chạy, số việc chạy song song, vai trò nhận báo lỗi, tự quét chỗ lệch.

Demo đang chọn:

- nhập lô ngay trên dòng phiếu, tự tạo gói lô khi xuất;
- chặn khi chưa có phiếu kiểm chất lượng, chỉ cảnh báo khi phiếu kiểm không đạt;
- bật tự đặt hàng lại nhưng không mặt hàng nào có mức đặt;
- không cho tồn âm, không dung sai vượt, không giữ hàng, không khoá sổ.

---

## 9. Báo cáo kho

| Báo cáo                          | Trả lời câu hỏi                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------- |
| Sổ kho chi tiết                  | Mặt hàng này vào ra lúc nào, bao nhiêu, tồn và giá sau mỗi lần                  |
| Tồn kho (nhập, xuất, tồn)        | Đầu kỳ, nhập, xuất, cuối kỳ theo mặt hàng và kho, có giá trị                    |
| Tồn theo kho                     | Mỗi kho đang giữ bao nhiêu                                                      |
| Tuổi tồn kho                     | Hàng nằm kho bao lâu, bao nhiêu tiền ở nhóm 0–30, 30–60, 60–90 ngày…            |
| Tồn dự kiến                      | Tồn thực, đặt mua, giữ, tồn dự kiến, mức đặt lại, còn thiếu bao nhiêu           |
| Hàng sắp thiếu                   | Mặt hàng có tồn dự kiến âm                                                      |
| Hàng đang giữ                    | Giữ cho đơn nào, bao nhiêu                                                      |
| So sánh giá trị kho và tài khoản | Sổ kho và sổ cái có lệch ở phiếu nào không                                      |
| Các báo cáo kiểm tra sổ          | Dòng sổ nào có tồn, giá hay hàng đợi sai so với cách tính độc lập; tạo việc sửa |
| Truy vết lô và serial            | Lô hoặc serial này đi từ đâu tới đâu, còn hạn bao lâu                           |

---

## 10. Demo đang dùng gì: tín hiệu về những gì một doanh nghiệp thật cần

Dữ liệu cà phê Mộc Lam (30/09 đến 27/11/2026) cho thấy một doanh nghiệp sản xuất và bán lẻ cỡ vừa dùng tới đâu:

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

**Không dùng:**

- số serial;
- quy đổi đơn vị (mỗi biến thể tồn bằng "Gói");
- phân bổ chi phí mua;
- giữ hàng, soạn hàng, đóng gói, quy tắc cất hàng, combo;
- chiều tồn kho, khoá sổ, ghi lùi ngày.

Quy mô: 136 mặt hàng, 19 kho, 223 bảng tồn, khoảng 5.200 dòng sổ kho trong 2 tháng.

---

## 11. Đối chiếu với erp2 và các điểm cần chủ dự án chốt

**erp2 hiện có:**

- Đơn vị tính: tên, phải là số nguyên.
- Nhóm hàng: tên.
- Kho: tên, địa chỉ.
- Mặt hàng: tên, nhóm, đơn vị tính, hàng hoá hoặc dịch vụ, giá bán chuẩn, chiết khấu tối đa, kho mặc định, mô tả, ghi chú,
  ảnh.

erp2 chưa có phiếu nào, chưa có sổ kho, chưa có giá vốn.

**Tối thiểu để kho chạy cùng bán hàng và kế toán** (theo cách ERPNext làm):

1. **Sổ kho và bảng tồn:** tồn thực, đã đặt mua, giữ cho đơn bán, tồn dự kiến. Sổ tính theo đơn vị gốc.
2. **Giá vốn:** một phương pháp hợp lệ ở Việt Nam, chênh lệch giá trị trên mỗi dòng sổ.
3. **Kế toán kho:** mỗi kho một tài khoản; tài khoản doanh thu và giá vốn theo mặt hàng hoặc nhóm hàng; bút toán sinh từ
   chênh lệch giá trị.
4. **Phiếu:** nhập mua, giao hàng (giao từng phần), chuyển kho, xuất dùng, kiểm kê (kể cả tồn đầu kỳ), trả hàng theo giá
   phiếu gốc.
5. **Chặn tồn âm, và khoá sổ kho.**

**Các quyết định chỉ chủ dự án chốt được:**

| Câu hỏi                   | Lựa chọn và hệ quả                                                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phương pháp giá vốn       | FIFO (như demo); bình quân gia quyền sau mỗi lần nhập (ERPNext có); hoặc bình quân gia quyền cuối kỳ (phổ biến ở Việt Nam, ERPNext không có, giá vốn chỉ chốt cuối tháng)     |
| Ghi lùi ngày              | Cho phép và tính lại chạy nền như ERPNext (phức tạp nhất, nhưng hợp với chứng từ về muộn); hoặc chỉ cho ghi sau dòng cuối của mặt hàng–kho; hoặc chỉ một vai trò được ghi lùi |
| Quy đổi đơn vị tính       | Trước đây bạn đã cắt. Demo cũng không dùng, nhưng ngành mua theo thùng hay ram, bán theo cái hay tờ thì cần                                                                   |
| Kho cha–con               | Trước đây bạn đã cắt. Kho cha giúp gom báo cáo và kế thừa tài khoản; demo dùng 3 cấp                                                                                          |
| Lô và hạn dùng, serial    | Tuỳ ngành: thực phẩm và dược cần lô; máy móc cần serial                                                                                                                       |
| Hoá đơn có cập nhật kho   | Có cho bán và mua nhanh một bước không (demo dùng cho các quán)                                                                                                               |
| Giữ hàng thật cho đơn bán | Chỉ cần con số "đã giữ" để tính tồn dự kiến, hay cần chặn thật                                                                                                                |

---

## 12. Chỗ chưa chắc

- Phần **giá định mức**, **phiếu điều chỉnh** và **các báo cáo kiểm tra sổ** có trong bản ERPNext ở máy này. Tôi chưa
  đối chiếu với bản ERPNext công khai, nên có thể đây là phần mới hoặc phần đã sửa riêng.
- Khi giá hoá đơn mua khác giá phiếu nhập mà không bật tuỳ chọn sửa giá theo hoá đơn: phần chênh nhiều khả năng nằm lại
  ở tài khoản "hàng đã nhận chưa có hoá đơn", chưa kiểm bằng test.
- Không đọc được trên demo (tài khoản demo thiếu quyền): cờ tính giá riêng theo lô của từng lô, bảng quy đổi đơn vị chung,
  bảng mức đặt hàng lại, chuyến giao, cài đặt biến thể.
- Không tìm thấy chỗ nào tự gán trạng thái "hết hạn" cho serial.
- Demo chưa có lần huỷ phiếu kho, ghi lùi ngày, tính lại hay khoá sổ nào. Các phần đó chỉ dựa vào mã nguồn và bộ test,
  chưa thấy chạy thật.
- Mọi đọc trên demo đều chỉ đọc. Không có dữ liệu nào bị tạo hay sửa.
