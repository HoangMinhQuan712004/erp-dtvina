# Thiết kế lại bảng danh sách theo kiểu ERPNext

Trạng thái: đã làm (giai đoạn 4, 6f–6i; 2026-11-21): bảng dùng chung, lọc nâng cao, tìm trong danh sách, mọi cột sắp
xếp được, không menu ▾. Quyết định ở `build-decisions.md`. Màu và thành phần nhận diện theo
[visual-language.md](visual-language.md) (chưa áp). Bối cảnh: chủ dự án thích cách ERPNext trình bày trang danh sách và muốn bảng của
app (`client/components/data-table/`, dùng chung cho mọi trang danh sách) theo hướng đó.

## Tham chiếu: list view của desk Frappe ở cổng 8090 (đo ngày 2026-11-20, khung nhìn 1440×900)

Đo trên Đơn hàng bán, Khách hàng và Mặt hàng. Ba trang dùng chung một khuôn.

| Phần              | Số đo                                                                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header trang      | cao 48px: tiêu đề bên trái; bên phải là chọn kiểu xem, nút làm mới 28×28, nút "…", rồi nút chính "+ Thêm Đơn hàng bán" cao 28px                                   |
| Hàng lọc          | các ô lọc chuẩn của doctype bày sẵn: cao 28px, rộng ~140px, nền xám `#f3f3f3`, không viền, bo 8px, placeholder là tên trường. Không đủ chỗ thì xuống hàng thứ hai |
| Lọc nâng cao      | nút "Lọc" (có số đếm và nút × khi đang lọc) mở popup "Ở đâu [trường] [phép so] [giá trị]", chọn trường có ô tìm                                                   |
| Sắp xếp           | nút ghép hai nửa: nửa trái đảo chiều, nửa phải chọn trường ("Được tạo vào ngày")                                                                                  |
| Bảng              | không có khung viền bao ngoài; không có đường kẻ dọc                                                                                                              |
| Hàng tiêu đề      | cao 30px, nền `#f3f3f3` bo 8px như một thanh; chữ 14px đậm thường (400), màu `#525252`. Cột cuối là "20 trong số 30"                                              |
| Dòng dữ liệu      | cao 41px (40 + kẻ ngang 1px `#ededed`); đệm ngang 7px, khe giữa cột 15px; chữ 14px màu `#525252`                                                                  |
| Cột đầu           | ô chọn 14px bo 4px, rồi tên bản ghi đậm 600 màu `#171717`, cắt "…" khi dài                                                                                        |
| Trạng thái        | nhãn nhỏ 12px, nền nhạt cùng tông màu chữ (đỏ: Bản nháp, Quá hạn; vàng: Cần thanh toán; xanh lá: Đã hoàn thành; xanh dương: Đã bật), bo tròn                      |
| Số tiền           | căn phải, kèm đơn vị tiền; cột phần trăm vẽ thanh tiến độ cao 10px, rãnh `#ededed`, phần đầy xanh lá                                                              |
| Cột cuối (dính)   | luôn hiện khi cuộn ngang: thời gian sửa tương đối ("1 giờ"), số bình luận, nút thích                                                                              |
| Rê chuột          | cả dòng nền `#f8f8f8`, bo 8px                                                                                                                                     |
| Đang chọn         | hàng tiêu đề đổi thành "2 mục đã chọn"; nút chính đổi thành menu "Chức năng" cho các mục đã chọn                                                                  |
| Phân trang        | góc trái dưới: nhóm nút cỡ trang 20 / 100 / 500 / 2500 (nút đang chọn nền trắng); góc phải dưới: "Tải thêm". Không có số trang                                    |
| Bấm vào giá trị ô | thêm bộ lọc theo giá trị đó                                                                                                                                       |

Điểm chung: mọi chữ trong bảng cùng cỡ 14px, chỉ tên bản ghi đậm; màu chỉ dành cho trạng thái; không khung, không kẻ
dọc, nên bảng dày mà vẫn nhẹ.

## Tương tác của bảng (kiểm bằng thao tác thật, 2026-11-20)

ERPNext có ba loại bảng, mỗi loại có một phần tương tác:

| Tương tác           | Danh sách (`/sales-order`)                                                                        | Báo cáo (`/sales-order/view/report`)                                                      | Bảng con trong form (Mục của Đơn hàng bán)                      |
| ------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Kéo đổi độ rộng cột | không                                                                                             | có: kéo mép tiêu đề (đã thử: 120px thành 198px)                                           | có: tay kéo ở mép tiêu đề                                       |
| Kéo đổi thứ tự cột  | không                                                                                             | có: kéo tiêu đề (đã thử: đưa "Công ty" lên trước "Mã số")                                 | có: kéo trong hộp "Cấu hình cột"                                |
| Sắp xếp             | bấm tên cột thì sắp theo cột đó (gạch chân), nút sắp xếp đổi theo; cột Trạng thái không sắp được  | menu ▾ của từng cột: Sắp xếp tăng dần, giảm dần, Đặt lại sắp xếp                          | không thấy                                                      |
| Dính                | hàng tiêu đề dính trên khi cuộn dọc; cột cuối (thời gian sửa, bình luận) dính phải khi cuộn ngang | tiêu đề và hai cột đầu (ô chọn, số thứ tự) dính trái khi cuộn ngang; menu cột có "Freeze" | ô "Dính" cho từng cột trong hộp "Cấu hình cột"                  |
| Cấu hình cột        | không                                                                                             | menu ▾ của cột có Thêm cột, Xóa cột; menu "…" có "Chọn cột". Cuối bảng không có nút       | **icon bánh răng ở ô cuối hàng tiêu đề**, mở hộp "Cấu hình cột" |
| Lọc theo cột        | ô lọc chuẩn ở trên bảng                                                                           | thêm một hàng ô lọc ngay dưới tiêu đề, mỗi cột một ô                                      | không                                                           |

Hộp "Cấu hình cột" của bảng con: mỗi dòng là một cột, gồm tay nắm kéo đổi thứ tự, tên trường, ô nhập chiều rộng, ô
chọn "Dính" và nút xoá. Dưới cùng có "+ Thêm / Xóa cột", "Đặt lại về mặc định" và "Cập nhật". Lựa chọn được lưu theo
người dùng.

### Thao tác thử bánh răng của bảng con (Mục trong Đơn hàng bán)

- Trước khi chỉnh, ERPNext đã dính sẵn ô chọn và cột số thứ tự "Không." bên trái, cột bánh răng/bút sửa bên phải.
  Không cột dữ liệu nào dính.
- Mở bánh răng, đặt mọi cột rộng 300px, đánh dấu "Dính" cho cột Số lượng (cột thứ ba), bấm "Cập nhật". Các cột rộng
  đúng 300px. Số lượng **vẫn đứng ở vị trí thứ ba**, không nhảy lên đầu.
- Cuộn bảng sang phải 600px: Mã Mặt hàng và Ngày giao hàng trôi đi, Số lượng dừng ở mép trái ngay sau cột "Không.",
  các cột sau nó trôi qua bên dưới.
- Tải lại trang thì độ rộng và cột dính vẫn còn. Mã nguồn Frappe xác nhận là lưu ở server: `grid.js` gọi
  `frappe.model.user_settings.save(doctype, "GridView", …)`. Hàm này gọi method `frappe.model.utils.user_settings.save`,
  ghi vào Redis (`_user_settings`, khoá `doctype::user`) rồi đồng bộ xuống bảng `__UserSettings` trong database. Cấu
  hình đi theo tài khoản, không nằm trong trình duyệt.
- "Đặt lại về mặc định" trả bảng về như cũ. Đã bấm để trả lại cho tài khoản demo.

### Chọn nhiều dòng (thao tác thử, 2026-11-20)

- **Danh sách:**
  - Tích ô đầu dòng để chọn. Giữ Shift bấm dòng khác thì chọn cả đoạn: đã thử dòng 1 rồi Shift dòng 4, chọn được 1–4.
  - Ô ở hàng tiêu đề chọn hoặc bỏ cả trang. Khi chỉ chọn một phần, ô này hiện dấu "–".
  - Hàng tiêu đề đổi thành "4 mục đã chọn".
  - Nút chính "+ Thêm Đơn hàng bán" đổi thành menu "Chức năng", gồm: Đóng, Mở lại, Phiếu giao hàng (tạo chứng từ
    tiếp theo), Sao chép vào Khay nhớ tạm, Chỉnh sửa (sửa một trường cho mọi dòng đã chọn), Xuất, Giao cho, Xóa nhiệm
    vụ, Áp dụng Quy tắc Chỉ định, Thêm Thẻ, In, Gửi, Hủy. Xóa nằm cuối, chữ đỏ.
- **Báo cáo:** chọn bằng ô đầu dòng. Menu "Chức năng" giống hệt trang Danh sách.
- **Bảng con trong form nháp:** chọn dòng thì dưới bảng hiện "Xóa 2 hàng" (nền đỏ nhạt), "Edit 2 rows" và "Trùng lặp 2
  hàng". "Tải lên" vẫn ở bên phải. Ở chứng từ đã gửi thì ô chọn bị khoá.

## Bảng của app hiện nay

`DataTable` (TanStack Table + primitive `Table` của shadcn) cùng các luật trong `client/styles.css`:

- Bảng nằm trong khung viền `rounded-lg border`.
- Hàng tiêu đề cao 48px, nền `--hover`, chữ đậm 600. Cột đang sắp xếp đổi sang màu xanh.
- Ô đệm ngang 12px. Dòng cao khoảng 37–40px.
- Thanh công cụ có ô tìm kiếm; bộ lọc nằm trên hàng (desktop) hoặc trong ngăn kéo (điện thoại); có menu sắp xếp.
- Phân trang kiểu số trang, có chọn cỡ trang.
- Trên điện thoại, bảng chuyển thành danh sách thẻ.

Lúc viết tài liệu này, app chưa bật trang nào dùng bảng: trang Người dùng chưa đăng ký. Thay đổi sẽ áp cho mọi trang
dùng `DataTable`, kể cả trang quy trình và phân quyền sau này.

## Đề xuất

Lấy giao diện và mật độ của ERPNext, giữ màu và nút theo `DESIGN.md`:

1. **Bỏ khung bao.** Hàng tiêu đề thành thanh nền `--hover` bo 8px, cao 30px, chữ 14px đậm thường, màu
   `--muted-foreground`. Bỏ màu xanh ở cột đang sắp xếp; chỉ còn mũi tên nhỏ.
2. **Dòng 40px kẻ ngang mảnh `--border`.** Đệm ngang 8px. Rê chuột thì nền `--hover` bo 8px. Dòng đang chọn nền
   `--hover` đậm hơn một bậc.
3. **Cột đầu là tên bản ghi đậm 600 màu `--foreground`**, các cột khác chữ thường màu `--secondary-foreground`. Số căn
   phải.
4. **Trạng thái** dùng `Badge` 12px, bo tròn, nền là màu của trạng thái pha 18% (giao diện tối 24%), chữ cùng tông đậm.
   **Mỗi trạng thái một màu riêng, màu tươi** (chủ dự án, 2026-11-21):

   | Trạng thái     | Màu       | Màu gốc   | Chữ (sáng) | Chữ (tối) |
   | -------------- | --------- | --------- | ---------- | --------- |
   | Nháp           | xanh trời | `#0ea5e9` | `#075985`  | `#7dd3fc` |
   | Đang duyệt     | vàng      | `#eab308` | `#854d0e`  | `#fde047` |
   | Bị trả lại     | cam       | `#f97316` | `#9a3412`  | `#fdba74` |
   | Đã duyệt       | chàm      | `#6366f1` | `#3730a3`  | `#a5b4fc` |
   | Đang thực hiện | tím       | `#a855f7` | `#6b21a8`  | `#d8b4fe` |
   | Tạm dừng       | hồng      | `#ec4899` | `#9d174d`  | `#f9a8d4` |
   | Hoàn tất       | xanh lá   | `#22c55e` | `#166534`  | `#86efac` |
   | Đã đóng        | xanh ngọc | `#14b8a6` | `#115e59`  | `#5eead4` |
   | Đã huỷ         | đỏ        | `#ef4444` | `#991b1b`  | `#fca5a5` |
   - Độ tương phản chữ trên nền đều từ 6:1 trở lên ở cả hai giao diện (đã tính), đạt mức 4,5:1 cho chữ nhỏ.
   - Quá hạn không phải trạng thái: hiện thêm chữ "Quá hạn" màu đỏ cạnh nhãn trạng thái.
   - Màu chỉ để nhận nhanh; nhãn luôn có chữ, nên người khó phân biệt màu vẫn đọc được.
   - Đây là màu trạng thái, không phải màu nhấn: nút và liên kết vẫn chỉ dùng `--primary`. Không màu nào trùng
     `--primary`.
   - Làm bằng các token `--status-<tên>` (gốc, nền, chữ) trong `client/theme/themes/*.css`, và mỗi trạng thái một kiểu
     trong `StatusBadge`. Mọi bảng, trang chứng từ, sơ đồ quy trình dùng chung bộ màu này cho trạng thái của chứng từ.
     Trạng thái của việc duyệt ([approval.md](approval.md)) và của việc được giao ([assignment.md](assignment.md)) dùng
     nhãn xám, vì đó là phần việc của người làm chứ không phải trạng thái chứng từ.
   - Thêm trạng thái mới: chủ dự án chọn một màu tươi chưa có trong bảng, thêm token `--status-<tên>`, cập nhật bảng này
     và `DESIGN.md`. Không dùng lại màu của trạng thái khác.

5. **Hàng lọc** gồm ô tìm và các bộ lọc hay dùng, mỗi ô cao 28–32px, nền xám không viền, bo 8px. Nút "Lọc" có số đếm.
   Sắp xếp là nút ghép đảo chiều + chọn trường.
6. **Chọn nhiều:** hàng tiêu đề hiện "N mục đã chọn"; thao tác hàng loạt nằm trong một menu.
7. **Phân trang giữ như cũ:** số trang và chọn cỡ trang của `DataTable`, không đổi sang "Tải thêm" của ERPNext.
8. **Điện thoại** vẫn dùng danh sách thẻ như hiện nay.

Giữ nguyên: nút chính màu xanh `--primary` dạng viên thuốc (ERPNext dùng nút đen); viền focus xanh 2px; hai preset
Compact/Spacious chỉ khác chữ và khoảng cách như các phần khác.

## Tương tác cột: có ở mọi bảng

Đã chốt: mọi bảng của app đều có đủ bốn tương tác dưới đây. Làm một lần trong `DataTable`
(`client/components/data-table/`), nên mọi bảng dùng nó (Người dùng, Vai trò, Quy trình, Lịch sử
chạy… khi các trang đó được bật) và mọi bảng sau này tự có. Trên điện thoại, bảng vẫn là danh sách thẻ nên không có các tương tác này.

1. **Sắp xếp bằng tiêu đề.** Bấm tên cột lần lượt chuyển tăng dần, giảm dần, bỏ sắp xếp. Cột đang sắp có mũi tên nhỏ
   cạnh tên; cột sắp được mà chưa sắp thì hiện mũi tên hai chiều mờ khi rê chuột. Không có nút ▾ cạnh tên cột: chủ dự án
   cho đưa lại rồi bỏ hẳn trong cùng ngày 2026-11-21, chỉ bấm tên cột.
   Cột mà nguồn dữ liệu không sắp được (`sortable` của `DataTable`) thì bấm không có tác dụng gì và tooltip ghi "Cột
   này không sắp xếp được".
   Cột nào chứa dữ liệu cũng phải sắp được (chủ dự án chốt, 2026-11-21); khi API có sẵn không sắp được cột đó thì
   ứng dụng tự làm đường sắp phía server, không tắt cột. Chỉ cột thao tác và cột mà tiêu đề là nút điều khiển (như cột
   bật cả cột trong ma trận quyền) mới không sắp.
2. **Kéo cột.** Kéo mép phải tiêu đề để đổi độ rộng: con trỏ thành mũi tên ngang, mép hiện vạch 1px `--border`, rộng
   tối thiểu 64px. Chỉ cột được kéo đổi; các cột khác giữ nguyên độ rộng, bảng rộng bằng tổng các cột, phần thừa bên
   phải để trống, bảng rộng quá thì cuộn ngang (chủ dự án yêu cầu, 2026-11-21). Kéo cả ô tiêu đề sang trái hoặc phải
   để đổi thứ tự. Bàn phím đổi thứ tự trong hộp cấu hình.
3. **Dính cột chỉ bật trong hộp "Cấu hình cột"** (bánh răng, mục 4). Mặc định không cột dữ liệu nào dính. Cách dính
   theo đúng ERPNext (đã thao tác thử, xem bên dưới): cột được đánh dấu **giữ nguyên vị trí** trong bảng; khi cuộn
   ngang tới, nó dừng lại ở mép trái, ngay sau các cột đã dính, còn các cột đứng trước nó trôi đi. Cột đang dính có nền
   như dòng của nó và một vạch mảnh ở mép giáp vùng cuộn. Không phải cột dữ liệu nên dính sẵn, như ERPNext:
   - hàng tiêu đề dính trên cùng khi cuộn dọc;
   - cột ô chọn (nếu bảng có) dính trái;
   - ô bánh răng ở cuối hàng tiêu đề, cùng cột thao tác bên dưới nó, dính phải để lúc nào cũng bấm được.
4. **Bánh răng "Cấu hình cột"** nằm ở ô cuối cùng của hàng tiêu đề. Bấm vào mở hộp "Cấu hình cột":
   - mỗi dòng là một cột: tay nắm kéo đổi thứ tự (bàn phím cũng đổi được), ô chọn hiện/ẩn, tên cột, ô nhập chiều rộng
     (luôn có số: độ rộng đã lưu, hoặc độ rộng đang thấy trên màn hình), ô "Dính";
   - dưới cùng là "Đặt lại về mặc định" và "Cập nhật".

   Hộp này thay cho nút "Hiển thị" (chọn cột) đang nằm trên thanh công cụ. ERPNext có nút xoá cột và "Thêm cột"; ở đây
   dùng ô hiện/ẩn, vì cột của app do code khai báo nên ẩn và xoá là một.

**Lưu theo người dùng:** cấu hình của mỗi bảng (thứ tự, độ rộng, cột ẩn, cột dính) được lưu theo từng người và từng
bảng, giống ERPNext. Đổi máy hay đổi trình duyệt vẫn giữ nguyên. Muốn vậy thì:

- mỗi bảng cần một mã cố định, ví dụ `settings.users`. Đó là một prop mới, bắt buộc cho `DataTable`;
- cần một bảng dữ liệu lưu cấu hình (người dùng, mã bảng, cấu hình dạng JSON) qua một migration mới;
- cần một API đọc/ghi chỉ cho chính người đang đăng nhập.

Chưa có cấu hình đã lưu thì dùng mặc định do code của cột quy định. "Đặt lại về mặc định" xoá bản đã lưu. Sắp xếp
không nằm trong phần lưu; nó vẫn theo URL như hiện nay.

**Phụ thuộc:** TanStack Table có sẵn đổi độ rộng, đổi thứ tự và ghim cột. Kéo thả dùng `@dnd-kit/core`, `sortable`,
`utilities` và `modifiers` (đã thêm vào devDependencies ngày 2026-11-20), vì các thư viện này hỗ trợ cả bàn phím.

## Chọn nhiều dòng

Theo ERPNext, áp cho mọi bảng có thao tác hàng loạt:

- Ô chọn ở đầu dòng; Shift + bấm chọn cả đoạn.
- Ô ở hàng tiêu đề chọn hoặc bỏ cả trang, và hiện dấu "–" khi chỉ chọn một phần.
- Khi có dòng được chọn, hàng tiêu đề đổi thành "N mục đã chọn". Nút chính của trang đổi thành menu "Thao tác" chứa
  các thao tác hàng loạt mà người xem có quyền làm. Xoá nằm cuối, sau đường kẻ, chữ đỏ, có hỏi lại trước khi xoá.
- Bảng con trong form hiện các nút Xoá / Sửa / Nhân bản N dòng ngay dưới bảng.
- Bảng nào không có thao tác hàng loạt thì không có ô chọn.

## Bề mặt của bảng

Trạng thái: đã chốt và đã làm (2026-11-21, lần làm lại UI/UX các trang đã build; chi tiết ở
[build-decisions.md](build-decisions.md), mục "Làm lại UI/UX các trang đã build").

Chủ dự án nhận xét bảng, thanh phía trên bảng và phần phân trang "chìm vào nền". Nguyên nhân đã đo:

- Nền trang của app là `#f5f5f7` (màu parchment của `DESIGN.md`), có thêm vệt xanh nhạt ở góc trên.
- Bảng đặt thẳng trên nền đó, không có khung (mục 1 ở trên). Cách này lấy từ ERPNext, nhưng nền trang của ERPNext là
  trắng và hàng tiêu đề của nó là `#f3f3f3` bo 8px, nên ở đó hàng tiêu đề đậm hơn nền.
- Ở app, hàng tiêu đề dùng `--hover` (khoảng `#f8f8fa`): **nhạt hơn** nền trang. Dòng dữ liệu trong suốt, đường kẻ
  đen 8%. Thanh lọc và phân trang cũng nằm thẳng trên nền xám.

Hai phương án đã cân: gom thanh công cụ, bảng và phân trang vào một thẻ trắng viền mảnh; hoặc đổi nền vùng làm việc
sang trắng. **Chọn đổi nền vùng làm việc sang trắng**, vì:

- `DESIGN.md` gọi trắng là "the dominant canvas", parchment là màu của vùng xen kẽ. Bản ánh xạ cũ đặt parchment vào
  `--background` là ngược với ý đó.
- Kiểu bảng không khung (mục 1) chỉ đứng được trên nền trắng, như ERPNext và các mẫu tham khảo.
- Một token đổi được mọi trang, kể cả trang không có bảng (Phân quyền, Tổ chức) và trang của plugin; gom vào thẻ phải
  bọc từng trang và sinh khung lồng khung ở trang đã có khung con.

Đã làm:

- `--background` trắng; parchment chuyển sang `--sidebar` (thanh icon và tầng 2), vẫn là `--muted`, `--secondary`.
  Giao diện tối: nền giữ `#161617`, sidebar `#1d1d1f`, mục đang chọn `#2a2a2c`.
- Hàng tiêu đề bảng nền `--muted`, đậm hơn dòng trắng; rê chuột vẫn `--hover`.
- Bảng khép bằng một đường kẻ dưới dòng cuối; chân bảng: trái là tổng số dòng (khi có dòng được chọn thì "Đã chọn
  N/M"), phải là số dòng mỗi trang, "Trang N/M" và bốn nút. Bảng có `summary` thì không lặp số dòng ở chân.
- Vệt gradient góc trên giữ nguyên, vì chủ dự án đã quyết giữ.

## Lọc nâng cao

Trạng thái: đã chốt (chủ dự án, 2026-11-21); đã làm (server 6g, giao diện 6i: `DocumentListPage`, nút Lọc); chưa bấm thử trên trình duyệt vì chưa có loại chứng từ thật.

Hiện có: API danh sách chứng từ (`GET /api/documents/:type/records`, tham số `filter`) đã nhận một mảng điều kiện
`{ field, op, value }`, nối với nhau bằng VÀ. Server có các phép so sánh `eq`, `ne`, `contains`, `gt`, `gte`, `lt`,
`lte`, `empty`, `notEmpty`, và kiểm từng phép theo kiểu của trường. Trường thuộc nhóm thông tin bị ẩn thì bị từ chối
(`FIELD_NOT_ALLOWED`). `DataTable` mới có hàng lọc nhanh và ngăn lọc trên điện thoại, người dùng chưa tự đặt được
điều kiện.

1. **Phạm vi.** Áp cho danh sách chứng từ và danh mục. Hai loại này dùng chung một API, nên loại chứng từ nào cũng có
   lọc nâng cao, dựng từ khai báo trường của nó, không phải viết thêm. Các bảng cài đặt (Người dùng, Nhật ký kiểm toán,
   Phân quyền) mỗi bảng một API riêng, nên giữ bộ lọc cố định như hiện nay.
2. **Giao diện.**
   - Nút "Lọc" trên thanh công cụ của bảng hiện số điều kiện đang áp. Khi đang lọc, cạnh nút có nút × để xoá hết.
   - Bấm "Lọc" mở popover. Mỗi dòng gồm [trường] [phép so sánh] [giá trị] và nút xoá dòng; cuối danh sách có nút
     "Thêm điều kiện".
   - Ô chọn trường tìm được theo tên và chia hai nhóm: trường của chứng từ, trường của dòng hàng (điểm 7).
   - Bộ lọc nhanh cũng là điều kiện, nên chúng hiện thành dòng trong popover và hai bên luôn khớp nhau: sửa ở popover
     thì ô lọc nhanh đổi theo, và ngược lại. Số trên nút "Lọc" đếm cả hai.
   - Ô lọc nhanh kiểu chữ có nút chuyển giữa "chứa" và "bằng đúng".
   - Trên máy tính, một dòng được áp ngay khi điền đủ. Dòng còn thiếu giá trị thì chưa gửi đi và được đánh dấu là
     chưa xong.
   - Trên điện thoại, các dòng điều kiện nằm trong ngăn lọc hiện có (mobile.md M4.2), có nút "Áp dụng". Lý do: mỗi lần
     áp là một lần tải lại danh sách sau ngăn lọc, mà người dùng thường sửa vài điều kiện liền nhau. Điểm này đổi cách
     ngăn lọc hiện nay đang làm (ghi URL ngay khi đổi).
3. **Chỉ nối bằng VÀ.** Mọi điều kiện cùng phải đúng. Cách này khớp với server và với cách lọc thường gặp trong nghiệp
   vụ là thu hẹp dần. HOẶC và nhóm điều kiện để sau.
4. **Phép so sánh theo kiểu trường.**
   - Chữ: chứa, bằng, khác, trống, không trống.
   - Số: bằng, khác, lớn hơn, từ, nhỏ hơn, đến, trong khoảng, trống, không trống. "Trong khoảng" gửi đi thành hai điều
     kiện.
   - Ngày: như số, cộng thêm các khoảng thời gian có sẵn:
     - đã qua: hôm qua, 7 ngày qua, 30 ngày qua, 90 ngày qua, tuần trước, tháng trước, quý trước;
     - hiện tại: hôm nay, tuần này, tháng này, quý này, năm nay;
     - sắp tới: ngày mai, 7 ngày tới, 30 ngày tới, tuần sau, tháng sau, dùng cho hạn giao, hạn thanh toán.

     Khoảng thời gian tính theo múi giờ của người xem, gửi đi thành hai điều kiện từ ngày, đến ngày. Trên URL nó được
     lưu bằng tên khoảng (ví dụ `last30days`), không phải ngày cụ thể, nên mở lại link hôm sau vẫn là 30 ngày gần nhất.

   - Trạng thái, người, đơn vị: thuộc, không thuộc, đều chọn được nhiều giá trị. Server phải thêm hai phép `in` và
     `notIn`, hiện chưa có.
   - Đơn vị: thêm lựa chọn "gồm cả đơn vị cấp dưới", mặc định bật, cho khớp với phạm vi dữ liệu "Cùng đơn vị" vốn cũng
     tính cả cấp dưới.
   - Người: ngoài người cụ thể, chọn được "Tôi". Trên URL, "Tôi" được lưu thành một ký hiệu, không phải mã người, nên
     ai mở link hay dùng cách xem đã lưu cũng thấy phần của chính mình.
   - Đúng/sai: có, không.
5. **Chỉ lọc trên trường được khai báo là lọc được.** Mặc định gồm các cột hiện ở danh sách, cùng trạng thái, ngày,
   người phụ trách và đơn vị. Những cột này đều có index theo quy tắc migration của loại chứng từ
   ([.agents/rules/documents.md](../../.agents/rules/documents.md)), trong đó "chứa" dùng index GIN trigram trên
   Postgres. Trường khác chỉ vào danh sách lọc khi loại chứng từ khai báo thêm và có index tương ứng. Lý do: "chứa" trên
   một cột không có index sẽ quét cả bảng. Server cũng phải từ chối trường không được khai báo, không chỉ ẩn nó trên
   giao diện.
6. **Điều kiện nằm trên URL.** Tải lại trang hay gửi link vẫn giữ nguyên bộ lọc; nút Back của trình duyệt quay về bộ lọc
   trước đó. Tổng số dòng (đếm tối đa đến 1.000) và Xuất Excel lấy đúng phần đang lọc.
7. **Lọc theo trường của dòng hàng.** Với chứng từ có nhiều dòng, lọc được theo trường của dòng, ví dụ "đơn hàng có
   mặt hàng X". Một chứng từ khớp khi có ít nhất một dòng khớp. Server dùng truy vấn `EXISTS` sang bảng dòng. Chỉ trường
   dòng nào loại chứng từ khai báo là lọc được mới dùng được, và trường đó phải có index trên bảng dòng, theo cùng lý
   do ở điểm 5.

Để sau:

- HOẶC và nhóm điều kiện.
- Cách xem đã lưu: lưu cùng lúc điều kiện lọc, sắp xếp và cột. Mỗi cách xem là của riêng một người, hoặc dùng chung
  cho mọi người nếu người tạo có quyền. Phần lưu cấu hình bảng theo người (mục "Lưu theo người dùng" ở trên) đã có sẵn,
  nên lúc đó thêm vào không tốn nhiều.

## Tìm trong danh sách

Trạng thái: đã chốt (chủ dự án, 2026-11-21); đã làm (server 6h, giao diện 6i). Đây là tầng một của tìm kiếm; tầng hai (tìm kiếm chung bằng
Ctrl+K và trang kết quả) ở [sidebar.md](sidebar.md#tìm-kiếm-chung).

Hiện có: `DataTable` có sẵn ô tìm, nhưng API danh sách chứng từ chưa nhận tham số tìm kiếm.

1. **Tìm trên trường được khai báo là tìm được.** Mỗi loại chứng từ khai báo các trường này, thường là số chứng từ,
   tên hoặc tiêu đề, tên đối tác. Trường thuộc một nhóm thông tin thì không được khai báo tìm được: người không xem được
   nhóm đó có thể dò ra giá trị ẩn qua việc kết quả có hay không.
2. **Tìm không dấu, không phân biệt hoa thường.** Gõ "cong ty" ra "Công ty"; "đ" được coi như "d". Server giữ một cột
   `searchText` cho mỗi bản ghi: các trường tìm được, bỏ dấu, viết thường, nối lại. Cột này được ghi lại mỗi khi bản ghi
   đổi, trong cùng transaction. Cách này chạy giống nhau trên SQLite và Postgres, và trên Postgres chỉ cần một index
   GIN trigram cho cột đó.
3. **Nhiều từ thì mỗi từ đều phải có.** "cong ty an phat" khớp bản ghi có đủ bốn từ, ở bất kỳ trường tìm được nào,
   theo bất kỳ thứ tự nào. Chữ người dùng gõ cũng được bỏ dấu trước khi so.
4. **Thứ tự kết quả.** Khi đang tìm và người dùng chưa chọn sắp xếp: khớp đúng số chứng từ đứng đầu, rồi bản ghi có số
   hoặc tên bắt đầu bằng chữ đã gõ, rồi đến phần còn lại theo sắp xếp mặc định của danh sách. Người dùng chọn sắp xếp
   theo cột thì sắp xếp đó được dùng.
5. **Đi cùng lọc nâng cao.** Tìm kiếm và các điều kiện lọc nối với nhau bằng VÀ. Chữ tìm nằm trên URL (`q`), nên tải lại,
   gửi link, Xuất Excel và đếm tổng đều theo đúng phần đang tìm.
6. **Thao tác.** Danh sách tìm sau khi người dùng ngừng gõ 300ms. Ô tìm có nút × để xoá. Phím `/` đưa con trỏ vào ô tìm
   khi người dùng không đang gõ trong một ô khác.
7. **Không có kết quả.** Bảng nói rõ không có bản ghi khớp với chữ đang tìm và các bộ lọc đang áp, kèm nút "Xoá tìm
   kiếm và bộ lọc".

## Số liệu trên trang danh sách

Trạng thái: đã chốt cách làm (chủ dự án, 2026-11-22); chưa áp cho module nào, chưa rà các module đang có hàng thẻ số.
Bản xem thử áp lên trang Thông báo › Loại thông báo: `docs/design/mockups/thong-bao-bo-the-so.html`.

Bối cảnh: module nào cũng có một hàng thẻ số liệu trên bảng, chủ dự án không thích. Thay bằng một cách quyết định chứ
không phải một kiểu bày số khác: mỗi con số phải giúp một việc người dùng đến trang để làm, và nằm đúng chỗ việc đó diễn
ra. Phần lớn trang quản trị vì vậy không còn khối số liệu nào.

1. **Xác định loại trang.** Trang để thao tác (cài đặt, danh sách cần xử lý) không có khối chỉ số. Chỉ trang để phân
   tích hay tổng hợp mới có, và giữ ít chỉ số nhất có thể.
2. **Viết ra 2–3 việc người dùng đến trang để làm.** Ví dụ trang Loại thông báo: bật hoặc tắt một loại cho một kênh, sửa
   câu chữ, tìm vì sao một người không nhận được.
3. **Với từng con số, hỏi ai xem và xem xong làm gì**, rồi xếp vào đúng một trong ba chỗ:
   - Không dẫn tới việc gì: bỏ. Tổng số bản ghi cũng bỏ, không ghi "N mục" cạnh thanh công cụ (chủ dự án, 2026-11-22).
   - Là trạng thái của một thứ cụ thể: ghi trên chính thứ đó, ở trang quản lý thứ đó (nhãn trên dòng, công tắc trên
     dòng).
   - Là kiểu người ta hay lọc: một mục "lọc sẵn" trong Bộ lọc (mục "Lọc sẵn" bên dưới), không kèm số đếm.
4. **Thử che hết số đi.** Người dùng vẫn làm được các việc ở bước 2 thì những con số đó không cần.

Áp thử lên Loại thông báo: "Loại thông báo 22" bỏ hẳn; "Có kênh đang tắt" bỏ, công tắc tắt đã hiện trên
dòng và có mục lọc; "Đã sửa câu chữ" thành nhãn trên dòng và mục lọc; "Kênh đang chạy 3/3" bỏ, trạng thái từng kênh đã
nằm trên dòng của kênh đó ở tab Kênh gửi.

Không có cảnh báo hay dải thông báo nào được thêm để thay hàng thẻ (chủ dự án, 2026-11-22: không làm phần "chuyện bất
thường" cho khỏi phức tạp). Trang chỉ còn tìm, lọc và bảng.

### Lọc sẵn

Trạng thái: đã chốt (chủ dự án, 2026-11-22); chưa làm. Phần dùng chung của `DataTable`, cho mọi bảng.

Tên là "lọc sẵn" vì "lọc nhanh" đã là tên của các ô lọc theo trường trên thanh công cụ (`quick-filters.tsx`).

1. **Mỗi trang khai báo trong code vài mục lọc sẵn** cho các kiểu lọc người dùng hay cần. Mỗi mục có một khoá, một tên
   (qua locale) và điều kiện của nó: với danh sách chứng từ và danh mục là các điều kiện `{ field, op, value }` của lọc
   nâng cao; với bảng cài đặt có API riêng là tham số của API đó. Ví dụ trang Loại thông báo: "Có kênh đang tắt", "Đã
   sửa câu chữ", và một mục cho mỗi nhóm.
2. **Chỗ đặt.** Đầu popover "Lọc" trên máy tính, đầu ngăn lọc trên điện thoại; lọc nâng cao vẫn ở dưới. Mỗi mục là một
   ô đánh dấu. Các mục cùng một nhóm (ví dụ các nhóm thông báo) loại trừ nhau; các mục khác nhóm nối bằng VÀ, và nối
   bằng VÀ với tìm kiếm, lọc nhanh, lọc nâng cao.
3. **Đang áp thì thấy được.** Mục đang chọn hiện thành nhãn dưới thanh công cụ, có nút × để bỏ. Số trên nút "Lọc" đếm
   cả mục lọc sẵn.
4. **Không bung thành điều kiện.** Mục lọc sẵn đứng nguyên là một mục có tên, không hiện thành các dòng điều kiện trong
   popover. Trên URL nó được lưu bằng khoá (ví dụ `preset=channelOff`), nên khi code đổi điều kiện của mục, link cũ vẫn
   ra đúng nghĩa mới.
5. **Khác "Cách xem đã lưu"** (để sau, mục "Lọc nâng cao"): lọc sẵn do code khai báo, ai có quyền xem trang đều thấy,
   không thêm hay sửa được trên giao diện.

Tham khảo đã mở và xem ảnh (2026-11-22, ảnh ở `storage/ui-workflow/table-method-refs/`): GOV.UK Complete multiple tasks và
Check answers (trạng thái ghi trên từng dòng, không có ô tổng); tài liệu Notifications của Linear (trạng thái kênh là một
câu trên dòng kênh); Primer Notification messaging, Progressive disclosure, Degraded experiences (bộ đếm là phần phụ của
trang); Carbon Dashboards (tách bảng điều khiển trình bày với khám phá, giới hạn số chỉ số) và Status indicators; NN/g
về dashboard (tách loại vận hành và phân tích). Không xem được: ba trang Polaris và Primer Saved queries, Filtering (bị chuyển về mục lục), Stripe (404).

## Ngoài phạm vi lần này

- Chọn kiểu xem (Báo cáo, Kanban, Lịch…).
- Cột bình luận và nút thích.
- Bấm vào giá trị ô để lọc nhanh. Có thể thêm sau, khi đã có bộ lọc theo cột.
- Cách xem đã lưu, HOẶC và nhóm điều kiện của lọc nâng cao (mục "Lọc nâng cao").

## Đã chốt

- Đã làm (2026-11-21): toàn bộ phần trên đã có trong `DataTable`, kèm lưu cấu hình theo người và chín màu trạng thái.
  Những chỗ lệch và phần để sau ghi ở [build-decisions.md](build-decisions.md), giai đoạn 4.
- Bảng nào cũng có bốn tương tác cột: sắp xếp bằng tiêu đề, kéo độ rộng và thứ tự, dính, bánh răng "Cấu hình cột" ở
  cuối hàng tiêu đề.
- Dính cột chỉ cấu hình qua bánh răng; mặc định không cột nào dính.
- Phân trang giữ như cũ (số trang và chọn cỡ trang), không theo "Tải thêm" của ERPNext.
- Cột thao tác ("⋮") và ô bánh răng trên đầu nó luôn dính bên phải như ERPNext. Khi làm, sửa quy tắc "không dính phải"
  của `RowActions` trong `.agents/rules/components.md`.
- Chọn nhiều dòng theo ERPNext (mục "Chọn nhiều dòng"): ô chọn ở đầu dòng, Shift để chọn cả đoạn, "N mục đã chọn" thay
  hàng tiêu đề, nút chính thành menu thao tác hàng loạt theo quyền; bảng không có thao tác hàng loạt thì không có ô chọn.
- Lọc nâng cao (2026-11-21): bảy điểm của mục "Lọc nâng cao", chưa làm.
- Tìm trong danh sách (2026-11-21): bảy điểm của mục "Tìm trong danh sách", chưa làm. Chủ dự án chốt luôn các điểm
  agent đề xuất thêm khi viết: cột `searchText` bỏ dấu ghi lại trong cùng transaction, trường thuộc nhóm thông tin không
  được tìm, thời gian chờ ngừng gõ 300ms.
- Số liệu trên trang danh sách (2026-11-22): bỏ hàng thẻ số; mỗi con số đi qua bốn bước của mục "Số liệu trên trang
  danh sách". Chưa áp, chưa rà module nào.
- Lọc sẵn (2026-11-22): năm điểm của mục "Lọc sẵn", phần dùng chung của `DataTable`. Chưa làm. Không có số đếm cạnh
  mục, cũng không thêm thống kê theo bộ lọc (chủ dự án bỏ ý này, 2026-11-22).
