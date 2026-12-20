# Danh mục của phân hệ Bán hàng và Kho

Trạng thái: **đã build** (2026-11-25, commit 7d0e539..c1953d5, chưa push). Phạm vi và phần server dưới đây đã chốt với chủ dự án
trong buổi bàn ngày 2026-11-25. Mục [Giao diện](#giao-diện) do phiên thiết kế viết sau khi xem mẫu tham khảo.

Đây là các danh mục thật đầu tiên của app. Trước đây khung chứng từ và danh mục ([data-scope.md](data-scope.md),
`.agents/rules/documents.md`) chỉ chạy trên loại giả trong `tests/`.

ERPNext chỉ để đối chiếu xem có sót gì không, không phải khuôn. Chủ dự án muốn **đơn giản, không linh động như ERPNext**.

## Phạm vi

Hai phân hệ mới, mỗi cái một icon trên thanh phân hệ: **Bán hàng** và **Kho** (chủ dự án, 2026-11-25: "tạo các menu
phân hệ giống bên erpnext đi, xong để nó vào trong đó"; bỏ ý một phân hệ Danh mục riêng). Danh mục nằm trong phân hệ
nghiệp vụ dùng nó; một danh mục dùng ở hai phân hệ thì hiện ở cả hai, dữ liệu chỉ một nơi. Xếp ở mục
[Menu phân hệ](#menu-phân-hệ). 8 danh mục:

| Khoá (`key`)    | Tên             | Ô nhập riêng (ngoài mã, trạng thái đang dùng)                                                                                                                                                                                                                                             |
| --------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `uom`           | Đơn vị tính     | tên, ký hiệu, mã chung (CEFACT), mô tả, phải là số nguyên (có/không, mặc định không); "Còn dùng" của ERPNext là trạng thái chung; chưa có Nhóm đơn vị (UOM Category)                                                                                                                                                                                                                                         |
| `itemGroup`     | Nhóm hàng       | tên                                                                                                                                                                                                                                                                                       |
| `warehouse`     | Kho             | tên, kho cha, là nhóm, email, điện thoại, di động, địa chỉ dòng 1, dòng 2, thành phố, tỉnh, mã bưu chính (data-3, `warehouse.json` 132 đến 195)                                                                                                                                                                                                                                                                              |
| `customerGroup` | Nhóm khách hàng | tên, bảng giá mặc định (liên kết bảng giá)                                                                                                                                                                                                                                                |
| `territory`     | Khu vực         | tên                                                                                                                                                                                                                                                                                       |
| `item`          | Mặt hàng        | tên, nhóm hàng (bắt buộc), đơn vị tính (bắt buộc), loại: hàng hoá / dịch vụ (bắt buộc, mặc định hàng hoá), giá bán chuẩn (chỉ ở form thêm mới, ≥ 0, VND: tạo dòng giá trong bảng giá bán mặc định và không lưu trên mặt hàng, data-3), chiết khấu tối đa (0 đến 100 %, hai số lẻ), kho mặc định (liên kết kho), mô tả, ghi chú; ảnh là ảnh mới nhất trong Tệp đính kèm                      |
| `priceList`     | Bảng giá        | tên; bên trong là các dòng giá: mặt hàng (bắt buộc), giá (bắt buộc, ≥ 0)                                                                                                                                                                                                                  |
| `customer`      | Khách hàng      | tên, loại: công ty / cá nhân (bắt buộc), nhóm khách hàng, khu vực, bảng giá mặc định (liên kết bảng giá), tạm khoá giao dịch (có/không, mặc định không) kèm lý do tạm khoá, mã số thuế, địa chỉ, người liên hệ, điện thoại, email, hạn mức công nợ (≥ 0), số ngày được nợ (số nguyên ≥ 0) |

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
3. **Giới hạn số** (`min` và `max` trên `integer` và `decimal`). Vi phạm là lỗi 400 chỉ đúng ô. `max` thêm ở Đợt 2 cho
   chiết khấu tối đa; khai `max` thấp hơn `min` hay trên ô không phải số bị từ chối lúc đăng ký. Ô `boolean` được có
   `default` (true/false); mô tả của loại trả nó dạng chữ "true"/"false" vì form giữ mọi giá trị là chữ.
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

### Chốt khi build phần server

- Xoá danh mục là **xoá hẳn** (chặn bằng 409 khi đang được dùng); trước đó `DELETE` chỉ tắt bản ghi. Ngừng dùng và dùng
  lại là `PUT /api/documents/:type/records/:id/active` `{ active }`, quyền Sửa.
- Bảng dòng của Bảng giá có khoá `items`. Lỗi theo dòng có đường dẫn `lines.items.<chỉ số>.<ô>`, cùng quy ước với dòng
  chứng từ (và với thân request `lines.items`).
- Sắp cột liên kết (`sort=uom`) là sắp theo mã của bản ghi đích; ô để trống vẫn có trong danh sách. Ô chọn trả bản ghi
  đang dùng theo mã, khớp đúng mã đứng đầu.
- Ô bắt buộc của dòng được kiểm khi client gửi dòng, và ô bắt buộc không bỏ trống được khi sửa: áp cho mọi loại.
- Excel ghi và đọc ô liên kết bằng mã, ô lựa chọn bằng giá trị (`goods`, `company`); dòng giá không vào Excel. Bản xem
  trước khi nhập còn hiện id của bản ghi được liên kết; Nhật ký hiện id, và thay đổi dòng chỉ ghi là `details.lines`.

## Giao diện

Phiên thiết kế viết ngày 2026-11-25, sau khi xem mẫu tham khảo. Đây là thay đổi theo luồng "quick change" của
ui-workflow (trang danh sách, form và ngăn theo khuôn sẵn có), trừ bảng dòng giá là phần mới; vì vậy mục này đủ chi tiết
để phiên lập trình làm theo, không cần `design.md` riêng.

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

### Mẫu tham khảo đã xem (2026-11-25)

Ảnh ở `storage/ui-workflow/catalogs/refs/`. Chỉ ghi những trang đã thật sự mở; các nút đã bấm thử ghi trong cột "Đã xem".

| Mẫu                                                                                                                 | Đã xem                                                                                                                                                                    | Lấy                                                                                                                                                                                  | Không lấy                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Refine, bản demo admin "finefoods" (`refine-products`, `refine-categories`, `refine-product-create`)                | Danh sách sản phẩm, danh mục; mở "Add new product"                                                                                                                        | Thêm mới trượt ra ở ngăn phải, danh sách phía sau mờ mà vẫn thấy; cột nhóm có icon nhỏ trước tên; giá căn phải                                                                       | Dấu `*`; cột mô tả dài cắt "…"; nút "xem" riêng ở mỗi dòng; "79 Products in total"                             |
| Medusa Admin, ảnh trong hướng dẫn Price Lists (`medusa-manage-*`, `medusa-create-*`)                                | Trang một bảng giá, form sửa giá, bước chọn sản phẩm khi tạo                                                                                                              | Ô giá dạng lưới, số căn phải, đơn vị tiền mờ; chọn nhiều mặt hàng một lần rồi mới nhập giá; bảng giá có thẻ thông tin ở trên, bảng dòng ở dưới                                       | Tạo theo nhiều bước; nhiều đồng tiền; nhóm khách và ngày hiệu lực                                              |
| shadcn/ui: ví dụ Tasks và Combobox (`shadcn-tasks`, `shadcn-combobox-open`)                                         | Bảng việc có thanh lọc; gõ "ne" trong combobox                                                                                                                            | Thanh công cụ một hàng (tìm, lọc, nút chính ở phải); mã đậm ở cột đầu; ⋯ cuối dòng; combobox gõ ngay trong ô, danh sách lọc theo từng chữ                                            | Khung viền bao quanh bảng (bảng của app không khung, table.md)                                                 |
| Atlassian Design, Select bản async (`atlassian-select-open`)                                                        | Mở ô chọn thành phố                                                                                                                                                       | Danh sách rộng bằng ô, mở ngay dưới; dòng đang trỏ tô nền; nạp từ server khi gõ; đang tải và không có kết quả là một dòng chữ trong danh sách                                        | Viền xanh dày của ô đang mở                                                                                    |
| Dribbble: "Product Management Dashboard" (Cansaas) và "Shopora Product Management" (Kirit Goti) (`dribbble-shot-*`) | Hai shot về danh sách sản phẩm                                                                                                                                            | Mật độ: tên đậm và dòng phụ mờ (SKU, danh mục) ngay dưới; chip nhóm có màu; giá căn phải; trạng thái là nhãn nhỏ                                                                     | Hàng thẻ số có biểu đồ trên trang danh sách (trái table.md "Số liệu trên trang danh sách"); thẻ sản phẩm lưới  |
| ERPNext ở `localhost:8090` (`erpnext-*`)                                                                            | Trang chủ Bán hàng và Kho; danh sách Item, Khách hàng, Bảng giá, Giá mặt hàng, Đơn vị đo, Kho, Lãnh thổ; hộp "Mới Item" và "Mới Khách hàng"; gõ "pro" vào ô Nhóm mặt hàng | Hộp nhập nhanh vài trường; ô liên kết hiện "Tạo …" và lọc ngay khi gõ; danh sách khách hàng có nhóm, khu vực trên dòng; giá có "VND" căn phải; trang chủ phân hệ có ô số liệu ở trên | Bảng giá nằm ở Mua hàng và giá là bản ghi riêng; trang chủ là danh sách dài báo cáo; ô nhập nền xám không viền |

Không mở được, không tính: Mobbin (đòi đăng nhập, `mobbin-search.png`), Polaris Index table (chuyển về trang mục lục),
trang trợ giúp bảng giá của Zoho Inventory (404). Nút "xem" của từng dòng sản phẩm ở Refine không bấm được trong phiên tự
động, nên ngăn xem sản phẩm của Refine không xem được; chỉ xem ngăn thêm mới.

Ba điều rút ra cho màn hình danh mục: (1) tìm là chính, nên ô chọn và ô tìm phải nhận cả mã lẫn tên, không dấu; (2) một
dòng mang được nhiều thông tin nếu dùng dòng phụ mờ và chip có màu thay vì thêm cột; (3) nhập giá nhiều dòng phải như
bảng tính: chọn nhiều mặt hàng một lần, Enter sang dòng dưới.

### Route, icon và quyền mở trang

Hai phân hệ là route cấp cao nhất có trang riêng (trang chủ phân hệ) và có con, nên thanh phân hệ coi là phân hệ
(`client/layouts/module-navigation.ts`). Thứ tự trên thanh: Cài đặt hệ thống, Bán hàng, Kho.

| Phân hệ  | Route (name, path) | Icon (lucide)  | Tông (`withTone`) | `authz` trang chủ |
| -------- | ------------------ | -------------- | ----------------- | ----------------- |
| Bán hàng | `sales`, `/sales`  | `ShoppingCart` | `orange`          | `'skip'`          |
| Kho      | `stock`, `/stock`  | `Warehouse`    | `teal`            | `'skip'`          |

- Tông này cũng là tông phần server khai bằng `declareSubsystemTone`: `sales` là `orange`, `stock` là `teal`. Hai tông chưa
  phân hệ nào trên thanh dùng, và khác nhau nên `tests/client/module-tones.test.ts` qua. Ghi thêm hai dòng vào bảng tông
  của [visual-language.md](visual-language.md) khi build.
- Trang chủ phân hệ để `authz: 'skip'`: nó chỉ hiện số của danh mục người xem đọc được, và trang con chỉ hiện sau khi
  trang cha qua kiểm (page.md mục 4), nên trang cha không được đòi quyền riêng. Để "phân hệ rỗng biến khỏi thanh" vẫn
  đúng, `client/lib/navigation-transform.ts` bỏ hai route này khi không còn con nào sau khi lọc quyền (không thì thanh
  phân hệ coi nó là một trang đơn và vẫn hiện icon). Đây là sửa khung, ghi vào `.agents/rules/shell.md` khi làm.
- Bốn nhóm trong cột menu là nhóm điều hướng (không trang, không `authz`): `salesGoods` "Hàng hoá và giá",
  `salesCustomersGroup` "Khách hàng", `stockGoods` "Hàng hoá", `stockSetup` "Thiết lập". Khác với
  [sidebar.md](sidebar.md) (nhóm gập): ở đây chúng là tiêu đề nhỏ luôn mở (`section` trong `navigation-transform.ts`, như
  tầng 2 của Cài đặt hệ thống), vì mỗi nhóm chỉ hai tới ba mục; gập lại chỉ thêm một lần bấm mà không đỡ được chỗ.

Mỗi danh mục: một route danh sách, và hai route con kế thừa kiểm quyền của nó: `new` (thêm mới) và `:id` (ngăn bản
ghi).

**Không còn id trang (chủ dự án chốt 2026-11-25).** Có quyền Xem một danh mục, bất kể phạm vi dữ liệu, thì vào được trang
danh mục đó: route khai `authz: { resource: { type: 'composite', id: 'doc.<key>' }, action: 'view' }`, không có quyền
trang `sales.items`... để người quản trị phải tích thêm (trang Vai trò vốn không có chỗ tích). Máy chủ vẫn kiểm từng
yêu cầu như cũ. Vì ảnh chụp quyền ở trình duyệt (`GET /api/authorization/permissions`) không liệt kê hành động chỉ được
phép có điều kiện (vai trò Thành viên xem "Cá nhân"), trình duyệt hỏi `GET /api/documents` (loại nào người gọi có Xem,
kèm các hành động họ có) cho đúng loại yêu cầu này: `client/routing/document-view-access.ts`, dùng chung cho menu
(`useRouteNavigation`) và chặn trang (`ClientRoute`). Yêu cầu khác vẫn đi `client.can`.

| Danh mục        | Route danh sách (name, path)                    | Quyền mở trang           | Icon          |
| --------------- | ----------------------------------------------- | ------------------------ | ------------- |
| Mặt hàng        | `salesItems`, `/sales/items`                    | `doc.item` view          | `Package`     |
| Nhóm hàng       | `salesItemGroups`, `/sales/item-groups`         | `doc.itemGroup` view     | `Shapes`      |
| Bảng giá        | `salesPriceLists`, `/sales/price-lists`         | `doc.priceList` view     | `Tags`        |
| Khách hàng      | `salesCustomers`, `/sales/customers`            | `doc.customer` view      | `Contact`     |
| Nhóm khách hàng | `salesCustomerGroups`, `/sales/customer-groups` | `doc.customerGroup` view | `UsersRound`  |
| Khu vực         | `salesTerritories`, `/sales/territories`        | `doc.territory` view     | `MapPinned`   |
| Mặt hàng        | `stockItems`, `/stock/items`                    | `doc.item` view          | `Package`     |
| Nhóm hàng       | `stockItemGroups`, `/stock/item-groups`         | `doc.itemGroup` view     | `Shapes`      |
| Kho             | `stockWarehouses`, `/stock/warehouses`          | `doc.warehouse` view     | `MapPinHouse` |
| Đơn vị tính     | `stockUoms`, `/stock/uoms`                      | `doc.uom` view           | `Ruler`       |

- Route con đặt tên theo route danh sách: `<list>New` (path `new`, `presentation` dialog hoặc drawer theo mục "Thêm
  mới") và `<list>Record` (path `:id`, `presentation: { kind: 'drawer', title: '<khoá tên danh mục>' }`).
- Một hàm dựng route dùng chung, `catalogRoutes({ module, key, name, path, icon })` trong
  `client/pages/catalogs/routes.ts`, sinh ba route trên cho mọi danh mục; mọi trang đều là một component theo khai báo loại
  (`client/pages/catalogs/`), kể cả Mặt hàng và Nhóm hàng ở hai phân hệ. Route biết nó thuộc phân hệ nào, nên ngăn mở từ
  Bán hàng giữ người dùng ở Bán hàng.
- `DOCUMENT_TYPE_ROUTES` (`client/lib/document-links.ts`) thêm 8 loại. Mặt hàng và Nhóm hàng có hai bộ route: đổi `list`,
  `create`, `record` thành nhận một danh sách tên route, lấy route đầu tiên người xem mở được (thứ tự: phân hệ của loại,
  rồi phân hệ kia). Ctrl+K, trang Tìm kiếm và link từ bản ghi khác đều đi qua đây.
- Bề rộng ngăn khai trong `client/components/drawer-widths.ts`: thêm `catalogSimple: 'sm:max-w-2xl'` (672px) cho năm danh
  mục chỉ có mã, tên, địa chỉ; Mặt hàng, Bảng giá, Khách hàng dùng `record` sẵn có. Khoá nhớ bề rộng là
  `documents.<key>` như mọi bản ghi, nên Mặt hàng mở từ hai phân hệ chung một bề rộng.

### Trang chủ phân hệ

Trang tổng hợp, nên được có ô số liệu (components.md "Three colour layers": `StatStrip` chỉ ở trang tổng hợp).

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ [▣] Bán hàng                                                               │
│     Mặt hàng, bảng giá và khách hàng dùng khi bán.                         │
├──────────────────────┬──────────────────────┬──────────────────────────────┤
│ [▣] Mặt hàng         │ [▣] Khách hàng        │ [▣] Bảng giá                 │
│     248              │     1.024             │     6                        │
│     12 dịch vụ       │     31 thêm tháng này │     412 dòng giá             │
├──────────────────────┴──────────────────────┴──┬───────────────────────────┤
│ HÀNG HOÁ VÀ GIÁ                                 │ MỚI CẬP NHẬT              │
│ [▣] Mặt hàng      Hàng hoá và dịch vụ…        › │ [▣] MH-0248 Bút bi xanh   │
│ [▣] Nhóm hàng     Xếp mặt hàng theo nhóm…     › │     Lan, 5 phút trước     │
│ [▣] Bảng giá      Giá bán của từng mặt hàng…  › │ [▣] KH-1024 Công ty An…   │
│ KHÁCH HÀNG                                      │     Huy, 1 giờ trước      │
│ [▣] Khách hàng …                              › │ …                         │
└─────────────────────────────────────────────────┴───────────────────────────┘
```

- **Đầu trang:** `PageHeader` với ô icon 40px của phân hệ (icon và tông ở bảng route), tiêu đề tên phân hệ, mô tả một
  dòng: Bán hàng "Mặt hàng, bảng giá và khách hàng dùng khi bán."; Kho "Mặt hàng, kho và đơn vị tính.". Không nút chính.
- **Ô số liệu:** `StatStrip` của `StatTile` cỡ mặc định, mỗi ô là link sang danh sách tương ứng (trong phân hệ đang
  đứng), chỉ hiện với người mở được trang danh sách đó.
  - Bán hàng: Mặt hàng đang dùng (dòng phụ "N dịch vụ" khi có), Khách hàng đang dùng (dòng phụ "N thêm tháng này" khi
    có), Bảng giá đang dùng (không dòng phụ).
  - Kho: Mặt hàng đang dùng (dòng phụ "N dịch vụ" khi có), Kho đang dùng. Hai ô chia đôi bề ngang của dải.
  - Mỗi số là `GET /api/documents/<type>/records` với `filter=[{"field":"active","op":"eq","value":true}]`, `limit=1`,
    `count=true`; dòng phụ thêm một điều kiện (`kind eq service`, `createdAt gte` đầu tháng). Tổng bị chặn ở 1.000 thì
    ghi "1.000+". 403 thì bỏ ô đó. Đang tải: khung ô với số là `Skeleton` 24×64px. Lỗi mạng: ô ghi "—" và tooltip "Không
    tải được"; không chặn phần còn lại.
- **Danh mục của phân hệ** (cột chính): các nhóm như cột menu, mỗi nhóm một tiêu đề nhỏ, mỗi danh mục một dòng theo hình
  dòng chung của quy tắc 11 (components.md): ô icon 24px tông phân hệ, tên (font-medium), mô tả mờ một dòng (cột "Mô tả"
  ở bảng chữ), chevron; cả dòng là link, cao ít nhất 44px. Không ghi số ở đây, để một con số chỉ ở một chỗ.
- **Mới cập nhật** (cột phụ 360px): 6 bản ghi mới sửa gần nhất của các danh mục người xem đọc được trong phân hệ. Đọc mỗi
  loại `sort=-updatedAt&limit=6` (chạy song song, chỉ các loại được đọc), gộp và lấy 6 dòng đầu ở client. Mỗi dòng: ô icon
  24px theo icon của danh mục, dòng chính "mã tên" (mã font-medium), dòng phụ mờ "{{người}}, {{lúc}}" (thời gian tương
  đối, `<time title>` giờ đầy đủ), bấm mở ngăn bản ghi trong phân hệ đang đứng. Rỗng: một dòng mờ "Chưa có thay đổi nào".
- Dưới 680px nội dung: một cột, thứ tự ô số liệu, Danh mục, Mới cập nhật. Ô số liệu thành lưới hai cột (`StatStrip` sẵn
  có), ô lẻ cuối chiếm cả hàng.
- Mở thẳng `/sales` khi không còn danh mục nào được xem (phân hệ đã ẩn khỏi thanh): `EmptyState` ô icon phân hệ, "Bạn
  chưa được mở danh mục nào của Bán hàng", câu "Quản trị cấp quyền ở Cài đặt hệ thống, Vai trò.", không nút.

### Trang danh sách

Một component `CatalogListPage` (`client/pages/catalogs/list-page.tsx`) bọc `DocumentListPage`, nhận khoá loại và cấu
hình cột của loại đó. Không bọc trong thẻ; bảng đứng thẳng trên nền trắng (components.md "Surfaces").

- **Đầu trang:** `PageHeader` với `icon` của danh mục, `tone` của phân hệ đang đứng, tiêu đề, mô tả một dòng (bảng chữ),
  `primaryAction` "Thêm …" chỉ khi người xem có quyền tạo (trên điện thoại là nút icon 44px). Không ghi tổng số.
- **Thanh công cụ:** ô tìm (`Tìm theo mã hoặc tên…`, phím `/`), nút "Lọc", nút ‹ › cuộn cột. Tìm theo `q` (mã và các ô
  `searchable`, không dấu).
- **Chỉ hiện bản ghi đang dùng khi chưa lọc trạng thái**, như danh sách Người dùng: lọc có trường "Trạng thái" (giá trị
  "Đang dùng", "Ngừng dùng", chọn được cả hai); không có điều kiện đó thì trang tự gửi `active eq true`. Bản ghi ngừng
  dùng hiện thêm `StatusBadge tone='neutral' size='sm'` "Ngừng dùng" sau mã.
- **Dòng:** 40px (44px khi chạm), cột đầu là Mã (`RecordLink`, đậm như tên bản ghi), bấm dòng mở ngăn `:id`, Ctrl/Cmd hoặc
  chuột giữa mở tab mới (`DocumentListPage` đã làm). Cột cuối là `RowActions` ⋮ (mục "Ngừng dùng, dùng lại, xoá").
- **Chip có màu cho danh mục liên kết hay lọc theo:** Nhóm hàng (trên Mặt hàng) và Nhóm khách hàng (trên Khách hàng) là
  `ToneChip` tông `toneOf(<id của nhóm>)`, chữ là tên nhóm, tooltip là tên. Các ô liên kết khác là chữ thường "tên" với
  tooltip "mã tên". Đây là chỗ thêm màu cho danh sách mà không thêm cột (mẫu Dribbble), đúng lớp "Nhận diện" của
  visual-language.md.
- **Cột "Cập nhật"** ở cuối mọi danh mục: avatar 24px (`PersonAvatar`, decorative) của người sửa cuối và thời gian tương
  đối ("5 phút trước"), `title` là ngày giờ đầy đủ và tên người; sắp theo `updatedAt`.
- Mọi cột dữ liệu sắp được (quy tắc chủ dự án 2026-11-21). Cột liên kết danh mục phải sắp theo mã của bản ghi đích, không
  theo id: xem [Cần từ phần server](#cần-từ-phần-server).

Cột hiện mặc định và cột ẩn sẵn (`meta.defaultHidden`, bật lại ở "Cấu hình cột"); `tableId` là `catalogs.<key>` (chung
cho hai phân hệ):

| Danh mục        | Hiện mặc định                                                                                                                               | Ẩn sẵn                                                           | Lọc (nút "Lọc")                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Đơn vị tính     | Mã, Tên, Cập nhật                                                                                                                           | Ngày tạo, Người tạo                                              | Trạng thái, Ngày tạo                                                            |
| Nhóm hàng       | Mã, Tên, Cập nhật                                                                                                                           | Ngày tạo, Người tạo                                              | Trạng thái, Ngày tạo                                                            |
| Kho             | Mã, Tên (dòng phụ mờ: địa chỉ, `CellStack`, cắt một dòng, tooltip đủ), Cập nhật                                                             | Ngày tạo, Người tạo                                              | Trạng thái, Ngày tạo                                                            |
| Nhóm khách hàng | Mã, Tên, Cập nhật                                                                                                                           | Ngày tạo, Người tạo                                              | Trạng thái, Ngày tạo                                                            |
| Khu vực         | Mã, Tên, Cập nhật                                                                                                                           | Ngày tạo, Người tạo                                              | Trạng thái, Ngày tạo                                                            |
| Mặt hàng        | Mã, Tên, Nhóm hàng (chip), Đơn vị tính, Loại, Cập nhật                                                                                      | Ghi chú, Ngày tạo, Người tạo                                     | Trạng thái, Nhóm hàng, Đơn vị tính, Loại, Ngày tạo                              |
| Bảng giá        | Mã, Tên, Cập nhật                                                                                                                           | Ngày tạo, Người tạo                                              | Trạng thái, Mặt hàng (bảng giá có dòng của mặt hàng đó, `items.item`), Ngày tạo |
| Khách hàng      | Mã, Tên (dòng phụ mờ: người liên hệ), Loại, Nhóm khách hàng (chip), Khu vực, Điện thoại, Hạn mức công nợ (căn phải, "50.000.000"), Cập nhật | Mã số thuế, Email, Địa chỉ, Số ngày được nợ, Ngày tạo, Người tạo | Trạng thái, Loại, Nhóm khách hàng, Khu vực, Ngày tạo                            |

- Loại (Mặt hàng: Hàng hoá / Dịch vụ; Khách hàng: Công ty / Cá nhân) hiện bằng chữ, không icon, không chip.
- Trường lọc của ô liên kết danh mục dùng cùng nguồn với ô chọn danh mục (mục dưới) làm danh sách giá trị có tìm kiếm,
  phép so sánh "là / không là" (`in`, `notIn`).
- **Điện thoại (dưới 640px)**: thẻ (`renderCard`): hàng đầu mã đậm và nhãn "Ngừng dùng" nếu có, ⋮ ở góc phải; hàng hai
  tên; hàng ba (chỉ khi có) các mẩu phụ mỗi mẩu một chip hay chữ riêng, không dấu "·": Mặt hàng chip nhóm, đơn vị tính,
  loại; Khách hàng chip nhóm, khu vực, điện thoại; Kho dòng địa chỉ thứ nhất. Cả thẻ là link sang ngăn.
- Máy tính bảng 768: vẫn là bảng; Mặt hàng và Khách hàng dùng `fitColumns` sẵn có (cắt cột rộng nhất, không dưới 96px),
  không cuộn ngang trừ khi người dùng đã kéo rộng cột.

### Ngăn bản ghi

`CatalogRecordDrawer` (`client/pages/catalogs/record-drawer.tsx`) là `DocumentRecordDrawer` với `RecordPage` như mọi
bản ghi (record-page.md, drawer.md "Chứng từ và danh mục"): ngăn phải, co giãn, nút phóng hết cỡ vẫn là lớp phủ, ‹ › theo
danh sách vừa mở, tab Nhật ký tự thêm cuối. Danh mục chỉ khai phần riêng:

- **Đầu ngăn:** dòng nhỏ là tên danh mục, dòng lớn là "mã tên" của bản ghi (prop `title` của `RecordPage`), xuống
  dòng chứ không cắt; khi ngừng dùng thêm `StatusBadge tone='neutral' size='sm'` "Ngừng dùng".
- **Tab:** "Thông tin" (khoá `info`, tab đầu, không tham số địa chỉ) rồi "Nhật ký". Không tab nào khác. Bảng giá: bảng
  dòng giá nằm luôn trong tab Thông tin, dưới hai ô mã và tên, vì bảng giá chỉ có hai ô; tách tab chỉ thêm một lần bấm.
- **Tab Thông tin** vẽ các ô từ khai báo loại bằng `CatalogFields` (dùng chung với form thêm mới), chia nhóm bằng
  `FormSection` của `#components/overlay` (nhóm có tiêu đề 13px và đường kẻ mảnh, hai cột từ 30rem bề rộng):
  - năm danh mục đơn giản: một nhóm không tiêu đề (Mã, Tên; Kho có thêm phần gập "Liên hệ và địa chỉ" gồm tám ô một dòng, data-3);
  - Mặt hàng: "Mặt hàng" (Mã, Tên), "Phân loại" (Loại; Nhóm hàng, Đơn vị tính cùng hàng), rồi một nhóm không tiêu đề
    chỉ có ô Ghi chú (`Textarea` 3 dòng), vì nhóm một ô không có tiêu đề (dialogs.md "Thẳng hàng");
  - Khách hàng: "Khách hàng" (Mã, Tên; Loại), "Phân loại" (Nhóm khách hàng, Khu vực), "Liên hệ" (Người liên hệ, Điện thoại;
    Email; Địa chỉ cả hàng), "Thuế và công nợ" (Mã số thuế; Hạn mức công nợ, Số ngày được nợ);
  - Bảng giá: một nhóm không tiêu đề (Mã, Tên), rồi nhóm "Giá mặt hàng" kèm số dòng ở tiêu đề ("Giá mặt hàng 24") chứa
    bảng dòng giá.
- **Xem và sửa cùng một chỗ** (record-page.md "Xem và sửa", dialogs.md "sửa tại chỗ"): người có quyền sửa và bản ghi
  đang dùng thì ô là ô nhập; có thay đổi thì đầu ngăn hiện "Chưa lưu", Lưu thành nút chính, Ctrl+S lưu, đóng ngăn thì hỏi
  lại (`dirty`, `onSave`, `onDiscard` của `RecordPage`). Người chỉ xem, hoặc bản ghi đã ngừng dùng (server từ chối sửa:
  `NOT_EDITABLE`), thấy `dl` nhãn trên giá trị, ô trống ghi "Chưa đặt" (quy tắc 12). Ô liên kết ở chế độ xem là
  `RecordLink` "mã tên" sang ngăn của bản ghi đích trong phân hệ đang đứng (rồi phân hệ kia), chữ thường nếu người xem
  không mở được.
- **Cột tóm tắt** (từ 768px bề rộng ngăn, hẹp hơn thì gập dưới đầu ngăn như sẵn có). Mặc định chỉ có tên, mã, nhãn và khối
  người tạo, người sửa cuối. Thêm theo loại (`summary`):
  - Mặt hàng: "Có trong bảng giá: N", link sang danh sách Bảng giá với điều kiện Mặt hàng là mặt hàng này (đếm bằng
    `GET /api/documents/priceList/records?filter=[items.item eq id]&limit=1&count=true`).
  - Khách hàng: "Hạn mức công nợ" (số, VND) và "Số ngày được nợ".
  - Bảng giá: "Số dòng giá".
- **Khối của cột phải:** danh mục không có Người phụ trách, Tiến độ, Tiến trình duyệt, Chứng từ liên quan. Bình luận và
  Tệp đính kèm chỉ ở Mặt hàng, Bảng giá, Khách hàng; năm danh mục đơn giản không có hai thứ này. `RecordPage` hôm nay vẽ
  mọi khối có dữ liệu, nên thêm một prop `blocks` (danh sách khối được hiện) và `comments: false`; mặc định giữ nguyên cho
  chứng từ.
- **Menu "…" của đầu ngăn:** Nhân bản (endpoint `duplicate` sẵn có; mở ngăn bản sao), Sao chép liên kết, rồi "Ngừng dùng"
  hoặc "Dùng lại", đường kẻ, "Xoá" chữ đỏ. Bản ghi ngừng dùng có thêm nút phụ "Dùng lại" (outline) ở đầu ngăn, vì lúc đó
  không còn việc nào khác để làm với nó.

### Thêm mới

Theo bảng "Khi nào dùng hộp, ngăn" của [dialogs.md](dialogs.md): tối đa 8 ô và không có bảng con thì hộp giữa màn; nhiều
hơn hoặc có bảng con thì ngăn phải. `CatalogCreate` (`client/pages/catalogs/create.tsx`) chọn theo khai báo loại, cùng một
`CatalogFields` với tab Thông tin.

| Danh mục                                         | Mở bằng                         | Cỡ         |
| ------------------------------------------------ | ------------------------------- | ---------- |
| Đơn vị tính, Nhóm hàng, Nhóm khách hàng, Khu vực | `RouteDialog` khuôn danh tính   | `md` 600   |
| Kho                                              | `RouteDialog`                   | `md` 600   |
| Mặt hàng (6 ô)                                   | `RouteDialog`                   | `md` 600   |
| Khách hàng (12 ô)                                | `RouteDrawer`, bề rộng `record` | 768 / 1024 |
| Bảng giá (có dòng giá)                           | `RouteDrawer`, bề rộng `record` | 768 / 1024 |

- **Đầu:** `OverlayHeader` với `TileLead` (icon danh mục, tông phân hệ), dòng nhỏ "Thêm mặt hàng", dòng lớn là tên đang gõ
  hoặc "Mặt hàng mới" khi chưa gõ. Ngăn thêm mới dùng cùng đầu đó trong thân ngăn (`bare`, × cuối hàng tên như mọi ngăn).
- **Mã:** không bắt buộc; placeholder "Để trống để tự cấp"; hướng dẫn dưới ô "Hệ thống cấp theo mẫu số của Mặt hàng."
  Trùng mã: lỗi dưới ô "Mã MH-001 đã có: Bút bi xanh." với link "Mở" sang ngăn bản ghi đó.
- **Ô tuỳ chọn** ghi "không bắt buộc" chữ nhỏ trên dòng nhãn, không `*` (dialogs.md). Bắt buộc: Tên mọi danh mục; Mặt
  hàng thêm Nhóm hàng, Đơn vị tính, Loại; Khách hàng thêm Loại; dòng giá thêm Mặt hàng, Giá.
- **Mặc định:** Loại mặt hàng "Hàng hoá", Loại khách hàng "Công ty" (giá trị `default` của trường lựa chọn); Thêm từ trang
  có lọc Nhóm hàng là một nhóm thì Nhóm hàng điền sẵn nhóm đó.
- **Chân:** `OverlayFooter`, nút chính "Thêm mặt hàng" (tên việc theo danh mục), Huỷ nút chữ, trạng thái bên trái như mọi
  hộp. Hộp (không phải ngăn) có thêm công tắc "Thêm tiếp" bên trái nút chính (`extra`), mặc định tắt, nhớ theo trình duyệt:
  - tắt: lưu xong thì thay địa chỉ sang ngăn bản ghi vừa tạo (`replace`), toast "Đã thêm MH-0012";
  - bật: lưu xong form trống lại nhưng giữ Nhóm hàng, Đơn vị tính, Loại; con trỏ về ô Mã; toast "Đã thêm MH-0012" với
    link "Mở". Dùng khi nhập hàng loạt đơn vị tính, nhóm, mặt hàng.
- Ngăn thêm mới: lưu xong cũng thay địa chỉ sang ngăn bản ghi. Không có "Thêm tiếp" (form dài, ít khi nhập liền nhiều).
- Esc, nút ×, bấm ra ngoài khi đã gõ thì hỏi "Bỏ thay đổi" / "Tiếp tục sửa" (cơ chế chặn đóng sẵn có).

### Ô chọn danh mục

`CatalogPicker` (`client/components/catalog-picker.tsx`), dựng trên primitive `combobox` của shadcn như `OrgUnitPicker`;
dùng cho mọi ô `type: 'catalog'` trong form, trong dòng giá và trong bộ lọc.

- **Ô đóng:** chỉ hiện tên (chủ dự án, 2026-11-25: không ghép mã trước tên, kể cả trong danh sách chọn), cắt "…" ở cuối với `title` đủ. Chưa chọn:
  placeholder "Chọn nhóm hàng". Ô không bắt buộc có × để bỏ chọn; ô bắt buộc không có.
- **Mở:** popover rộng ít nhất bằng ô và tối thiểu 320px (`w-[min(22rem,calc(100vw-2rem))]`, quy tắc 1 của components.md),
  ô tìm ở đầu "Gõ mã hoặc tên", focus vào đó. Chưa gõ: 20 bản ghi đang dùng đầu tiên theo mã. Gõ: tìm ở server sau 200ms
  ngừng gõ, không dấu, mọi từ đều phải có, khớp đúng mã đứng đầu (như ô tìm danh sách). Mỗi dòng một hàng: mã mờ
  `tabular-nums` rồi tên; dòng quá dài cắt "…" và có `title`. Dòng đang trỏ nền `accent`, dòng đang chọn có dấu ✓ ở phải.
- **Chỉ bản ghi đang dùng được chọn.** Server chỉ trả bản ghi đang dùng. Giá trị đang lưu trỏ tới bản ghi đã ngừng dùng
  thì ô đóng vẫn hiện nó, thêm nhãn nhỏ "Ngừng dùng" sau tên, và dòng hướng dẫn dưới ô "Nhóm hàng này đã ngừng dùng. Giữ
  được, nhưng chọn lại thì chỉ chọn được nhóm đang dùng." Bản ghi bị ngừng dùng giữa lúc đang chọn: server trả 400, lỗi
  dưới ô "Nhóm hàng này vừa ngừng dùng. Chọn nhóm khác."
- **Trạng thái trong danh sách** (mẫu Atlassian): đang tải là một dòng `Spinner` "Đang tìm…"; không có kết quả là ô icon
  24px và "Không có nhóm hàng nào khớp "abc"."; lỗi là "Không tải được danh sách." với nút chữ "Thử lại". Trong dòng giá,
  mặt hàng đã có ở dòng khác hiện mờ, không chọn được, dòng phụ "Đã có ở dòng 3".
- **Bàn phím:** ↑↓ chọn, Enter lấy, Esc đóng và trả focus về ô, Tab rời ô. Gõ chữ khi ô đang focus (đóng) thì mở và điền
  chữ đó vào ô tìm, để người nhập nhanh không phải bấm chuột.
- **Điện thoại (dưới 640px):** mở bằng `Sheet` từ đáy (`max-h-[85dvh]`, có thanh kéo), ô tìm trên cùng, dòng cao 44px.
  Mở bằng chạm thì focus vào tấm, không bật bàn phím, cho tới khi chạm vào ô tìm (quy tắc chạm của components.md).
- **Tạo ngay từ ô chọn** (chủ dự án, 2026-11-25, theo "Tạo nhóm hàng" của ERPNext). Ô liên kết danh mục trong form bản ghi,
  form Thêm và dòng giá của Bảng giá dùng `LinkPicker` (`client/pages/catalogs/link-picker.tsx`, bọc `CatalogPicker`):
  - Người có quyền `create` trên danh mục đích (`useDocumentCan`) thấy dòng cuối danh sách "Tạo nhóm hàng “abc”" (chưa
    gõ: "Tạo nhóm hàng mới"), cao 44px khi chạm, chọn được bằng ↑↓ và Enter như mọi dòng. Không quyền thì không có dòng. Bộ
    lọc của danh sách không có dòng này.
  - Chữ đang gõ trùng tên một bản ghi đã có (không phân biệt hoa thường và dấu) thì không hiện dòng tạo, chỉ hiện bản ghi.
  - Danh mục đích chỉ cần tên (Đơn vị tính, Nhóm hàng, Nhóm khách hàng, Khu vực, Kho, Bảng giá; quyết định lúc bấm theo
    mô tả loại: không có trường bắt buộc nào ngoài tên và mã): tạo ngay bằng tên đã gõ, mã tự cấp, cùng khoá thao tác như
    form Thêm, chọn luôn vào ô, toast "Đã tạo <tên>". Lỗi server hiện trong danh sách, chữ đang gõ còn nguyên.
  - Danh mục đích có trường bắt buộc khác (Mặt hàng cần Nhóm hàng, Đơn vị tính, Loại; Khách hàng cần Loại): mở hộp Thêm
    của danh mục đó (`quick-create.tsx`, `FormDialog` cỡ `md`, bottom sheet trên điện thoại) chồng lên form hiện tại, điền
    sẵn tên, con trỏ vào trường bắt buộc còn trống đầu tiên. Lưu xong đóng hộp và chọn bản ghi mới vào ô; Huỷ (hay Esc,
    hỏi "Bỏ thay đổi" nếu đã sửa) thì quay lại form bên dưới nguyên dữ liệu. Hộp này là hộp chồng lên hộp hoặc ngăn, ngoại
    lệ so với overlay.md ("hộp chỉ mở thêm hộp xác nhận") theo lệnh của chủ dự án.

### Ô lựa chọn cố định, ô số

- **Trường lựa chọn** (`type: 'choice'`, `ChoiceField`): tối đa 3 giá trị là `toggle-group` một lựa chọn kiểu nút ghép
  (`SegmentedFilter` sẵn có, không số đếm), rộng hết ô trên điện thoại; từ 4 giá trị là `select` của shadcn. Luôn có giá
  trị mặc định khi khai báo có `default`, nên không có trạng thái "chưa chọn" cho Loại. Chế độ xem: chữ của giá trị.
- **Tiền** (Hạn mức công nợ; Giá trên dòng giá): `InputGroup` với ô căn phải và hậu tố "VND" mờ ở cuối, bàn phím số
  (`inputMode='decimal'`). Đang gõ thì giữ đúng chữ đã gõ; rời ô thì hiện nhóm nghìn theo ngôn ngữ ("50.000.000"). Âm là
  lỗi dưới ô "Không được âm." (client kiểm trước, server vẫn kiểm `min`).
- **Số ngày được nợ:** ô số nguyên căn phải, hậu tố "ngày", `inputMode='numeric'`; số lẻ hay âm là lỗi "Nhập số ngày
  nguyên, từ 0."
- **Email, điện thoại, mã số thuế:** ô chữ thường (`type='email'`, `type='tel'`); không kiểm định dạng ở client ngoài
  email.

### Bảng dòng giá

`PriceLinesEditor` (`client/pages/catalogs/price-lines.tsx`), trong tab Thông tin của Bảng giá và trong ngăn thêm mới.
Dữ liệu là dòng `items` của bản ghi (`item`, `price`), lưu cùng một lần Lưu với bản ghi.

```text
 Giá mặt hàng 24                              [Tìm trong dòng giá]  [+ Thêm nhiều mặt hàng…]
 ┌────┬────────────────────────────────────────────────┬──────────────────┬────┐
 │ #  │ Mặt hàng                                       │        Giá (VND) │    │
 ├────┼────────────────────────────────────────────────┼──────────────────┼────┤
 │ 1  │ [MH-0001 Bút bi xanh                        ▾] │ [        3.500 ] │ ×  │
 │ 2  │ [MH-0002 Bút bi đỏ                          ▾] │ [        3.500 ] │ ×  │
 │ 3  │ [MH-0001 Bút bi xanh                        ▾] │ [              ] │ ×  │
 │    │ ⚠ Mặt hàng này đã có ở dòng 1.                 │ ⚠ Nhập giá.      │    │
 └────┴────────────────────────────────────────────────┴──────────────────┴────┘
 [+ Thêm dòng]
```

- **Bảng** (bề rộng của nhóm từ 40rem, container query): hàng tiêu đề như `DataTable` (30px, nền `--muted`, chữ 14px
  `--muted-foreground`), dòng 40px kẻ mảnh. Cột: số dòng (40px, mờ, `tabular-nums`), Mặt hàng (`CatalogPicker` không viền
  cho tới khi rê chuột hay focus, chiếm phần còn lại), Giá (VND) (ô tiền căn phải, 160px), nút xoá dòng (icon ×, 32px,
  44px khi chạm, `aria-label` "Xoá dòng 3"). Không dùng `DataTable` ở đây: đây là form, không phải danh sách (giống "Form
  nhiều dòng cố định" của visual-language.md).
- **Thêm dòng:** nút ghost "+ Thêm dòng" dưới bảng thêm một dòng trống và mở ô chọn mặt hàng của nó. "Thêm nhiều mặt
  hàng…" (nút outline ở đầu nhóm) mở `FormDialog` cỡ `md`: ô tìm, danh sách mặt hàng đang dùng có ô chọn (mặt hàng đã có
  trong bảng giá hiện mờ, ghi "Đã có"), chân "Thêm 12 mặt hàng". Các dòng mới vào cuối bảng với giá trống, con trỏ vào ô
  giá của dòng mới đầu tiên. Đây là ý của Medusa: chọn hàng trước, nhập giá sau.
- **Nhập như bảng tính:** Enter trong ô giá sang ô giá dòng dưới (dòng cuối thì thêm dòng mới); Shift+Enter lên trên;
  Tab đi Mặt hàng → Giá → nút xoá → dòng sau.
- **Báo trùng mặt hàng:** ngay khi chọn, dòng trùng có viền đỏ ở ô Mặt hàng và lỗi dưới ô "Mặt hàng này đã có ở dòng 1."
  (số dòng là số của dòng kia, có thể bấm để cuộn tới). Ô chọn cũng làm mờ mặt hàng đã có, nên thường không chọn trùng
  được; lỗi này còn cho trường hợp server trả 400 theo dòng (`items.<i>.item`), gắn vào đúng dòng.
- **Kiểm khi lưu:** dòng trống cả hai ô bị bỏ qua, không báo lỗi; dòng thiếu một ô báo lỗi dưới ô đó ("Chọn mặt hàng.",
  "Nhập giá."); giá âm "Không được âm.". Lưu khi có lỗi: con trỏ về ô lỗi đầu tiên, `RecordPage` đánh dấu tab.
- **Xoá dòng:** bấm × là xoá ngay, không hỏi; còn chưa lưu thì "Huỷ" của `RecordPage` trả lại.
- **Tìm trong dòng giá:** chỉ hiện khi có từ 10 dòng; lọc ngay ở client theo mã hoặc tên mặt hàng (không dấu), không đổi
  thứ tự, giữ số dòng gốc ở cột #; chữ "Không có dòng nào khớp "abc"." khi rỗng.
- **Rỗng:** chưa có dòng nào thì thay bảng bằng một khối mờ: ô icon 32px `Tags`, "Chưa có giá nào", câu "Thêm mặt hàng và
  giá bán của nó trong bảng giá này.", và hai nút "+ Thêm dòng", "Thêm nhiều mặt hàng…" (hai nút này không lặp vì lúc đó
  bảng và nút dưới bảng chưa hiện).
- **Chế độ xem:** cùng bảng, không ô nhập: Mặt hàng là `RecordLink` "mã tên", Giá là số nhóm nghìn căn phải. Không cột
  xoá.
- **Hẹp (dưới 40rem bề rộng nhóm, gồm điện thoại):** mỗi dòng là một khối: hàng trên "Dòng 3" mờ và nút ⋯ (44px, menu
  "Xoá dòng"); dưới là ô Mặt hàng rộng hết khối, rồi ô Giá rộng hết khối. Khối ngăn nhau bằng đường kẻ mảnh, không khung
  (không thẻ trong thẻ). "+ Thêm dòng" là nút outline rộng hết bề ngang.
- Giới hạn: bảng vẽ mọi dòng, không ảo hoá; đủ cho vài trăm dòng. Bảng giá nghìn dòng là việc sau.

### Ngừng dùng, dùng lại, xoá

- **Menu ⋮ của dòng** (`RowActions`, chỉ những mục người xem được làm): Mở, Nhân bản, "Ngừng dùng" hoặc "Dùng lại", đường
  kẻ, "Xoá" chữ đỏ. Không có thao tác hàng loạt mới (bảng không có ô chọn, trừ khi loại đã có Xuất Excel như sẵn có).
- **Ngừng dùng và Dùng lại** làm ngay, không hỏi: đổi được ngược lại bất cứ lúc nào. Toast "Đã ngừng dùng NH-003" kèm
  "Hoàn tác" (gọi Dùng lại); "Đã dùng lại NH-003". Danh sách đọc lại; dòng vừa ngừng dùng biến khỏi danh sách đang lọc
  "Đang dùng", nên toast là chỗ duy nhất để hoàn tác. Ngăn đang mở đổi nhãn và chế độ (ngừng dùng thì chỉ xem).
- **Xoá** mở `DangerDialog` cỡ `sm` (dialogs.md "Nguy hiểm"): đầu "Xoá nhóm hàng" và "NH-003 Văn phòng phẩm"; hai lựa
  chọn, lựa chọn an toàn đứng đầu và chọn sẵn:
  1. "Ngừng dùng" — "Không chọn được ở bản ghi mới; bản ghi đang dùng nó giữ nguyên. Dùng lại được." Nút chính "Ngừng
     dùng" (nút thường).
  2. "Xoá hẳn" — "Mất hẳn bản ghi này; nhật ký của nó vẫn còn trong Nhật ký chung." Ghi chú chân "Không hoàn tác được." Nút
     chính đỏ "Xoá nhóm hàng". Không bắt gõ tên: bản ghi đang được dùng không xoá được (server chặn), nên bản ghi xoá được
     là bản ghi chưa ai dùng.
- **Server trả 409 (đang được dùng):** hộp không đóng; dưới lựa chọn "Xoá hẳn" hiện `Alert` đỏ "Không xoá được: NH-003
  đang được dùng ở 12 chỗ." và dưới đó mỗi mục của `usages` một dòng ("Mặt hàng: 10", "Bảng giá, dòng giá: 2"), rồi câu
  "Ngừng dùng để không ai chọn được nữa."; lựa chọn quay về "Ngừng dùng" và "Xoá hẳn" bị khoá
  trong hộp này. Xoá từ đầu ngăn cũng vậy.
- Xoá xong: đóng ngăn nếu đang mở (về danh sách với đúng truy vấn cũ), toast "Đã xoá NH-003", danh sách đọc lại.

### Trạng thái

| Chỗ                 | Đang tải                                                   | Rỗng                                                                                                                                                                                                                                            | Lỗi                                                                           | Không có quyền                                                                                                         |
| ------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Danh sách           | Hàng tiêu đề và dòng `Skeleton` của `DataTable`            | Chưa có bản ghi nào: `EmptyState` ô 48px icon danh mục tông phân hệ, tiêu đề và câu ở bảng chữ, không nút (nút Thêm đã ở đầu trang); người không được thêm thì câu "Bạn chưa được thêm …; hỏi quản trị nếu cần."                                | `ListFeedback` sẵn có: mạng hoặc 500 có "Thử lại"; 403 không có               | Trang ẩn khỏi menu; mở thẳng địa chỉ thì "Không có quyền truy cập" của khung, không tải trang                          |
| Danh sách, đang lọc |                                                            | Không có gì khớp: `EmptyState variant='filtered'` nêu chữ tìm và số điều kiện, nút "Xoá tìm kiếm và bộ lọc". Chỉ vì đang ẩn bản ghi ngừng dùng (không điều kiện nào, có bản ghi ngừng dùng): "Không có … đang dùng", nút "Hiện cả … ngừng dùng" |                                                                               |                                                                                                                        |
| Ngăn bản ghi        | `LoadingPage` của `RecordPage` (khung đầu, hàng tab, khối) |                                                                                                                                                                                                                                                 | 404 "Không tìm thấy" và "Về danh sách …"; 500 có "Thử lại"                    | 403: trang lỗi "Bạn không có quyền xem bản ghi này"; người chỉ xem thấy `dl`, không Lưu, menu không có Ngừng dùng, Xoá |
| Hộp, ngăn thêm mới  | Nút chính "Đang thêm…" và khoá form                        |                                                                                                                                                                                                                                                 | Lỗi theo ô dưới ô; lỗi không gắn được ô thì `Alert` đầu thân; chân ghi số lỗi | Không có nút Thêm; mở thẳng `…/new` thì 403 của server hiện trong hộp như lỗi chung                                    |
| Ô chọn danh mục     | Dòng "Đang tìm…"                                           | "Không có … nào khớp "abc"."                                                                                                                                                                                                                    | "Không tải được danh sách." và "Thử lại"                                      | Server từ chối (người không được tạo hay sửa loại đang mở): dòng lỗi chung                                             |
| Trang chủ phân hệ   | Ô số liệu khung xám, danh mục hiện ngay (từ route)         | Mới cập nhật: "Chưa có thay đổi nào"                                                                                                                                                                                                            | Ô số "—" kèm tooltip; Mới cập nhật "Không tải được" và "Thử lại"              | Ô và dòng của danh mục không được xem thì không có                                                                     |

"Phát hiện đang ẩn bản ghi ngừng dùng": chỉ khi danh sách rỗng mà không có điều kiện và không tìm, trang hỏi thêm một
lần `active eq false, limit=1`; có kết quả thì hiện câu thứ hai.

### Chữ hiển thị

Khoá dịch trong `client/locales/en-US.ts`, `vi-VN.ts`, `zh-CN.ts`, nhóm `catalogs.<key>.*` (`title`, `description`, `new`,
`newTitle`, `emptyTitle`, `emptyText`) và `catalogs.common.*` cho phần chung (Ngừng dùng, Dùng lại, Thêm tiếp, Cập nhật,
"Để trống để tự cấp"…). Tiếng Việt:

| Danh mục        | Tiêu đề, mô tả trang                                                     | Nút thêm               | Rỗng                                                                                        |
| --------------- | ------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------- |
| Đơn vị tính     | "Cách đếm hàng như Cái, Hộp, Kg; mỗi mặt hàng dùng một đơn vị."          | "Thêm đơn vị tính"     | "Chưa có đơn vị tính nào" / "Thêm các đơn vị như Cái, Hộp, Kg trước khi thêm mặt hàng."     |
| Nhóm hàng       | "Xếp mặt hàng theo nhóm để tìm và lọc nhanh."                            | "Thêm nhóm hàng"       | "Chưa có nhóm hàng nào" / "Mỗi mặt hàng thuộc một nhóm; thêm nhóm trước khi thêm mặt hàng." |
| Kho             | "Nơi cất hàng, kèm địa chỉ."                                             | "Thêm kho"             | "Chưa có kho nào" / "Thêm kho để sau này nhập xuất hàng theo từng nơi."                     |
| Nhóm khách hàng | "Chia khách hàng thành nhóm như Đại lý, Khách lẻ."                       | "Thêm nhóm khách hàng" | "Chưa có nhóm khách hàng nào" / "Thêm nhóm để phân loại và lọc khách hàng."                 |
| Khu vực         | "Vùng bán hàng của khách hàng."                                          | "Thêm khu vực"         | "Chưa có khu vực nào" / "Thêm khu vực để biết khách hàng ở vùng nào."                       |
| Mặt hàng        | "Hàng hoá và dịch vụ bạn bán; mỗi mặt hàng một nhóm và một đơn vị tính." | "Thêm mặt hàng"        | "Chưa có mặt hàng nào" / "Thêm mặt hàng để đưa vào bảng giá."                               |
| Bảng giá        | "Giá bán của từng mặt hàng, tính bằng VND."                              | "Thêm bảng giá"        | "Chưa có bảng giá nào" / "Thêm bảng giá rồi nhập giá cho từng mặt hàng."                    |
| Khách hàng      | "Công ty và cá nhân mua hàng, kèm liên hệ và hạn mức công nợ."           | "Thêm khách hàng"      | "Chưa có khách hàng nào" / "Thêm khách hàng để dùng khi lập báo giá và đơn hàng sau này."   |

Dòng mô tả của trang cũng là mô tả mờ ở dòng của danh mục trên trang chủ phân hệ.

### Kích thước màn hình

| Bề rộng    | Trang chủ phân hệ                                       | Danh sách                                  | Ngăn bản ghi                                                                                     | Thêm mới                                          |
| ---------- | ------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| 1440       | Thanh phân hệ và tầng 2 cố định; ô số một hàng; hai cột | Bảng đủ cột mặc định                       | Mặt hàng, Bảng giá, Khách hàng 1024px có cột tóm tắt 280px; danh mục đơn giản 672px, tóm tắt gập | Hộp 600px; ngăn 1024px                            |
| 1024       | Thanh phân hệ, tầng 2 trong ngăn trái; hai cột          | Bảng; `fitColumns` nếu chật                | 768px, tóm tắt gập dưới đầu ngăn                                                                 | Hộp 600px; ngăn 768px                             |
| 768 (chạm) | Như 1024, mọi chỗ bấm 44px                              | Bảng, dòng 44px, nút ‹ › cuộn cột khi chật | 768px gần hết màn; mép kéo và nút phóng 44px                                                     | Hộp 600px; ngăn 768px                             |
| 390 (chạm) | Một cột; ô số lưới hai cột                              | Thẻ; nút Thêm là nút icon 44px ở đầu trang | Hết màn hình, không mép kéo, không nút phóng; hàng tab cuộn ngang có ›                           | Hộp thành tấm từ đáy, chân hai hàng; ngăn hết màn |

Không có nút hình viên thuốc ở đâu: nút, ô nhập, nút ghép của Loại dùng góc `--radius-control`; chip nhóm góc
`rounded-md`; chỉ nhãn trạng thái "Ngừng dùng" là pill vì nó là trạng thái.

### Cần từ phần server

Phiên server đang làm song song. Lúc viết (2026-11-25, bản chưa commit của phiên đó), những thứ giao diện cần đã có:

- `GET /api/documents/:type/options/:field` nhận ô `catalog` (cả `<dòng>.<ô>`, như `items.item`): bản ghi đang dùng,
  có `code` và `active`, tìm theo mã và ô `searchable`, 20 một lần, không đòi quyền xem danh mục đích; `ids=` trả cả
  bản ghi đã ngừng dùng. Đây là nguồn của ô chọn danh mục và của trường lọc ô liên kết.
- Danh sách và một bản ghi trả `refs.catalogs` (nhãn mã và tên của bản ghi đích), nên bảng và chế độ xem không đọc thêm.
- `PUT /api/documents/:type/records/:id/active` để Ngừng dùng và Dùng lại.
- Xoá bản ghi đang được dùng trả 409 `RECORD_IN_USE`, `error.metadata` có `count` (tới 1.000, `capped` khi quá) và
  `usages` (`type`, `title`, `line`, `field`, `count`).

Còn phải hỏi lại phiên server khi build (giao diện theo đúng hợp đồng nó chốt):

1. Sắp cột liên kết danh mục theo mã của bản ghi đích (quy tắc "mọi cột dữ liệu sắp được").
2. Lỗi theo dòng có đường dẫn `items.<chỉ số>.<ô>` để gắn vào đúng dòng.
3. Dòng `items.item` của Bảng giá `filterable`, để đếm và lọc bảng giá có một mặt hàng.

### Chốt khi build gói 1 (2026-11-25)

Những chỗ thiết kế ở trên chưa nói tới, hoặc phải làm khác:

- **Tên quyền trang.** Route con `new` và `:id` kế thừa quyền của trang danh sách nhưng vẫn cần dòng trong
  `page-permission-titles.ts` (test bắt mọi route nằm dưới một quyền trang); file này sinh các dòng đó từ
  `CATALOG_PLACES`, nên câu "không cần tên" ở mục "Route, icon và id trang" không còn đúng.
- **Trang chủ phân hệ** nhận ra mình bằng địa chỉ (`useMatch('/<phân hệ>')`): nhóm menu không có trang nhưng cũng khớp
  địa chỉ phân hệ, nên `Outlet` ở đó không bao giờ rỗng.
- **Mã khi sửa:** ô chỉ đọc, có chữ "Mã không đổi được sau khi đã cấp."; giao diện không gửi `code` khi lưu.
- **Con trỏ khi mở "Thêm":** vào ô Mã trên màn có chuột (cùng chỗ với sau "Thêm tiếp"); màn chạm không đặt vào ô nào để
  bàn phím không che form.
- **Hộp Thêm không dùng `<form>`** (bộ chặn đóng đếm `<form>` là chưa lưu kể cả sau khi đã lưu); Enter trong ô một dòng
  gửi form. Ngăn Thêm có đầu riêng cùng bố cục với `OverlayHeader`.
- **Xoá:** bản ghi đã ngừng dùng, hoặc người không được sửa, thì hộp chỉ còn "Xoá hẳn"; bị 409 thì lúc đó hộp không còn
  gì để bấm ngoài Huỷ.
- **Menu "…"**: "Ngừng dùng" mờ khi form đang có thay đổi chưa lưu.
- **Nút "Dùng lại" ở đầu ngăn** khi ngăn hẹp (dưới `@xl/record`) chỉ còn icon, tên nút giữ cho trình đọc màn hình: chữ
  của nút làm mã dài bị bẻ giữa từ ở 390.
- **Ô số liệu Bảng giá** ở trang chủ Bán hàng không có dòng phụ.
- **Giá trị mặc định** mà server không khai (Loại khách hàng "Công ty") khai ở `defaults` của `CatalogConfig`.

### Chốt khi build Mặt hàng (2026-11-25)

Nửa Mặt hàng của gói 2.

- **"Có trong bảng giá"** đã có, không cần bảng dòng giá (`item-summary.tsx`). Số thành link khi người xem mở được trang
  Bảng giá, tức là từ khi gói 3 bật Bảng giá; gói đó phải khai `items.item` trong `filters` thì link mới lọc đúng. Đang
  đếm, bị từ chối hay lỗi thì không có dòng này. Trang đọc nó từ đầu ngăn nên mở thẳng tab Nhật ký vẫn có.
- **Điền sẵn khi Thêm** từ danh sách đang lọc đúng một giá trị áp cho cả Nhóm hàng, Đơn vị tính và Loại (ba ô mà "Thêm
  tiếp" giữ), không chỉ Nhóm hàng.
- **Hộp Thêm:** gõ lại hay chọn một ô thì lỗi của ô đó mất ngay.
- **Ô chọn danh mục:** Esc khi danh sách rỗng chỉ đóng danh sách; trên điện thoại ô có mũi tên và khung trung tính như
  trên máy bàn.

### Chốt khi build Khách hàng (2026-11-25)

- **Loại "Công ty"** nay server khai `default`, nên `CatalogConfig` của Khách hàng không khai `defaults`.
- **Điền sẵn khi Thêm** từ danh sách đang lọc đúng một giá trị áp cho Loại, Nhóm khách hàng, Khu vực.
- **Ô số nguyên gửi lên là số** (`creditDays`): server từ chối chuỗi.
- **Tóm tắt là chữ thuần** ("Chưa đặt" khi trống): dòng tóm tắt gập của ngăn hẹp chỉ in được chuỗi.
- **768:** tám cột mặc định không vừa dù mỗi cột đã co tới 96px, nên bảng cuộn ngang với nút ‹ ›; câu "không cuộn
  ngang" chỉ giữ được cho Mặt hàng.
- **Lỗi trong ngăn bản ghi** (mọi danh mục): gõ lại tới khi ô qua được kiểm của form thì lỗi dưới ô và chấm đỏ ở tab
  mất; chưa hợp lệ thì lỗi còn.
- **Đóng ngăn** (mọi chứng từ và danh mục) bỏ `detailTab` khỏi địa chỉ; ‹ › giữa các bản ghi vẫn giữ tab đang mở.

### Chốt khi build Bảng giá (2026-11-25)

- **Đường dẫn lỗi dòng** trong form giữ nguyên của server (`lines.items.<i>.<ô>`, cùng quy ước với thân request). Xoá
  hay thêm dòng thì lỗi đi theo dòng của nó (`movedProblems`); `RecordPage` đổi `dropErrors` thành `replaceErrors`.
- **Trùng mặt hàng** được form tự chặn khi lưu, không chỉ báo trên dòng.
- **Giá gửi lên là số.**
- **"Thêm nhiều mặt hàng…"** đọc ô chọn của server, 20 mặt hàng một lần, có dòng "gõ để tìm thêm" khi đủ 20; mặt hàng
  đã chọn giữ qua các lần tìm; thêm vào theo thứ tự mã. Dòng trống đang có trong bảng bị bỏ khi thêm.
- **Tìm trong dòng giá** không giấu dòng đang điền dở hay đang có lỗi.
- **Bảng hẹp** có chữ mờ "Giá" trong ô giá, vì ở đó không có hàng tiêu đề.
- **Lọc theo Mặt hàng:** điều kiện đến từ địa chỉ (link của Mặt hàng) được hỏi tên theo `ids=` để chip đọc tên.
- **Tóm tắt gập** in được giá trị là link: `RecordSummaryItem` có thêm `text`.
- **Server chưa chặn độ lớn của giá:** trên dữ liệu dev, giá 3 số lẻ hay 17 chữ số vẫn lưu, dù cột khai (18,2).

### Gói việc build

Ba gói. Gói 1 làm trước; gói 2 và gói 3 chạy song song sau gói 1, không đụng file của nhau. Mỗi gói tự viết test của nó
(trang trong `tests/client/` từ `page-harness.test.tsx`, route test, `page-permission-titles.test.ts`,
`module-tones.test.ts`), chạy responsive-check ở 390, 810, 1080 có chạm và mở đủ "States to open" của components.md với
dữ liệu dev dài nhất.

1. **Khuôn chung và hai phân hệ.** Route hai phân hệ (icon, tông, nhóm `section`, ẩn phân hệ rỗng trong
   `navigation-transform.ts`, ghi `.agents/rules/shell.md`); `catalogRoutes`; `CatalogListPage` (cột theo cấu hình, lọc
   "Trạng thái" mặc định đang dùng, chip nhóm, cột Cập nhật, thẻ điện thoại, các trạng thái rỗng); `CatalogRecordDrawer`
   (tab Thông tin, menu Ngừng dùng / Dùng lại / Xoá, `DangerDialog` và 409, prop `blocks` và `comments` của
   `RecordPage`); `CatalogCreate` (hộp hoặc ngăn theo khai báo, Thêm tiếp); `CatalogFields`, `ChoiceField`, ô tiền và
   số; `CatalogPicker` (thử bằng loại giả trong test); trang chủ hai phân hệ; `DOCUMENT_TYPE_ROUTES` nhiều route;
   `drawer-widths.ts`; chữ ba ngôn ngữ; ghi các thành phần mới vào `.agents/rules/components.md`. Bật năm danh mục đơn
   giản (Đơn vị tính, Nhóm hàng ở hai phân hệ, Kho, Nhóm khách hàng, Khu vực) để kiểm khuôn trên dữ liệu thật.
2. **Mặt hàng và Khách hàng.** Cấu hình cột, lọc, thẻ điện thoại, nhóm ô của tab Thông tin, tóm tắt ("Có trong bảng
   giá", hạn mức, số ngày nợ), hộp thêm Mặt hàng, ngăn thêm Khách hàng; route Mặt hàng ở hai phân hệ.
3. **Bảng giá.** Cấu hình cột và lọc theo Mặt hàng, `PriceLinesEditor` (bảng, khối hẹp, báo trùng, Enter như bảng tính,
   tìm trong dòng, rỗng), hộp "Thêm nhiều mặt hàng…", ngăn thêm Bảng giá, tóm tắt "Số dòng giá"; test trình duyệt cho
   bảng dòng ở 1440 và 390 (thêm, trùng, xoá, lưu, lỗi theo dòng).

## Đợt 2 — người phụ trách và danh sách khách hàng

Quyết định của chủ dự án, 2026-11-25. Đã code; **chưa kiểm trên trình duyệt qua đủ 4 cỡ màn hình** (xem cuối mục).

### Người phụ trách (mọi danh mục, trừ danh mục khai báo kế toán)

**Ngoại lệ (chủ dự án hỏi 2026-11-28 "sao lại có cột người phụ trách"):** các danh mục khai báo kế toán không có người
phụ trách: năm tài chính, ngân hàng, tài khoản ngân hàng, hình thức thanh toán, điều khoản thanh toán, mẫu điều khoản thanh
toán, mẫu thuế bán, mẫu thuế mua, mẫu thuế theo mặt hàng, sơ đồ tài khoản, trung tâm chi phí. Cấu hình `noOwner` bỏ cả cột
danh sách, điều kiện lọc, nút "Đổi người phụ trách" của thanh chọn hàng loạt và khối "Người phụ trách" ở ngăn bản ghi.
Khách hàng, nhà cung cấp, mặt hàng, bảng giá và các nhóm giữ nguyên. Chứng từ (phiếu kế toán) không đổi.

- **Danh sách:** cột "Người phụ trách" (avatar 24px và tên) hiện mặc định, sau cột Trạng thái; lọc được theo người
  (có "Của tôi" = `@me`) trong nút Lọc. Cột "Cập nhật" chỉ còn thời gian tương đối (tooltip: giờ đầy đủ và tên người
  sửa), bỏ avatar để cột avatar duy nhất là của người phụ trách. "Người tạo" vẫn là cột ẩn sẵn.
- **Ngăn bản ghi:** khối "Người phụ trách" của trang bản ghi dùng chung hiện ở cả danh mục "simple"; nút "Đổi" theo
  quyền `changeOwner` của bundle. Hộp chọn người dùng `UserPicker` với quy tắc `mayOwn` (record-page.md).
- **Chuyển hàng loạt:** thanh "Đã chọn N mục" có nút "Đổi người phụ trách" (chỉ khi người xem có `changeOwner` trên loại).
  Hộp chọn người dùng `GET /api/documents/:type/ownerOptions` (mức loại: người có vai trò xem loại đó, kèm dòng mờ
  khi có người bị loại); nút xác nhận "Chuyển N …". Gọi `PUT /api/documents/:type/owner` `{ ids, ownerId }`, tối đa 500
  id, kèm `Idempotency-Key`. Server xét từng bản ghi bằng quyền `changeOwner` của người gọi trên bản ghi đó, trong một
  savepoint; bản ghi bị từ chối (`ACTION_DENIED`, `DOC_NOT_FOUND`, `OWNER_LOCKED`) nằm trong `rejected`, phần còn lại
  vẫn đổi; mỗi bản ghi được đổi có dòng audit `record.changeOwner` riêng. Người nhận không có vai trò xem loại: 400
  `OWNER_CANNOT_VIEW` cho cả lệnh. Hộp báo "Đã chuyển 12 khách hàng cho Nguyễn A"; có bản ghi bị từ chối thì chuyển sang
  màn kết quả liệt kê tối đa 5 mã kèm lý do.
- **Giới hạn đã biết:** ô chọn của bảng chỉ chọn trong trang đang xem (tối đa 100 dòng/trang), nên "chọn tất cả" chuyển
  được tối đa một trang mỗi lần. Chưa có "chọn mọi bản ghi khớp bộ lọc".
- **Nhật ký:** dòng "đổi người phụ trách từ A sang B" tên cả hai người: server gắn `people` (id → tên) vào dòng
  `record.changeOwner` của `GET …/activity`, một lần đọc cho cả trang. Trước đó chỉ người đang là chủ có tên, người cũ
  hiện id.

### Danh sách Khách hàng

- Cột **Trạng thái** (chip) cho mọi danh mục: "Đang dùng" tông `success`, "Ngừng dùng" tông `neutral`
  (`STATE_TONES` trong `list-model.ts`). Đây là trạng thái của riêng danh mục nên dùng tông ngữ nghĩa chứ không dùng bảng
  màu trạng thái chứng từ (table.md mục 4); trạng thái thứ ba (tạm khoá giao dịch) thêm một mục vào `STATE_TONES` và một
  nhánh trong `stateOf`, tông `warning`. Chip thay nhãn "Ngừng dùng" cạnh mã trên bảng; thẻ điện thoại vẫn giữ nhãn.
- **Ô lọc nhanh** Nhóm khách hàng và Khu vực trên thanh công cụ (`quickFilters` trong `config.ts`). Cùng một điều kiện
  với nút Lọc và địa chỉ: chọn ở ô thì hiện chip, và ngược lại; điều kiện nhiều giá trị hay "không là" tạo từ nút Lọc hiện
  trên ô là "Nhóm khách hàng: 2" kèm ×.
- **Tìm** theo điện thoại, địa chỉ, người liên hệ, email, mã số thuế (khai `searchable`). Migration
  `202611251100_backfill_customer_search_text` tính lại `searchText` của khách đã có (migration tạo bảng không sửa vì dev
  DB đã chạy nó). Placeholder: "Tìm mã, tên, điện thoại, địa chỉ…".
- **Sắp xếp:** ô chọn "Mới tạo / Mới sửa / Tên A–Z / Mã" ở thanh công cụ của mọi danh mục, ghi đúng sort mà bấm tiêu đề cột
  ghi (địa chỉ giữ một sort). Mới tạo là không sort (mặc định của server).
- **Số bình luận** cạnh mã (icon và số, chỉ khi > 0): `GET …/records?comments=true` trả thêm `commentCounts` (id → số),
  một truy vấn nhóm cho cả trang, không N+1; chỉ danh sách danh mục xin.
- **Cột mặc định của Khách hàng đổi:** "Loại" và "Khu vực" ẩn sẵn (bật lại ở Cấu hình cột) vì thêm Trạng thái và Người phụ
  trách làm bảng không còn vừa 1024px. Nhóm khách hàng vẫn là chip, Khu vực có ô lọc nhanh riêng.

### Ô bổ sung (Đợt 2, chủ dự án chốt 2026-11-25)

Migration `202611251200_catalog_extra_fields` thêm cột cho cả 4 bảng; bảng đã có bản ghi thì cột có/không mặc định
không. Ô liên kết có index và quan hệ `<field>Record` như mọi cột trỏ danh mục. Không ô nào `searchable`, nên
`searchText` không đổi.

- **Khách hàng:** `defaultPriceList` (Bảng giá mặc định, không bắt buộc, nhóm form "Phân loại"); `onHold` (Tạm khoá giao
  dịch) và `holdReason` (Lý do tạm khoá, tối đa 255 ký tự, nhóm form mới "Giao dịch"). Lý do chỉ hiện khi bật; tắt
  thì xoá lý do trong form. Khoá chưa chặn gì vì chưa có đơn hàng: đơn hàng sau này đọc `onHold` khi lập.
- **Nhóm khách hàng:** `defaultPriceList`. **Quy tắc cho đơn hàng sau này:** khách có bảng giá mặc định thì lấy bảng đó;
  không có thì lấy của nhóm khách hàng; cả hai không có thì không có giá mặc định. Chưa có chỗ dùng nên chỉ ghi quy
  tắc.
- **Mặt hàng:** `standardPrice` (Giá bán chuẩn, decimal ≥ 0, `[18, 2]`, cột "Giá bán chuẩn" hiện mặc định);
  `maxDiscount` (Chiết khấu tối đa, decimal 0 đến 100, `[5, 2]`, ô nhập có "%"); `defaultWarehouse` (Kho mặc định);
  `description` (Mô tả, text dài). Ba ô cuối ẩn sẵn trong bảng. Nhóm form mới "Giá và kho".
- **Đơn vị tính:** `wholeNumber` (Phải là số nguyên). Chưa chặn gì; số lượng nhập ở đơn hàng sau này theo ô này.
- **Ảnh mặt hàng:** khung chưa có kiểu ô ảnh hay tệp. Thêm kiểu mới phải đụng registry, lưu trữ, kiểm tra loại tệp, Excel
  và quyền; còn khối Tệp đính kèm (`recordAttachments`, đã có upload, quyền, kiểm tra loại tệp) dùng được ngay. Nên
  ảnh là ảnh đầu tiên trong danh sách tệp của mặt hàng, tức ảnh thêm sau cùng, **vẽ ở đầu tab Thông tin** (80px, vuông
  bo góc), kèm dòng nói cách đổi. Chỉ tính png, jpg, gif, webp, bmp (trình duyệt vẽ được); TIFF và HEIC vẫn lưu được
  như tệp. Thêm hay xoá tệp ở khối đính kèm thì ảnh đổi theo (phạm vi `attachments/<loại>/<id>`, không đụng
  `documents/…`). Hộp "Thêm mới" chưa có ảnh vì bản ghi chưa có id; thêm ảnh sau khi lưu. Danh sách chưa hiện ảnh nhỏ
  (sẽ cần trả thêm ảnh đại diện trong danh sách; chưa làm).
- **Thứ tự đăng ký đổi:** `customerGroup` đăng ký sau `priceList` (đích của ô liên kết phải đăng ký trước).
- **Chip trạng thái:** thêm `onHold` vào `STATE_TONES` (tông `warning`, nhãn "Tạm khoá") và nhánh trong `stateOf`; bản ghi
  vừa ngừng dùng vừa tạm khoá hiện "Ngừng dùng". Chip cũng hiện ở thẻ điện thoại và đầu ngăn bản ghi khi không còn "Đang
  dùng".
- **Excel:** xuất nhập theo quy ước chung: ô liên kết bằng mã, ô có/không theo bộ từ của Excel, để trống thì lấy
  mặc định (không tạm khoá).

### Cần kiểm trên trình duyệt (Đợt 2, ô bổ sung)

Khách hàng: ô "Bảng giá mặc định" mở được, "Tạm khoá giao dịch" bật thì hiện "Lý do tạm khoá", tắt thì mất; lưu rồi
danh sách hiện chip "Tạm khoá" màu cảnh báo; ngừng dùng khách đó thì chip là "Ngừng dùng". Mặt hàng: nhập chiết khấu 101
ra lỗi dưới ô, "12,5" được; ảnh hiện sau khi thêm tệp ảnh ở Tệp đính kèm; bảng mặt hàng vừa 1024px sau khi thêm cột Giá bán
chuẩn.

### Cần kiểm trên trình duyệt (chưa làm)

1440, 1024, 768, 390 chạm: bảng khách hàng vừa chiều ngang hay phải cuộn (số bình luận có bị cắt ở cột Mã không); thanh
công cụ xuống dòng gọn; vùng chạm ô lọc nhanh và ô sắp ≥ 44px; hộp "Đổi người phụ trách" trên điện thoại.

## Bổ sung theo ERPNext (add-e4, 2026-11-30)

Kho thành cây (kho cha, "Là nhóm"). Khách hàng và nhà cung cấp thêm Tiền tệ lập hoá đơn, Tài khoản ngân hàng của công ty, Website, Ghi chú; khách thêm Người quản lý tài khoản. Các ô ít dùng nằm trong nhóm gập "Thông tin thêm". Ô bỏ qua có lý do: Bỏ qua kiểm hạn mức (chỉ ở đơn bán). Ngôn ngữ, Phân khúc thị trường, Ngành, Quốc gia đã làm ở danhmuc2 (2026-12-01): danh mục riêng, khách có ngôn ngữ, phân khúc, ngành, nhà cung cấp có quốc gia và ngôn ngữ. Chi tiết hành vi ở `.agents/rules/accounting.md` (add-e4).

## Đặt tên, chặn trùng, cờ Ngừng dùng và cài đặt (danhmuc, 2026-11-30)

Chủ app: "Bám theo erpnext á, chờ tôi chốt làm gì". Kết luận từng dòng ở `/tmp/erp2-audit-erpnext/danhmuc.md`.

**Đặt tên (G18).** Danh mục nào ERPNext đặt tên bằng ô của nó (`autoname: field:…`) thì không còn mã tự đánh số: mã là chính tên (`code = name`), ô mã và cột mã ẩn trên giao diện (`hideCode` trong `client/pages/catalogs/config.ts`). Cột `code` vật lý được GIỮ, vì nó là khoá của Excel, tìm kiếm, ô chọn và ràng buộc duy nhất của khung; bỏ cột sẽ phải viết lại khoảng 50 danh mục. Tài khoản và trung tâm chi phí đặt tên "số - tên" (`get_autoname_with_number`). Khách hàng, nhà cung cấp, mặt hàng lấy mã từ trang Đánh số chứng từ như mọi loại được đánh số (chủ chốt 18/12/2026): "Cho nhập tay" bật thì gõ được, để trống thì cấp theo mẫu; tắt thì form không hỏi mã. Ba lựa chọn đặt tên của ERPNext không còn. Khai báo ở `server/documents/naming.ts`.

**Tên trùng (G45).** So sánh không phân biệt hoa thường và dấu như collation `utf8mb4_unicode_ci` của MariaDB, qua đoạn chuẩn hoá đầu của `searchText`. Danh mục khoá theo tên thì từ chối (`NAME_TAKEN`). Khách hàng đặt theo tên mà trùng thì KHÔNG bị chặn: ERPNext đổi thành "tên - N" (`customer.py:144-160`), erp2 làm đúng vậy. Nhà cung cấp trùng tên bị từ chối (`supplier.py` không có bước đổi tên). Đổi tên một bản ghi cũng đổi mã theo tên mới.

**Cờ Ngừng dùng (G46).** Chỉ danh mục mà doctype ERPNext có ô `disabled`/`enabled` mới có nút Ngừng dùng (`NO_DISABLE_FLAG` ở `server/catalogs/types.ts`, bản sao phía client `canDisableCatalog`). Danh mục không có ô thì server từ chối `setActive(false)`. Luật thuế không có cờ và được so với mọi luật (`tax_rule.py:89-141`).

**Cài đặt chung.** Mục mới "Cài đặt chung" trong Cài đặt hệ thống, bốn tab Hệ thống, Bán hàng, Mua hàng, Kho; quyền dùng chung mục `accounting.settings` của Thiết lập kế toán. Hệ thống: cách làm tròn (chuyển từ Thiết lập kế toán), số chữ số tiền, số chữ số số thường, định dạng số, dùng định dạng số của tiền. Số lẻ của một tiền theo `get_field_precision` (`frappe/model/meta.py:983-1010`): số chữ số tiền nếu đã đặt, nếu không thì định dạng số của tiền (khi bật) hoặc của hệ thống. Bán hàng: cách đặt tên khách, nhóm khách, khu vực, bảng giá bán (dùng khi thêm mặt hàng có giá chuẩn). Mua hàng: cách đặt tên nhà cung cấp, nhóm nhà cung cấp, bảng giá mua. Kho: cách đặt tên mặt hàng, nhóm hàng, đơn vị tính. Không thêm ô cần phân hệ chưa có (đơn hàng, phiếu kho).
