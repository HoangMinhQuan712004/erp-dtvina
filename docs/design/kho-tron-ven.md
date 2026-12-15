# Kho trọn vẹn: còn thiếu gì so với ERPNext (15/12/2026)

Tài liệu để bàn, chưa làm. Nguồn đối chiếu:
- ERPNext: `stock/workspace/stock.json`, `stock/doctype` (đã lọc ra chứng từ, danh mục và trang thiết lập), `stock_settings.json`, trong container `erpnext-dev-bench-1`.
- App: `database/main/collections/` và `client/lib/module-map.ts`.

Đọc cùng [ban-hang-tron-ven.md](ban-hang-tron-ven.md): bán hàng cần kho mới đủ vòng.

## 1. App đang có

Phân hệ Kho hiện chỉ có danh mục:
- **Mặt hàng:** loại hàng, nhóm, đơn vị tính, kho mặc định, giá chuẩn, chiết khấu tối đa, cờ mua và cờ bán, cờ tài sản cố định.
- **Kho:** dạng cây, có địa chỉ.
- **Nhóm hàng.**
- **Đơn vị tính** và nhóm đơn vị.
- **Thiết lập kho:** 3 ô, gồm cách đặt mã hàng, nhóm hàng mặc định, đơn vị mặc định.

App **không có**:
- chứng từ nhập, xuất hay chuyển kho nào;
- sổ kho, tồn kho, giá vốn;
- tài khoản kho trên công ty: không có tài khoản hàng tồn kho mặc định, tài khoản chênh lệch kho, hay tài khoản "hàng đã nhận chưa có hoá đơn";
- ô "cập nhật kho" và ô kho trên hoá đơn mua.

Bên Mua hàng cũng chưa có Đơn mua, Phiếu nhận hàng hay Yêu cầu vật tư, chỉ có Hoá đơn mua.

## 2. ERPNext có mà app chưa có

### A. Lõi sổ kho: làm trước tiên, mọi thứ khác dựa vào đây

- **Sổ cái kho (Stock Ledger Entry).** Mỗi lần hàng vào hoặc ra kho ghi một dòng: số lượng, đơn giá vốn, tồn sau giao dịch, giá trị tồn.
- **Tồn theo kho (Bin).** Tồn thực tế, đã đặt mua, đã giữ cho đơn bán, đã yêu cầu, và tồn dự kiến.
- **Cách tính giá vốn.** ERPNext có hai cách: bình quân di động (Moving Average) và nhập trước xuất trước (FIFO), đặt cho cả hệ thống hoặc riêng từng mặt hàng. Nếu luật kế toán Việt Nam cho phép thêm cách khác thì phải đối chiếu nguyên văn trước, chưa nêu ở đây.
- **Kho liên tục (Perpetual Inventory).** Mỗi giao dịch kho tự sinh bút toán: Nợ hoặc Có tài khoản hàng tồn kho của kho đó, đối ứng giá vốn hoặc tài khoản chênh lệch kho. TT99 và TT133 đều đã có các tài khoản kho (152, 153, 155, 156, 632…).
- **Ghi lại giá vốn khi sửa chứng từ cũ (Repost Item Valuation).** Sửa hay huỷ một giao dịch có ngày lùi thì tính lại toàn bộ dòng sổ phía sau.
- **Khoá sổ kho.** Đóng băng kho đến một ngày (`stock_frozen_upto`). Phiếu khoá sổ kho (Stock Closing Entry) chốt số dư.
- **Mặt hàng có quản lý kho hay không** (`is_stock_item`). Hàng dịch vụ không vào sổ kho.

### B. Chứng từ kho

- **Phiếu kho (Stock Entry).** Một chứng từ, nhiều mục đích:
  - nhập kho khác;
  - xuất kho khác (xuất dùng nội bộ, xuất huỷ);
  - chuyển kho;
  - xuất nguyên vật liệu cho sản xuất và nhập thành phẩm (phần sản xuất ERPNext để ở phân hệ riêng);
  - đóng gói lại.

  Có danh mục Loại phiếu kho (Stock Entry Type).
- **Kiểm kê, điều chỉnh tồn (Stock Reconciliation).** Nhập số đếm thực tế, hệ thống tính chênh lệch và ghi sổ. Đây cũng là cách nhập tồn đầu kỳ khi bắt đầu dùng phần mềm.
- **Phiếu nhận hàng (Purchase Receipt).** Thuộc Mua hàng nhưng là cửa nhập kho chính.
- **Phiếu giao hàng (Delivery Note).** Thuộc Bán hàng nhưng là cửa xuất kho chính.
- **"Cập nhật kho" trên hoá đơn mua và hoá đơn bán.** Nhập hoặc xuất ngay trên hoá đơn, không cần phiếu riêng.
- **Phân bổ chi phí mua (Landed Cost Voucher).** Cộng phí vận chuyển, thuế nhập khẩu… vào giá vốn của hàng đã nhận.
- **Yêu cầu vật tư (Material Request).** Đề nghị mua, chuyển kho hoặc xuất dùng; nguồn của đơn mua.
- **Danh sách soạn hàng (Pick List)** và **Phiếu đóng gói (Packing Slip).**
- **Giữ hàng cho đơn bán (Stock Reservation Entry).**
- **Chuyến giao hàng (Delivery Trip)** và **Lô gửi hàng (Shipment).**
- **Kiểm tra chất lượng (Quality Inspection).** Có mẫu kiểm và chỉ tiêu kiểm.

### C. Lô và số sê-ri

Gồm:
- **Lô (Batch):** có hạn dùng.
- **Số sê-ri (Serial No):** có hạn bảo hành và hạn hợp đồng dịch vụ.
- **Gói sê-ri/lô (Serial and Batch Bundle):** gắn vào từng dòng chứng từ.
- **Cách chọn khi xuất:** lô nào hết hạn trước thì xuất trước, hoặc theo FIFO.

### D. Mặt hàng: phần kho còn thiếu

Gồm:
- **Quy đổi đơn vị theo từng mặt hàng (UOM Conversion).** Ví dụ 1 thùng = 24 lon. Bảng hệ số 21 dòng đã soạn sẵn ở `data.ts`, chưa nạp.
- **Mã vạch.**
- **Mức tồn tối thiểu và đặt hàng lại (Reorder).** Tự tạo yêu cầu vật tư.
- **Mẫu mã và biến thể (Variant).** Ví dụ một áo có nhiều cỡ, nhiều màu.
- **Hàng thay thế.**
- **Nhà sản xuất.**
- **Mã HS hải quan.**
- **Thời gian giao dự kiến.**
- **Chiều kho tự định nghĩa (Inventory Dimension).** Ví dụ theo dõi tồn theo dự án hoặc vị trí kệ.

### E. Kho: phần còn thiếu

Gồm:
- **Loại kho.**
- **Tài khoản kho gắn với từng kho.**
- **Quy tắc cất hàng (Putaway Rule).** Chia hàng vào kho theo sức chứa.
- **Báo cáo sức chứa kho.**

### F. Báo cáo kho

ERPNext có khoảng 50 báo cáo kho, chia 6 nhóm:
- **Tồn kho:**
  - sổ kho;
  - tồn kho;
  - tồn dự kiến;
  - phân tích kho;
  - tuổi tồn;
  - tồn theo kho;
  - tổng hợp tồn;
  - hàng thiếu;
  - mức đặt hàng lại đề xuất;
  - hàng đang giữ.
- **Lô và sê-ri:**
  - truy vết;
  - tồn theo lô;
  - lô sắp hết hạn;
  - sê-ri hết bảo hành.
- **Luân chuyển:**
  - xu hướng phiếu nhận và phiếu giao;
  - hàng cần yêu cầu;
  - đơn trễ;
  - chi phí mua phân bổ;
  - tiêu hao theo mặt hàng;
  - giá vốn theo nhóm hàng.
- **Mặt hàng:**
  - giá mặt hàng;
  - giá và tồn;
  - biến thể;
  - nơi dùng mặt hàng.
- **Kiểm tra sai lệch:** so giá trị kho với sổ cái kế toán, cùng các báo cáo dò sai tồn, sai giá trị.
- **Trang chủ phân hệ:**
  - 3 ô số: tổng giá trị tồn, số kho, số mặt hàng đang dùng;
  - biểu đồ giá trị tồn theo nhóm hàng.

### G. Thiết lập kho

ERPNext có khoảng 50 cờ; app có 3. Các cờ chính:
- cách tính giá vốn mặc định;
- cho tồn âm hay không;
- dung sai giao hoặc nhận vượt;
- khoá sổ kho đến ngày, và vai trò được ghi lùi ngày;
- bật giữ hàng cho đơn bán;
- cách chọn lô hoặc sê-ri;
- tự thêm giá vào bảng giá khi chưa có;
- tự tạo yêu cầu vật tư khi xuống dưới mức đặt hàng lại.

## 3. Riêng Việt Nam

Thông tư 99 và Thông tư 133 có chứng từ và sổ riêng cho hàng tồn kho, ví dụ phiếu nhập kho, phiếu xuất kho, biên bản kiểm kê, thẻ kho, sổ chi tiết hàng hoá, bảng tổng hợp nhập xuất tồn. Theo luật dự án, các mẫu này phải đối chiếu từng chữ với nguyên văn hai thông tư trước khi làm mẫu in và báo cáo. Ở đây chưa nêu mã mẫu hay cột vì chưa đối chiếu.

## 4. Đề xuất thứ tự

| Đợt | Nội dung | Cần gì trước |
| --- | --- | --- |
| K1 | Lõi: sổ cái kho, tồn theo kho, giá vốn bình quân di động và FIFO, cờ "quản lý kho" trên mặt hàng, tài khoản kho trên công ty và kho, bút toán kho tự động, khoá sổ kho, tính lại giá vốn khi sửa lùi ngày | Không |
| K2 | Phiếu kho (nhập khác, xuất khác, chuyển kho), kiểm kê và nhập tồn đầu kỳ; mẫu in phiếu nhập, phiếu xuất theo TT99/TT133 sau khi đối chiếu | K1 |
| K3 | Báo cáo kho chính (sổ kho, tồn kho, tồn theo kho, tuổi tồn, thẻ kho, tổng hợp nhập xuất tồn), so giá trị kho với sổ cái, trang chủ Kho | K1 |
| K4 | Cửa mua và bán: Phiếu nhận hàng, Phiếu giao hàng, "cập nhật kho" trên hoá đơn, trả hàng nhập hoặc xuất kho, phân bổ chi phí mua | K1, kèm đợt 1 của Bán hàng và Đơn mua bên Mua hàng |
| K5 | Quy đổi đơn vị theo mặt hàng, mã vạch, mức đặt hàng lại và yêu cầu vật tư | K2 |
| K6 | Lô và sê-ri, hạn dùng, truy vết | K2 |
| K7 | Giữ hàng cho đơn bán, soạn hàng, đóng gói, giao vận, biến thể, kiểm tra chất lượng, chiều kho tự định nghĩa | Tuỳ nhu cầu |

Sản xuất (định mức nguyên vật liệu, lệnh sản xuất) là phân hệ riêng của ERPNext, không tính vào đây.
