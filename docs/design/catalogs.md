# Danh mục của phân hệ Bán hàng và Kho

Trạng thái: **đang build** (chủ dự án nói "làm đi", 2026-11-25). Phạm vi và phần server dưới đây đã chốt với chủ dự án
trong buổi bàn ngày 2026-11-25. Mục [Giao diện](#giao-diện) do phiên thiết kế viết sau khi xem mẫu tham khảo.

Đây là các danh mục thật đầu tiên của app. Trước đây khung chứng từ và danh mục ([data-scope.md](data-scope.md),
`.agents/rules/documents.md`) chỉ chạy trên loại giả trong `tests/`.

ERPNext chỉ để đối chiếu xem có sót gì không, không phải khuôn. Chủ dự án muốn **đơn giản, không linh động như ERPNext**.

## Phạm vi

Hai phân hệ mới, mỗi cái một icon trên thanh phân hệ: **Bán hàng** và **Kho** (chủ dự án, 2026-11-25: "tạo các menu
phân hệ giống bên erpnext đi, xong để nó vào trong đó"; bỏ ý một phân hệ Danh mục riêng). Danh mục nằm trong phân hệ
nghiệp vụ dùng nó; một danh mục dùng ở hai phân hệ thì hiện ở cả hai, dữ liệu chỉ một nơi. Xếp ở mục
[Menu phân hệ](#menu-phân-hệ). 8 danh mục:

| Khoá (`key`)    | Tên             | Ô nhập riêng (ngoài mã, trạng thái đang dùng)                                                                                                                                    |
| --------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `uom`           | Đơn vị tính     | tên                                                                                                                                                                              |
| `itemGroup`     | Nhóm hàng       | tên                                                                                                                                                                              |
| `warehouse`     | Kho             | tên, địa chỉ                                                                                                                                                                     |
| `customerGroup` | Nhóm khách hàng | tên                                                                                                                                                                              |
| `territory`     | Khu vực         | tên                                                                                                                                                                              |
| `item`          | Mặt hàng        | tên, nhóm hàng (bắt buộc), đơn vị tính (bắt buộc), loại: hàng hoá / dịch vụ (bắt buộc, mặc định hàng hoá), ghi chú                                                               |
| `priceList`     | Bảng giá        | tên; bên trong là các dòng giá: mặt hàng (bắt buộc), giá (bắt buộc, ≥ 0)                                                                                                         |
| `customer`      | Khách hàng      | tên, loại: công ty / cá nhân (bắt buộc), nhóm khách hàng, khu vực, mã số thuế, địa chỉ, người liên hệ, điện thoại, email, hạn mức công nợ (≥ 0), số ngày được nợ (số nguyên ≥ 0) |

Đã cắt cho đơn giản (chủ dự án đồng ý):

- Không phân cấp cha–con. Nhóm hàng, khu vực, nhóm khách hàng, kho là danh sách phẳng.
- Mỗi mặt hàng một đơn vị tính, không quy đổi đơn vị.
- Mỗi mặt hàng một giá trong một bảng giá. Không giá theo thời gian, theo số lượng, theo khách. Một đồng tiền: VND.
- Khách hàng một địa chỉ, một người liên hệ, nhập thẳng trên khách.
- Điều khoản thanh toán chỉ là số ngày được nợ.
- Loại hàng hoá / dịch vụ lúc này chỉ là đánh dấu; trừ tồn kho chưa có.
- Hạn mức công nợ chỉ lưu con số; chặn bán khi vượt nợ chờ có đơn hàng và hoá đơn.
- App coi như một công ty (chưa có khái niệm pháp nhân).

## Server

### Bổ sung cho khung danh mục

1. **Trường liên kết danh mục** (`type: 'catalog'`, `catalog: '<key>'`). Lưu id (`string(64)`) của bản ghi danh mục
   kia.
   - Danh mục đích phải đăng ký trước loại đang khai (giống luật `sources`: đồ thị loại không vòng).
   - Khi tạo, hoặc khi sửa đổi giá trị, bản ghi đích phải tồn tại và đang dùng; giá trị cũ trỏ tới bản ghi đã ngừng dùng
     thì được giữ nguyên khi sửa ô khác.
   - Đọc danh sách và một bản ghi trả kèm nhãn hiển thị (mã và tên) của bản ghi đích, để màn hình không phải đọc thêm.
     Người không có quyền xem danh mục đích vẫn thấy nhãn (đây là dữ liệu tham chiếu, không bí mật), nhưng không mở được.
   - Lọc được (`filterable`), với `eq`, `in`, `notIn`; cần index như mọi cột lọc.
   - Dùng được trên dòng con (mặt hàng trong dòng giá).
2. **Trường lựa chọn** (`type: 'choice'`, `options: [{ value, title }]`, `title` là khoá dịch). Lưu `string`; giá trị
   ngoài danh sách là lỗi 400. Có thể có `default`.
3. **Giới hạn số** (`min` trên `integer` và `decimal`). Vi phạm là lỗi 400 chỉ đúng ô.
4. **Danh mục được có dòng con.** Bỏ luật "a catalog has no lines" cho danh mục: dòng con của danh mục chỉ là dữ liệu đi
   kèm, không theo dõi số lượng, không có nguồn, không có quy trình. Thêm tuỳ chọn `unique: ['<field>']` trên một bảng
   dòng: hai dòng trùng giá trị đó trong cùng bản ghi là lỗi 400 chỉ đúng dòng (bảng giá: không trùng mặt hàng), kèm
   unique index trên `(khoá ngoại, field)`.
5. **Xoá bản ghi đang được tham chiếu bị chặn.** Xoá một bản ghi danh mục mà ô liên kết của bản ghi khác (kể cả dòng
   con) đang trỏ tới thì trả 409 kèm số chỗ đang dùng; thông báo gợi ý "ngừng dùng" thay vì xoá.
6. Mỗi danh mục có ô `name` bắt buộc, `searchable`, `filterable`.

Mã (`code`): người dùng gõ được; để trống thì tự cấp theo mẫu mặc định của numbering (`.agents/rules/numbering.md`).

### Đăng ký

- Một provider (`server/providers/catalogs*.ts` hoặc thư mục `server/catalogs/`), đăng ký 8 loại theo thứ
  tự phụ thuộc: `uom`, `itemGroup`, `warehouse`, `customerGroup`, `territory`, `item`, `priceList`, `customer`.
- Hai subsystem, mỗi cái khai tone một lần (`registry.declareSubsystemTone`), cùng tone với icon phân hệ trên thanh:
  `stock` (Kho) giữ `uom`, `itemGroup`, `warehouse`, `item`; `sales` (Bán hàng) giữ `customerGroup`, `territory`,
  `priceList`, `customer`.
- Một migration tự chứa tạo 8 bảng và bảng dòng giá, đủ cột chung, index theo `.agents/rules/documents.md` (index
  `(createdAt, id)`, unique `code`, index cột lọc, trigram trên Postgres) và `down` đảo ngược.
- Không seed quyền cho ai. Quản trị cấp quyền qua trang Vai trò như mọi loại khác.

## Giao diện

_(Phiên thiết kế viết mục này: mẫu tham khảo đã mở, cột menu phân hệ, trang chủ phân hệ, trang danh sách, ngăn xem/sửa,
form tạo, ô chọn danh mục, ô lựa chọn, bảng dòng giá, trạng thái rỗng/lỗi/đang tải, điện thoại và máy tính bảng.)_

Đã chốt với chủ dự án:

- Mỗi danh mục: trang danh sách có tìm kiếm; nút Thêm mới; mở một dòng để xem, sửa, ngừng dùng. Bản ghi mở trong ngăn
  bên phải (drawer.md), có tab Nhật ký riêng.
- Khuôn danh sách và form dùng chung cho cả 8 danh mục, dựng theo khai báo của loại.

### Menu phân hệ

Xếp theo cách ERPNext đặt danh mục vào phân hệ nghiệp vụ (đã đối chiếu menu Bán hàng, Kho, CRM của ERPNext ngày
2026-11-25), giữ thứ tự cột menu của [sidebar.md](sidebar.md). Chưa có chứng từ nào nên chưa có mục chứng từ; Báo giá,
Đơn bán hàng... thêm vào phân hệ Bán hàng sau. Không thêm mục rỗng cho phần chưa làm.

| Phân hệ  | Cột menu                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Bán hàng | Trang chủ phân hệ; nhóm **Hàng hoá và giá**: Mặt hàng, Nhóm hàng, Bảng giá; nhóm **Khách hàng**: Khách hàng, Nhóm khách hàng, Khu vực |
| Kho      | Trang chủ phân hệ; nhóm **Hàng hoá**: Mặt hàng, Nhóm hàng; nhóm **Thiết lập**: Kho, Đơn vị tính                                       |

- Mặt hàng và Nhóm hàng hiện ở cả hai phân hệ: hai route (một dưới mỗi phân hệ), cùng một component, cùng dữ liệu và
  cùng quyền dữ liệu `doc.item` / `doc.itemGroup`; mỗi route có `authz` trang riêng. Mở một bản ghi giữ người dùng ở
  phân hệ đang đứng.
- Trang chủ phân hệ Bán hàng: thẻ số mặt hàng, khách hàng, bảng giá đang dùng. Trang chủ phân hệ Kho: thẻ số mặt hàng,
  kho đang dùng.
- Người không có quyền với danh mục nào thì mục đó ẩn; nhóm rỗng ẩn; phân hệ rỗng biến khỏi thanh.
