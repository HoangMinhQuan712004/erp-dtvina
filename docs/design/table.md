# Thiết kế lại bảng danh sách theo kiểu ERPNext

Trạng thái: đã làm (giai đoạn 4, 6f–6i; 2026-11-21): bảng dùng chung, lọc nâng cao, tìm trong danh sách, mọi cột sắp
xếp được, không menu ▾. Quyết định ở `build-decisions.md`. Màu và thành phần nhận diện theo
[visual-language.md](visual-language.md) (đã áp đủ năm bước). Bối cảnh: chủ dự án thích cách ERPNext trình bày trang danh sách và muốn bảng của
app (`client/components/data-table/`, dùng chung cho mọi trang danh sách) theo hướng đó.

## Tham chiếu: list view của desk Frappe ở cổng 8090 (đo ngày 2026-11-20, khung nhìn 1440×900)

Đo trên Đơn hàng bán, Khách hàng và Mặt hàng. Ba trang dùng chung một khuôn.

| Phần              | Số đo                                                                                                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header trang      | cao 48px: tiêu đề bên trái; bên phải là chọn kiểu xem, nút làm mới 28×28, nút "…", rồi nút chính "+ Thêm Đơn hàng bán" cao 28px                                                  |
| Hàng lọc          | các ô lọc chuẩn của doctype bày sẵn: cao 28px, rộng ~140px, nền xám `#f3f3f3`, không viền, bo 8px, placeholder là tên trường. Không đủ chỗ thì xuống hàng thứ hai                |
| Lọc nâng cao      | nút "Lọc" (có số đếm và nút × khi đang lọc) mở popup "Ở đâu [trường] [phép so] [giá trị]", chọn trường có ô tìm                                                                  |
| Sắp xếp           | nút ghép hai nửa: nửa trái đảo chiều, nửa phải chọn trường ("Được tạo vào ngày")                                                                                                 |
| Bảng              | không có khung viền bao ngoài; có đường kẻ dọc mảnh 1px `--border` giữa mọi cột (chủ app yêu cầu 2026-11-28, đảo luật cũ "không kẻ dọc"); không kẻ ở mép trái và phải ngoài cùng |
| Hàng tiêu đề      | cao 30px, nền `#f3f3f3` bo 8px như một thanh; chữ 14px đậm thường (400), màu `#525252`. Cột cuối là "20 trong số 30"                                                             |
| Dòng dữ liệu      | cao 41px (40 + kẻ ngang 1px `#ededed`); đệm ngang 7px, khe giữa cột 15px; chữ 14px màu `#525252`                                                                                 |
| Cột đầu           | ô chọn 14px bo 4px, rồi tên bản ghi đậm 600 màu `#171717`, cắt "…" khi dài                                                                                                       |
| Trạng thái        | nhãn nhỏ 12px, nền nhạt cùng tông màu chữ (đỏ: Bản nháp, Quá hạn; vàng: Cần thanh toán; xanh lá: Đã hoàn thành; xanh dương: Đã bật), bo tròn                                     |
| Số tiền           | căn phải, kèm đơn vị tiền; cột phần trăm vẽ thanh tiến độ cao 10px, rãnh `#ededed`, phần đầy xanh lá                                                                             |
| Cột cuối (dính)   | luôn hiện khi cuộn ngang: thời gian sửa tương đối ("1 giờ"), số bình luận, nút thích                                                                                             |
| Rê chuột          | cả dòng nền `#f8f8f8`, bo 8px                                                                                                                                                    |
| Đang chọn         | hàng tiêu đề đổi thành "2 mục đã chọn"; nút chính đổi thành menu "Chức năng" cho các mục đã chọn                                                                                 |
| Phân trang        | góc trái dưới: nhóm nút cỡ trang 20 / 100 / 500 / 2500 (nút đang chọn nền trắng); góc phải dưới: "Tải thêm". Không có số trang                                                   |
| Bấm vào giá trị ô | thêm bộ lọc theo giá trị đó                                                                                                                                                      |

Điểm chung: mọi chữ trong bảng cùng cỡ 14px, chỉ tên bản ghi đậm; màu chỉ dành cho trạng thái; không khung bao ngoài, nên bảng dày mà vẫn nhẹ.

**Kẻ cột (2026-11-28, chủ app yêu cầu: "tất cả table phải có đường kẻ cột").** Luật cũ "không kẻ dọc" ở trên bị đảo. Mọi bảng có
một đường mảnh 1px màu `--border` giữa hai cột liền nhau, chạy suốt từ hàng tiêu đề qua các dòng tới dòng tổng; không kẻ ở mép
ngoài cùng trái và phải. Vẽ ở một chỗ duy nhất, `client/styles.css` ("Column lines"), bằng `::after` ở mép cuối của ô, nên nằm
trên nền ô ghim, dính theo ô khi cuộn ngang và thẳng hàng với đường của tiêu đề dính. Bảng nào cũng nhận, bảng mới không tự tắt.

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
   - Trạng thái của thẻ tài sản (U-B20-1, `assetStatus`): nháp, đã duyệt, đã huỷ dùng màu chứng từ; ba trạng thái riêng có token
     `--status-asset-<tên>`: khấu hao một phần tím (`#8b5cf6`), hết khấu hao xanh ngọc (`#10b981`), thanh lý đỏ hồng (`#f43f5e`). Đang hỏng cam (`#ea580c`) và đã vốn hoá tím hồng (`#d946ef`), tạm chọn chờ chủ duyệt.
     Đã bán, đang sửa, đã vốn hoá, đang xây dựng dở dang tạm là nhãn xám, chờ chủ dự án chọn màu khi các phần tạo ra chúng
     (bán, sửa chữa, xây dựng cơ bản dở dang) được làm; ba màu trên cũng là chọn tạm, chờ chủ duyệt.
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
   tối thiểu 64px. Chỉ cột được kéo đổi; các cột khác giữ nguyên độ rộng đã đặt, bảng rộng quá thì cuộn ngang (chủ dự án yêu cầu, 2026-11-21).
   **Bề rộng dư (sửa 2026-11-28):** quy tắc cũ "phần thừa bên phải để trống" bị chủ dự án bác (màn 1850px: một dải trống rất
   rộng giữa cột cuối và nút cấu hình cột, tiêu đề vẫn cắt). Nay chỗ dư chia cho các cột trước, ô đệm cuối hàng (filler) chỉ
   nhận phần không cột nào nhận nổi: cột Tên (cột chữ đầu tiên, hoặc cột cây) lớn dần tới 480px (cây: 640px, chừa chỗ cho
   các cấp sâu), rồi các cột chữ khác tới 320px, rồi các cột còn lại tới 1,5 lần độ rộng đo được; cột canh phải và cột
   người đặt độ rộng thì không đổi. Hàm `growColumns` (`column-settings.ts`), test `tests/client/data-table-grow.test.ts`.
   Bảng chỉ hai hoặc ba cột (cây Tài khoản, Đơn vị tính) chạm trần hết mà màn 1850px vẫn dư cả nghìn px: phần dư còn lại
   chia tiếp cho các cột chữ theo tỉ lệ độ rộng, vượt trần (tham số `overflow` của `growColumns`), để filler chỉ còn phần
   lẻ (sửa 2026-12-02; trước đó test được nới cho các bảng dưới bốn cột, nay đã trả lại). Bảng từ bốn cột giữ nguyên.
   Mọi cột chưa chạm trần thì không có filler. Tiêu đề cột không bao giờ bị cắt khi bảng còn chỗ (cả cột không sắp xếp được:
   chúng cũng được đo). Kéo cả ô tiêu đề sang trái hoặc phải
   để đổi thứ tự. Bàn phím đổi thứ tự trong hộp cấu hình.
   **Dạng Cây (chủ dự án chê, 2026-11-28):** cột đầu là cột cây (mũi tên, thụt lề, rồi số hiệu chữ phụ và tên); không có cột
   Số hiệu riêng, vì cột đó trống và rộng trong khi thụt lề nằm ở cột sau. "Mở hết" và "Gập hết" là hai nút biểu tượng
   (viền, cao bằng nút bên cạnh) trên thanh công cụ ngay sau công tắc Cây|Bảng, không đặt trong tiêu đề cột vì ở đó chúng bị
   đọc thành nút sắp xếp và dấu ✕. Ô đệm (filler) của hàng tiêu đề cũng nền `--muted`, nếu không thanh tiêu đề đứt
   đoạn cạnh bánh răng, rõ nhất ở nền tối. Ô dính bên phải theo mọi màu nền của dòng (hover, chọn, tô nổi, con trỏ bàn phím).
3. **Dính cột chỉ bật trong hộp "Cấu hình cột"** (bánh răng, mục 4). Mặc định không cột dữ liệu nào dính (bảng dòng hàng của bản ngắn thì #, Mặt hàng và cột cuối đứng yên sẵn, không bóng: [short-form.md](../../.agents/rules/short-form.md#tables)). Cách dính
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

**Cột ưu tiên (2026-11-25).** Cột khai báo `meta.autoHide` (số nhỏ giữ lâu hơn; không khai báo là không bao giờ bị
ẩn theo độ rộng), `meta.fitWidth` (chỗ cột cần, mặc định 140px) và `meta.minWidth` (sàn khi bảng phải co). Khi khung
của bảng không đủ chỗ cho mọi cột, các cột có `autoHide` lớn nhất bị ẩn trước; cột không vừa thì mọi cột sau nó cũng
ẩn, nên cột quan trọng không bao giờ vắng mà cột kém quan trọng vẫn hiện. Quy tắc chỉ chạy khi người dùng chưa tự chọn
cột trong "Cấu hình cột"; hộp đó liệt kê cột đã ẩn theo độ rộng ở trạng thái bỏ chọn, chọn lại thì quy tắc tắt cho
bảng đó. Danh mục dùng `CatalogColumn.keep` cho cột riêng quan trọng nhất của loại.

**Độ rộng cột phải đo (2026-11-25, vòng ba).** `fitWidth` chỉ còn là giá trị thay thế khi không đo được (môi trường
không có layout). Bảng tự đo: vẽ đủ cột một lần, đặt bảng `max-content`, đọc độ rộng tự nhiên của từng cột và của
tiêu đề (gồm nút sắp xếp), rồi mới quyết định cột nào rớt. Cột không co được không bao giờ hẹp hơn độ rộng tự nhiên,
nên tiêu đề không bị "…" và bảng không tràn khi người dùng chưa tự chọn cột. Cột khai báo `meta.compact` vẽ dạng
ngắn khi khung dưới 720px (người phụ trách chỉ còn avatar, tiêu đề "Phụ trách").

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
- Khi có dòng được chọn, hàng tiêu đề đổi thành thanh hàng loạt: "Đã chọn N mục", rồi tối đa ba thao tác hay dùng
  hiện thẳng thành nút có biểu tượng, các thao tác ít dùng nằm trong ⋯ ("Thao tác khác"), cuối thanh là "Bỏ chọn".
  Thanh hẹp thì nút chỉ còn biểu tượng, nhãn thành tên và tooltip. Thao tác nguy hiểm hỏi lại trước khi chạy; trong ⋯
  nó nằm cuối, sau đường kẻ, chữ đỏ. Chỉ thanh này đếm số đã chọn, chân bảng không nhắc lại. Các dòng đã chọn liền
  nhau thành một khối nền (chủ dự án duyệt lại 2026-11-24, thay cho menu "Thao tác" lấy theo ERPNext).
- Trên điện thoại mỗi thẻ có ô chọn riêng, và thanh hàng loạt dính ở đáy màn hình: dòng trên là số đã chọn và "Bỏ
  chọn", dòng dưới là các thao tác chia đều, biểu tượng trên nhãn.
- Bảng con trong form hiện các nút Xoá / Sửa / Nhân bản N dòng ngay dưới bảng.
- Bảng nào không có thao tác hàng loạt thì không có ô chọn.

## Bề mặt của bảng

> **Thay bằng (2026-12-06, đợt 1a của record layout):** hàng 40 px, thanh tiêu đề `--muted` và bảng không khung ở mục này được thay bằng khung 1 px `--border` bo 8, tiêu đề 30 px nền `--table-head` chữ 12, ô chữ 13 đệm 10, hàng 32 px (44 px khi chạm), đường dọc `--table-column-line`. Xem `.agents/rules/components.md`, "DataTable look, record layout wave 1a". Phần giải thích dưới đây là lịch sử.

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
- Bảng khép bằng một đường kẻ dưới dòng cuối; chân bảng: trái để trống, chỉ hiện "Đã chọn N/M" khi có dòng được
  chọn; phải là số dòng mỗi trang, "Trang N/M" và bốn nút. Chân bảng không ghi tổng số dòng (2026-11-22, mục "Số liệu
  trên trang danh sách").
- Vệt gradient góc trên giữ nguyên, vì chủ dự án đã quyết giữ.

## Lọc nâng cao

Trạng thái: đã chốt (chủ dự án, 2026-11-21); đã làm (server 6g, giao diện 6i: `DocumentListPage`, nút Lọc); chưa bấm thử trên trình duyệt vì chưa có loại chứng từ thật.

Hiện có: API danh sách chứng từ (`GET /api/documents/:type/records`, tham số `filter`) đã nhận một mảng điều kiện
`{ field, op, value }`, nối với nhau bằng VÀ. Server có các phép so sánh `eq`, `ne`, `contains`, `gt`, `gte`, `lt`,
`lte`, `empty`, `notEmpty`, và kiểm từng phép theo kiểu của trường. Trường thuộc nhóm thông tin bị ẩn thì bị từ chối
(`FIELD_NOT_ALLOWED`).

1. **Phạm vi.** Áp cho danh sách chứng từ và danh mục. Hai loại này dùng chung một API, nên loại chứng từ nào cũng có
   lọc nâng cao, dựng từ khai báo trường của nó, không phải viết thêm. Các bảng cài đặt (Người dùng, Nhật ký kiểm toán,
   Lịch sử gửi…) mỗi bảng một API riêng: trang khai báo trường lọc của mình rồi tự đổi điều kiện thành tham số của API
   đó; trường nào API chỉ nhận một giá trị thì khai báo `maxChoices: 1` (2026-11-22, bỏ các ô lọc cố định trên thanh
   công cụ).
2. **Giao diện.** Nút "Lọc" trên thanh công cụ thêm điều kiện; mỗi điều kiện đang áp là một chip dưới thanh công cụ,
   bấm để sửa, × để bỏ; áp ngay trên mọi cỡ màn hình. Không có hàng lọc nhanh, ô lọc cố định hay lọc sẵn trên thanh công
   cụ (chủ dự án, 2026-11-22: "bỏ cái lọc nhanh đi nhìn xấu lắm", rồi bỏ cả lọc sẵn): thanh công cụ chỉ còn ô tìm, nút
   "Lọc", sắp xếp, tuỳ chọn hiển thị và ‹ ›. Chi tiết ở mục "Làm lại toàn bộ giao diện Lọc" dưới đây.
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

   - Trạng thái, người, đơn vị: là, không là (`in`, `notIn`), đều chọn được nhiều giá trị.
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
   trước đó. Số trang (server đếm tối đa đến 1.000 dòng) và Xuất Excel lấy đúng phần đang lọc.
7. **Lọc theo trường của dòng hàng.** Với chứng từ có nhiều dòng, lọc được theo trường của dòng, ví dụ "đơn hàng có
   mặt hàng X". Một chứng từ khớp khi có ít nhất một dòng khớp. Server dùng truy vấn `EXISTS` sang bảng dòng. Chỉ trường
   dòng nào loại chứng từ khai báo là lọc được mới dùng được, và trường đó phải có index trên bảng dòng, theo cùng lý
   do ở điểm 5.

### Làm lại toàn bộ giao diện Lọc: điều kiện thành chip (2026-11-22, lần hai)

Trạng thái: đã làm (2026-11-22), hướng A của bản xem thử `docs/design/mockups/loc-nang-cao.html`. Thay hẳn phần "Làm
lại giao diện popover Lọc" viết sáng cùng ngày (popover nhiều dòng điều kiện, ngăn lọc có "Áp dụng" trên điện thoại).

Chủ dự án: "bỏ cái lọc sẵn đi ấy, với lại làm lại ui/ux của cái lọc nâng cao … khi tôi chọn lọc theo khoảng thời gian
thì thông tin nó cứ bị ẩn ẩn ấy … cái hiển thị lịch lên hơi xấu", rồi "cái về thời gian nó chỉ là 1 trong, … cái tôi
muốn là ui/ux lại", và ảnh `screenshot_1795324897.png` (Nhật ký, hai điều kiện, không có kết quả): ba nút xoá cùng một
việc, điều kiện đang áp không đọc được, hàng ‹ › riêng, bảng rỗng vẫn cuộn ngang và tiêu đề cột bị cắt ("gười thực
hiện"), thanh công cụ xa bảng.

#### Chỗ "ẩn ẩn" là gì

Đi lại trên site thật ở 1440 (ảnh `storage/ui-workflow/date-range-refs/shots/before-1440-*.png`), đo chữ bị cắt:

- Ô phép so sánh rộng 134px mà chữ "trong khoảng thời gian" cần 148px, nên hiện "trong khoảng thời gi…".
- Chọn "giữa" thì hai nút ngày rộng 107px, chữ gợi ý "Khoảng thời gian" cần 128 và 139px, nên cũng bị cắt.
- Chữ gợi ý màu nhạt cộng khung nét đứt "Chưa xong" làm cả dòng trông mờ, như bị vô hiệu.
- Lịch mở trong một popover thứ hai đè lên chính dòng đang sửa và lên bảng.
- Khoảng đã chọn nằm trong một ô chọn nhỏ, tên dài cũng bị cắt.

Đã sửa bằng cách bỏ hẳn kiểu dòng ba ô: điều kiện là chip đọc đủ chữ (xuống dòng chứ không cắt), lịch nằm ngay trong
popover của điều kiện, không có trạng thái "chưa xong".

#### Mẫu đã mở và thao tác thật

Ngoài năm mẫu của lần trước (MUI X Data Grid, GitHub Projects, React Query Builder, AG Grid Advanced Filter, Baserow),
mở thêm (ảnh ở `storage/ui-workflow/advanced-filter-refs/v2/`):

| Mẫu                        | Đã thao tác                                    | Thấy gì                                                                                                            |
| -------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| bazza/ui data-table-filter | bấm Filter, chọn trường, tick giá trị, mở phép | Filter mở danh sách trường, chọn trường là sang danh sách giá trị ngay; điều kiện thành chip "Status is Backlog ×" |
| tablecn                    | bấm nút Status, tick; mở bản "advanced"        | Mỗi trường một nút chip có số đã chọn; bản advanced là panel nhiều dòng kiểu Notion "Where Title contains"         |
| openstatus data-table      | mở cột lọc bên trái, mở ô lệnh, gõ `method:`   | Cột lọc theo từng trường chiếm hẳn một dải bên trái; ô lệnh gợi ý `trường:giá trị` khi gõ                          |
| Kibana (demo)              | bấm "Add filter"                               | Một form ba ô Field, Operator, Value với Cancel và "Add filter"; điều kiện thành chip trên thanh tìm               |

Lịch khoảng ngày, mở thêm năm mẫu (ảnh ở `storage/ui-workflow/date-range-refs/`): shadcn Range Picker (hai tháng,
ngày giữa tô nhạt), Ant Design RangePicker (hai tháng, khoảng có sẵn bên trái, rê chuột là thấy trước khoảng), Mantine
DatePicker range (một tháng, khoảng có sẵn), React Spectrum DateRangePicker (gõ từng phần ngày, lịch theo), Carbon date
picker range (hai ô Từ, Đến có nhãn, lịch dưới). MUI chỉ hiện ô gõ, không mở được lịch khoảng.

#### Ba hướng đã cân nhắc

Bản xem thử có nút chuyển hướng, khung 1440 và 390, dữ liệu Nhật ký: `docs/design/mockups/loc-nang-cao.html` (ảnh
`storage/ui-workflow/advanced-filter-v2/mockup-*.png`).

- **A. Chip trên thanh công cụ.** Nút "Lọc" thêm điều kiện; mỗi điều kiện đang áp là một chip dưới thanh công cụ, bấm
  để sửa trong popover của riêng nó, × để bỏ.
- **B. Panel điều kiện.** Giữ popover nhiều dòng nhưng làm lại cho dễ đọc. Sửa một giá trị vẫn phải mở cả panel.
- **C. Cột lọc bên trái.** Mỗi trường một khối luôn mở. Ăn mất bề ngang của bảng; trên điện thoại phải thành ngăn kéo.

Chọn A (chủ dự án duyệt 2026-11-22), vì:

1. Điều kiện nào cũng đọc được, sửa và bỏ được ngay trên thanh công cụ.
2. Việc "tìm việc lỗi hôm qua của anh A" là ba lượt ngắn (Lọc › Thời gian › Hôm qua; Lọc › Kết quả › Lỗi; Lọc ›
   Người thực hiện › A), không có nửa chừng.
3. Một kiểu dùng cho cả 1440 lẫn 390, không lấy bề ngang của bảng như C, không phải mở cả panel để sửa một giá trị như B.

#### Thiết kế đã làm

1. **Nút "Lọc".** Viền ngoài, icon và chữ, không có số: chip đã nói đang lọc gì. Kiểu của nút không đổi khi có điều
   kiện (viền và chữ màu chính là kiểu nút viền nhỏ của theme cho mọi trang, không phải dấu "đang lọc"). Bấm mở danh
   sách trường có ô tìm (gõ không dấu vẫn khớp), trường của chứng từ trước, trường của dòng hàng dưới tên bảng dòng.
   Chọn trường thì danh sách đóng, chip của điều kiện mới hiện ngay sau chip cuối (chỉ có tên trường) và phần sửa mở
   từ chính chip đó, nên không che hàng chip; nút ‹ trong phần sửa quay lại danh sách trường (bỏ điều kiện đang
   thêm). Đóng phần sửa khi chưa có giá trị thì chip đó mất.
2. **Phần sửa một điều kiện.** Đầu: tên trường và ô phép so sánh (chỉ khi trường có hơn một phép). Giữa: giá trị, cuộn
   bên trong. Chân luôn thấy: "Bỏ điều kiện" bên trái, "Xong" bên phải. Mỗi thay đổi áp ngay (ô gõ áp khi ngừng gõ,
   Enter hoặc rời ô). Đóng popover mà điều kiện chưa có giá trị thì điều kiện đó bị bỏ: không có trạng thái "chưa xong".
3. **Giá trị theo kiểu trường**, nằm ngay trong popover, không mở popover thứ hai:
   - lựa chọn (trạng thái, người, đơn vị): danh sách tick có ô tìm khi dài, giá trị đã chọn lên đầu, "Tôi" đứng đầu với
     trường người, "Gồm cả đơn vị cấp dưới" ở chân với trường đơn vị; trường chỉ nhận một giá trị thì chọn là thay;
   - đúng/sai: hai nút Có, Không;
   - chữ, số: một ô gõ, con trỏ vào sẵn; số "trong khoảng" là hai ô Từ, Đến;
   - ngày, khoảng ngày: lịch (mục "Lịch chọn ngày và khoảng ngày" dưới đây);
   - "trống", "không trống": một câu nói không cần giá trị.
4. **Phép so sánh bằng chữ thường dùng.** Chọn nhiều giá trị là "là" và "không là" (thay "thuộc", "không thuộc"); chữ là
   "chứa", "bằng"; khoảng ngày là "trong khoảng". Trên ngày, "khoảng có sẵn" và "chọn ngày trên lịch" là một phép
   "trong khoảng", không tách hai.
5. **Chip** (làm lại thành chip nhẹ, mục "Chip nhẹ" dưới đây). Thẻ nền `accent`, không viền, không vạch ngăn, không
   mũi tên; cao 28px, bo `rounded-md` (không phải viên thuốc), chữ 13px. Đọc như một câu ngắn: tên trường màu nhạt,
   giá trị `font-medium`, ví dụ "Kết quả Lỗi"; phép so sánh chỉ hiện khi không phải phép thường dùng ("Kết quả không
   là Lỗi"), với số thì luôn hiện trừ "bằng" ("Hỏng lớn hơn 0"). Nhiều giá trị: hai tên rồi "+N". Bấm chip mở phần sửa
   của nó; chip có vòng màu `ring` khi đang mở hoặc có con trỏ bàn phím. × nhỏ (icon 14px) ở cuối chip bỏ điều kiện
   đó. Rê chuột lên chip thì nền đậm một bậc, lên × thì nền của × đậm hơn. Chip dài thì xuống dòng trong chip chứ không
   cắt chữ.
6. **Chỗ của chip.** Chip nằm cùng hàng với ô tìm và nút "Lọc" (sau nút sắp xếp của điện thoại và các nút riêng của
   trang nếu có), cách nhau 6px; hết chỗ thì xuống dòng, dòng sau thẳng mép trái với ô tìm. Không còn hàng chip riêng,
   không có đường kẻ dưới chip. Ô tìm trên máy tính rộng cố định 240px khi trang có Lọc, để chip không làm nó co giãn.
   ‹ › đứng yên ở góc phải dòng đầu. Chip khoảng ngày (dài nhất) đứng cuối để các chip ngắn chung được một dòng. Từ hai
   điều kiện, "Xoá lọc" (chữ nhỏ màu nhạt, rê chuột thì đậm) đi liền sau chip cuối, không bao giờ rơi một mình xuống
   dòng; một điều kiện thì × là đủ. Khi danh sách rỗng vì lọc, khối trống không có khung viền hay đường kẻ, giữ nút
   "Xoá bộ lọc" của nó; nút xoá trên thanh công cụ (cạnh "Thử lại") không hiện khi đã có chip.
7. **Bàn phím.** Tab đi qua từng chip rồi × của nó; Enter hoặc Space mở; Esc đóng và trả con trỏ về chip; mũi tên đi
   trong danh sách và trong lịch. Bỏ một chip bằng × thì con trỏ sang chip kế tiếp, hết chip thì về nút "Lọc".
8. **Điện thoại và cảm ứng.** Cùng một cách như máy tính, áp ngay, không còn ngăn lọc có "Áp dụng". Danh sách trường
   là popover dưới nút "Lọc"; phần sửa của một chip (dưới 768px) là ngăn trượt lên từ đáy màn hình, cao tối đa 85%,
   vì chip xuống dòng đẩy popover xuống quá thấp, lịch không còn chỗ. Đầu và chân luôn thấy, giữa cuộn. Chip vẫn cao
   28px nhìn thấy nhưng vùng chạm 44px (chữ nới 8px trên dưới, × rộng 32px nới 6px hai bên và 12px trên dưới); các
   dòng chip cách nhau 16px để vùng chạm của hai dòng không chồng nhau. Mọi nút, dòng danh sách, nút ‹ cao ít nhất
   44px.
9. **Trang không có `DataTable`** (ma trận Loại thông báo, danh sách vai trò, cây và sơ đồ Tổ chức) dùng
   `DataTableConditionFilter`: cùng nút và hàng chip, đặt trong hàng tìm kiếm của trang (hàng đó phải `flex-wrap`). Ở cây
   và sơ đồ Tổ chức, thêm điều kiện là chuyển sang dạng bảng đã lọc.

#### Chip nhẹ và các sửa sau lượt thao tác thật (2026-11-22, lần ba)

Chủ dự án: "khi lọc xong vẫn hơi xấu, chọn lọc nhiều cái xong nó hiển thị xấu" (ảnh `op-desktop-16`: mỗi điều kiện là
một hộp viền như ô nhập có vạch ngăn, ⌄ và ô × riêng, ba hộp thành một hàng ô form nặng nề dưới thanh công cụ, thêm
một đường kẻ). Bản xem thử sửa lại ở `docs/design/mockups/loc-nang-cao.html` (hướng A, khối đầu; ảnh
`storage/ui-workflow/advanced-filter-v2/mockup-light-a-{1,3,6,phone-3}.png`), điều phối duyệt rồi mới dựng. Ở 1440 ba
điều kiện nằm gọn trên một hàng với ô tìm và nút Lọc; ở 390 ba chip chiếm khoảng 116px thay vì 160px. Thiết kế ghi ở
các mục 1, 5, 6, 8 phía trên. Ảnh sau khi dựng trên site thật, bốn cỡ: `shots/light-<trang>-{hit,none,chip-editor}-<cỡ>.png`
(Nhật ký, Người dùng, Lịch sử gửi, Loại thông báo) và `shots/op-{desktop,phone}-*.png`.

Đánh đổi còn mở: ô tìm 240px vừa chữ gợi ý của Nhật ký nhưng cắt chữ gợi ý dài của Người dùng ("Tìm tên, tên đăng
nhập hoặc e…"). Ô tìm của Loại thông báo (không phải `DataTable`, chip ngắn) để 320px cho đủ chữ.

Cùng đợt, sửa những gì lượt thao tác thật trên Nhật ký (`storage/ui-workflow/advanced-filter-v2/operate.mjs`, ảnh
`shots/op-*`) tìm ra:

- Gõ "Đến ngày" trước "Từ ngày" rồi Tab: xem mục "Lịch", điểm 2.
- Điện thoại: khoảng có sẵn thành một dòng cuộn ngang; phần sửa thành ngăn từ đáy (mục 8).
- Danh sách giá trị không đổi thứ tự khi tick: giá trị đã chọn chỉ lên đầu lúc mở phần sửa, trong lúc đang mở thứ tự
  đứng yên (trước đây tick "Lỗi" là "Lỗi" nhảy lên đầu, dòng dưới con trỏ đổi chỗ).
- Thêm điều kiện mở phần sửa từ chip mới (mục 1), không còn che hàng chip. Phần sửa rộng (khoảng ngày) mở về phía
  có chỗ trong vùng nội dung: từ mép trái chip nếu vừa, không thì kết thúc ở mép phải chip, nên không tràn sang thanh
  bên.
- "Không là" cho Kết quả và các trường chọn nhiều của Nhật ký, Người dùng, Lời mời, Lịch sử gửi: không thêm, vì API của
  các trang đó chỉ nhận danh sách giá trị để gồm vào (`results`, `actions`, `roleScope`/`role`...), không có tham số
  loại trừ. Trang nào API nhận `notIn` (chứng từ) hoặc lọc ngay trên trình duyệt (Loại thông báo) thì đã có ô phép so
  sánh "là"/"không là".

#### Lịch chọn ngày và khoảng ngày

Một thành phần dùng chung (`client/components/date-range-panel.tsx`) cho lọc nâng cao và mọi trang có lịch:
`DateRangePanel` (khoảng), `DayPanel` (một ngày), `DateRangeField` (ô khoảng ngày đứng riêng, như Nhật ký đổi quyền);
`DatePicker` cũ (Đánh số chứng từ) mở `DayPanel`.

1. **Khoảng có sẵn bên trái**, chia "Đã qua", "Hiện tại" (và "Sắp tới" với trường hạn). Dưới 640px là một dòng nút
   cuộn ngang, không có tiêu đề nhóm, để ô ngày và lưới lịch thấy ngay khi mở (trước là lưới ba cột năm dòng chiếm hết
   chỗ, ảnh `op-phone-09`). Bấm là áp ngay và giữ tên khoảng trên URL (`last30days`); mục đang chọn tô nền nhạt màu
   chính.
2. **Hai ô gõ "Từ ngày", "Đến ngày"** có nhãn, gõ theo thứ tự ngày của ngôn ngữ (dd/mm/yyyy với tiếng Việt), áp khi
   Enter hoặc rời ô. Gõ ngày hợp lệ và được nhận thì lịch nhảy tới tháng đó. Gõ sai dạng thì dưới ô ghi "Gõ ngày theo
   dạng dd/mm/yyyy". Ngày làm khoảng chạy ngược (cuối trước đầu) thì ô giữ nguyên chữ vừa gõ, dưới chính ô đó ghi
   "Ngày cuối đang trước ngày đầu", không áp (chip giữ giá trị cũ) và lịch đứng yên; gõ lại đúng thì hết lỗi và áp.
   Trước đây ô quay về ngày cũ mà vẫn viền đỏ, còn lịch nhảy tới tháng của ngày sai (ảnh `op-desktop-11`).
3. **Lịch hai tháng** khi đủ chỗ (chuột từ 1024px, ngón tay từ 1280px), một tháng khi không đủ (1024 cảm ứng, 768, 390).
   Tháng bên phải là tháng hiện tại (hoặc tháng của ngày cuối khoảng). Tuần bắt đầu thứ Hai, tên thứ dạng ngắn.
4. **Chọn trên lịch:** lần bấm đầu là ngày đầu, lần hai là ngày cuối (bấm ngược thứ tự cũng được). Giữa hai lần, rê
   chuột thấy trước khoảng; dòng trạng thái dưới lịch nói "Giờ chọn ngày cuối".
5. **Hiển thị:** ngày đầu và cuối tô đặc màu chính; các ngày giữa là một dải nhạt cùng màu nối liền; hôm nay có vòng
   viền riêng, khác hẳn ngày được chọn. Ô ngày 36px với chuột, 44px dưới ngón tay.
6. **Bàn phím:** mũi tên đi giữa các ngày (thứ Hai đến Chủ nhật, tuần trước, tuần sau), Enter chọn. Các phần của lịch
   được khai báo một lần (`CALENDAR_COMPONENTS`) để lịch không dựng lại khi rê chuột: dựng lại làm mất con trỏ của mũi
   tên và có thể nuốt lượt bấm.

#### Khoảng cách thanh công cụ và bảng

Đo trước khi sửa: `DataTable` để `gap-4` (16px) giữa thanh công cụ và bảng; bảng rộng hơn chỗ của nó thì có thêm một
hàng ‹ › riêng (cao 32px, cách bảng 4px) chen giữa, nên tìm kiếm cách bảng 16 + 32 + 4 = 52px; trang không có
`DataTable` thì mỗi trang một khoảng.

Quy tắc (2026-11-22):

1. Thanh công cụ (cùng các chip trong đó) và bảng cách nhau đúng 12px (`gap-3`) ở mọi cỡ màn hình. Trong thanh công
   cụ các nút và chip cách nhau 6px, ‹ › cách phần còn lại 8px.
2. Nút ‹ › cuộn cột nằm cuối hàng tìm kiếm, bên phải; không có hàng riêng. Trang không có thanh công cụ mới để chúng
   trên bảng.
3. Chip nằm trong hàng tìm kiếm, nên thêm chip đầu tiên không đẩy bảng xuống khi hàng còn chỗ; hàng đầy thì xuống
   dòng, bảng vẫn cách 12px.

Đo sau khi sửa trên site thật (1440, 1024, 768, 390): thanh công cụ cách bảng 12px trên Nhật ký, Người dùng, Lời mời,
Tổ chức, Việc nền, Lịch sử gửi; ‹ › nằm trong hàng tìm kiếm (Nhật ký 1440, Việc nền 768); không trang nào cuộn ngang.
Loại thông báo (hàng tìm đến ma trận, trước 16px) và danh sách vai trò của Phân quyền (trước 8px) đổi sang 12px theo
cùng quy tắc. Trang Excel không có thanh công cụ.

#### Bảng không có dòng

Danh sách rỗng (chưa có gì, hay không khớp lọc, hay lỗi tải) chỉ hiện khối thông báo, không kèm hàng tiêu đề cột. Lý do:
bảng rộng hơn chỗ của nó vẫn cuộn ngang dù không có dòng, và tiêu đề bị cắt ở mép ("gười thực hiện"). Có dòng trở lại
thì bảng dựng mới, cuộn về cột đầu. Lúc đang tải vẫn giữ hàng tiêu đề.

#### Ảnh trước và sau

- Trước (popover nhiều dòng và lọc sẵn): `storage/ui-workflow/advanced-filter-refs/shots/after-{audit,users,history}-{1440,390}*.png`,
  `storage/ui-workflow/stat-strip-removal/types-{1440,390}*.png`, ảnh của chủ dự án `screenshot_1795324897.png`.
- Sau (2–4 điều kiện, có và không có kết quả, bốn cỡ): `storage/ui-workflow/advanced-filter-v2/shots/after-<trang>-{hit,none,chip-editor}-<cỡ>.png`
  cho Nhật ký, Người dùng, Lịch sử gửi, Loại thông báo; thêm điều kiện thời gian ở `after-audit-add-*`; khoảng cách
  ở `spacing-<trang>-<cỡ>.png`.

Để sau:

- HOẶC và nhóm điều kiện.
- Cách xem đã lưu: lưu cùng lúc điều kiện lọc, sắp xếp và cột. Mỗi cách xem là của riêng một người, hoặc dùng chung
  cho mọi người nếu người tạo có quyền. Phần lưu cấu hình bảng theo người (mục "Lưu theo người dùng" ở trên) đã có sẵn,
  nên lúc đó thêm vào không tốn nhiều.

#### Bộ lọc cũ trên thanh công cụ

Những bộ lọc từng nằm thẳng trên thanh công cụ (trước 2026-11-22) nay ở đâu:

| Trang              | Trước, trên thanh công cụ                                         | Nay, là trường của Lọc                                                                                                     |
| ------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Nhật ký thao tác   | "Phân hệ / module" đứng trước ô tìm; Thời gian, Người làm         | Trường "Phân hệ / module" đứng đầu danh sách trường (vẫn ghi `subsystem`/`module` trên URL); hai trường kia như mọi trường |
| Người dùng         | Ô chọn vai trò                                                    | Trường "Vai trò", một vai trò mỗi lần (vẫn ghi `roleScope`/`role` trên URL)                                                |
| Lịch sử gửi        | Kênh, Trạng thái, Nhóm, Từ ngày, Đến ngày, công tắc "Chỉ tin thử" | Trường "Loại gửi" (giá trị "Gửi thử"), Kênh, Trạng thái, Nhóm (khi có quyền xem loại thông báo), Lúc gửi; ghi trên URL     |
| Danh sách chứng từ | Trạng thái (hoặc Đang dùng), Người phụ trách, Ngày tạo            | Các trường cùng tên                                                                                                        |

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

Trạng thái: đã chốt cách làm (chủ dự án, 2026-11-22); đã áp cho mọi trang thao tác (2026-11-22, bảng "Đã áp" bên
dưới). Hàng thẻ số chỉ còn ở Trang chủ (`home/dashboard.tsx`); trang đầu Cài đặt hệ thống bỏ từ 2026-12-11. Bản xem thử áp lên trang Thông báo › Loại thông báo: `docs/design/mockups/thong-bao-bo-the-so.html`.

Bối cảnh: module nào cũng có một hàng thẻ số liệu trên bảng, chủ dự án không thích. Thay bằng một cách quyết định chứ
không phải một kiểu bày số khác: mỗi con số phải giúp một việc người dùng đến trang để làm, và nằm đúng chỗ việc đó diễn
ra. Phần lớn trang quản trị vì vậy không còn khối số liệu nào.

1. **Xác định loại trang.** Trang để thao tác (cài đặt, danh sách cần xử lý) không có khối chỉ số. Chỉ trang để phân
   tích hay tổng hợp mới có, và giữ ít chỉ số nhất có thể.
2. **Viết ra 2–3 việc người dùng đến trang để làm.** Ví dụ trang Loại thông báo: bật hoặc tắt một loại cho một kênh, sửa
   câu chữ, tìm vì sao một người không nhận được.
3. **Với từng con số, hỏi ai xem và xem xong làm gì**, rồi xếp vào đúng một trong ba chỗ:
   - Không dẫn tới việc gì: bỏ. Tổng số bản ghi cũng bỏ, không ghi "N mục" cạnh thanh công cụ (chủ dự án, 2026-11-22),
     và chân bảng không ghi số dòng: không "N dòng", không "Hơn 1.000 dòng", không câu "Chọn khoảng thời gian ngắn hơn
     để đi tới trang cuối" (chủ dự án, 2026-11-22). Chân bảng còn "đã chọn x / y" khi đang chọn dòng, số dòng mỗi
     trang, "Trang N" hoặc "Trang N / M" và các nút chuyển trang.
   - Là trạng thái của một thứ cụ thể: ghi trên chính thứ đó, ở trang quản lý thứ đó (nhãn trên dòng, công tắc trên
     dòng).
   - Là kiểu người ta hay lọc: một trường (hoặc một giá trị của trường) của Lọc nâng cao, không kèm số đếm. Trước đây là
     một mục "lọc sẵn"; chủ dự án bỏ lọc sẵn ngày 2026-11-22.
4. **Thử che hết số đi.** Người dùng vẫn làm được các việc ở bước 2 thì những con số đó không cần.

Áp thử lên Loại thông báo: "Loại thông báo 22" bỏ hẳn; "Có kênh đang tắt" bỏ, công tắc tắt đã hiện trên
dòng và có trường lọc; "Đã sửa câu chữ" thành nhãn trên dòng và trường lọc; "Kênh đang chạy 3/3" bỏ, trạng thái từng kênh đã
nằm trên dòng của kênh đó ở tab Kênh gửi.

Không có cảnh báo hay dải thông báo nào được thêm để thay hàng thẻ (chủ dự án, 2026-11-22: không làm phần "chuyện bất
thường" cho khỏi phức tạp). Trang chỉ còn tìm, lọc và bảng.

#### Đã áp (2026-11-22)

Cả tám trang đều là trang thao tác (bước 1), nên không trang nào còn khối số. Bước 4 (che số đi) đã thử trên từng trang:
việc ở bước 2 vẫn làm được nhờ trạng thái trên dòng và điều kiện của Lọc nâng cao. Cột "Đi đâu" ghi điều kiện đã
thay mục lọc sẵn (link cũ `preset=` được đổi thành các điều kiện này ngay khi mở, rồi bỏ `preset=` khỏi URL).

| Trang (việc người dùng đến làm)                                                    | Thẻ cũ                                              | Đi đâu                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thông báo › Loại thông báo (bật tắt theo kênh, sửa câu chữ, tìm vì sao không nhận) | Loại thông báo (tổng)                               | Bỏ, cùng dòng "N loại" và số "x/y đang bật" ở đầu mỗi nhóm                                                                                                                                              |
|                                                                                    | Có kênh đang tắt                                    | Trường "Có kênh đang tắt" là Có (`channelOff eq true`); công tắc tắt đã trên dòng                                                                                                                       |
|                                                                                    | Đã sửa câu chữ                                      | Trường "Đã sửa câu chữ" là Có (`edited eq true`); nhãn trên dòng                                                                                                                                        |
|                                                                                    | Kênh đang chạy x/3                                  | Bỏ; trạng thái từng kênh ở tab Kênh gửi                                                                                                                                                                 |
|                                                                                    | (ô chọn nhóm, ngăn lọc có công tắc trên điện thoại) | Trường "Nhóm" là một hay nhiều nhóm (`group in [...]`)                                                                                                                                                  |
| Người dùng (tìm người, sửa, khoá, gán vai trò)                                     | Đang hoạt động (tổng)                               | Bỏ; không có điều kiện "Trạng thái" thì danh sách vẫn chỉ hiện tài khoản đang bật                                                                                                                       |
|                                                                                    | Chưa có đơn vị                                      | Trường "Đơn vị" là "Chưa có đơn vị" (`unit in [none]`); đơn vị ghi trên dòng                                                                                                                            |
|                                                                                    | Chưa đăng nhập lần nào                              | Trường "Đăng nhập" là "Chưa đăng nhập lần nào" (`signIn in [never]`)                                                                                                                                    |
|                                                                                    | Đã tắt                                              | Trường "Trạng thái": "Đã tắt", hoặc cả hai giá trị thay cho "Gồm cả tài khoản đã tắt"; nhãn trên dòng                                                                                                   |
| Người dùng › Lời mời (mời, gửi lại, thu hồi)                                       | Đang chờ, Hết hạn, Đã nhận, Đã đóng                 | Trường "Trạng thái" (`invitationFilter=`; link cũ `invitationPreset=`); nhãn trên dòng                                                                                                                  |
| Phân quyền › Vai trò (sửa quyền một vai trò, xem ai giữ)                           | Chưa gán cho ai                                     | Trường "Số người giữ" bằng 0 (`holders eq 0`); số người giữ trên dòng vai trò                                                                                                                           |
|                                                                                    | Toàn quyền hệ thống                                 | Trường "Toàn quyền hệ thống" là Có (`privileged eq true`); màu ô vai trò và nhãn trên dòng                                                                                                              |
| Tổ chức (sửa cây, xem trưởng và thành viên)                                        | Đơn vị (tổng, số khối, số người)                    | Bỏ                                                                                                                                                                                                      |
|                                                                                    | Thiếu trưởng, Đơn vị trống, Đã lưu trữ              | Trường "Có trưởng đơn vị" là Không, "Đơn vị trống" là Có, "Trạng thái" là "Đã lưu trữ" (đơn vị lưu trữ chỉ hiện khi có điều kiện Trạng thái). Thêm điều kiện ở dạng cây hay sơ đồ thì chuyển sang bảng  |
| Việc nền (xem queue kẹt, chạy lại việc hỏng)                                       | Đang chờ, Đang chạy                                 | Bỏ; số của từng queue trên dòng, lọc được theo từng số                                                                                                                                                  |
|                                                                                    | Hỏng                                                | Trường "Hỏng" lớn hơn 0 (`failed gt 0`); menu dòng mở danh sách hỏng                                                                                                                                    |
|                                                                                    | Worker                                              | Bỏ; bảng worker ngay dưới                                                                                                                                                                               |
| Nhật ký (tra ai làm gì, điều tra sự cố)                                            | Hôm nay                                             | Bỏ; trường thời gian có "Hôm nay"                                                                                                                                                                       |
|                                                                                    | Đăng nhập sai, Bị từ chối quyền, Lỗi                | Đăng nhập sai: Thao tác là Đăng nhập và Kết quả là Bị từ chối; Bị từ chối quyền: Thao tác là "Bị từ chối quyền" và Kết quả là Bị từ chối; Lỗi: Kết quả là Lỗi. Trang không còn gửi `preset=` cho server |
| Lịch sử gửi (tra một tin đã gửi chưa)                                              | Công tắc "Chỉ tin thử"                              | Trường "Loại gửi" là "Gửi thử" (`send in [test]`)                                                                                                                                                       |
| Thông báo trình duyệt (bật tắt thiết bị của mình)                                  | Thiết bị đã đăng ký, Đang nhận, Trình duyệt này     | Bỏ; danh sách thiết bị của plugin đã ghi trên từng dòng công tắc, "Thiết bị này", bị chặn hay không hỗ trợ                                                                                              |

Tham khảo cho cách quyết định số liệu, đã mở và xem ảnh (2026-11-22, ảnh ở `storage/ui-workflow/table-method-refs/`): GOV.UK Complete multiple tasks và
Check answers (trạng thái ghi trên từng dòng, không có ô tổng); tài liệu Notifications của Linear (trạng thái kênh là một
câu trên dòng kênh); Primer Notification messaging, Progressive disclosure, Degraded experiences (bộ đếm là phần phụ của
trang); Carbon Dashboards (tách bảng điều khiển trình bày với khám phá, giới hạn số chỉ số) và Status indicators; NN/g
về dashboard (tách loại vận hành và phân tích). Không xem được: ba trang Polaris và Primer Saved queries, Filtering (bị chuyển về mục lục), Stripe (404).

## Thanh công cụ và hàng tiêu đề dính (chủ dự án 2026-11-28)

Lỗi: ở cây Tài khoản kế toán, "Mở hết" ra 196 dòng; cuộn xuống cuối thì thanh công cụ (tìm, Lọc, Cây | Bảng, Mở hết/Gập hết) và hàng tiêu đề trôi khỏi màn hình (đo được: tiêu đề ở y = -7003 px), người dùng không biết cột nào là cột nào và không bấm được "Gập hết" nếu không cuộn tay lên đầu.

Nguyên nhân: khung bảng (`Table`) là `overflow-x: auto`, trình duyệt coi nó là khung cuộn của cả hai chiều, nên `position: sticky` của tiêu đề bám vào khung ấy (không cuộn dọc) thay vì khung cuộn của trang.

Đã chốt: danh sách dài thì thanh công cụ và hàng tiêu đề luôn dính ở trên khi cuộn, ở mọi danh sách `DataTable`, cả Cây lẫn Bảng, mọi độ rộng.

Ba hướng đã cân nhắc:

- A. Khung bảng `overflow-x: clip` khi bảng vừa chỗ (không phải khung cuộn, nên tiêu đề dính vào trang), chuyển lại `auto` khi bảng rộng hơn chỗ, lúc đó tiêu đề được dịch tay theo lượng trang đã cuộn.
- B. Nhân đôi tiêu đề ra ngoài khung và đồng bộ `scrollLeft`. Hai bản tiêu đề lệch nhau khi cột đổi độ rộng, cột ghim phải vẽ hai lần.
- C. Cho bảng thanh cuộn dọc riêng với chiều cao cố định. Hai thanh cuộn dọc lồng nhau; bị cấm.

Chọn A: không lồng thanh cuộn, bảng vừa chỗ (đa số) dùng `sticky` gốc của trình duyệt nên không giật, bảng rộng vẫn cuộn ngang được và cột ghim trái/phải vẫn chạy.

1. Thanh công cụ dính ở đầu khung cuộn của trang (`data-table-toolbar`, nền `--background`; trong thẻ, ngăn kéo, hộp thoại là `--card`). Chỉ dính khi gọn: cao tối đa 128 px và không quá một phần năm khung cuộn. Ở 390 px, thanh công cụ xuống bốn dòng bộ lọc thì cuộn đi, không chiếm một phần ba màn hình.
2. Hàng tiêu đề dính ngay dưới thanh công cụ (hoặc ở đầu khung nếu thanh công cụ không dính). Cột ghim: ô tiêu đề ghim nằm trên ô thân ghim.
3. Dạng thẻ (điện thoại) không có hàng tiêu đề; chỉ thanh công cụ gọn mới dính.
4. Bảng trong ngăn kéo hoặc hộp thoại dính vào khung cuộn của ngăn kéo/hộp thoại, cùng một luật. Bảng dòng của `LinesEditor` không dùng `DataTable`, không đổi.
5. Mã: `client/components/data-table/sticky-head.ts`, quy tắc "A long list keeps its toolbar and column heads in view" trong `.agents/rules/components.md`, CSS ở `client/styles.css` (cạnh "Pinned cells"). Test `tests/playwright/table-sticky-head.test.ts`.

## Bảng báo cáo: dòng cố định, nhóm, đầu hai tầng (2026-11-28)

Sáu báo cáo kế toán (sổ cái, sổ chi tiết công nợ, bảng cân đối số phát sinh, tuổi nợ phải thu và phải trả, bảng kê thuế) chạy trên `DataTable` dùng chung, mỗi bảng có `tableId` cố định (`accounting.reports.generalLedger`…) nên cột, độ rộng và thứ tự lưu theo từng người. `DataTable` học thêm bốn thứ, dùng chung cho mọi bảng:

1. **Dòng cố định trên và dưới** (`topLines`, `bottomLines`): dòng "Số dư đầu kỳ", "Cộng phát sinh", "Số dư cuối kỳ", "Tổng cộng". Nhãn trải qua các cột đầu tới cột đầu tiên có số; dòng không sắp, không chọn; ở điện thoại mỗi dòng là một thẻ riêng. Đường kẻ cột chạy thẳng xuống tận dòng tổng.
2. **Nhóm dòng** (`groups`): dòng đầu nhóm và dòng cộng của nhóm (nhóm đối tượng, nhóm thuế suất). Dòng cộng chỉ vẽ khi nhóm đã đủ dòng.
3. **Đầu hai tầng**: tên nhóm cột (Dư đầu kỳ, Phát sinh, Dư cuối kỳ) phủ trên cặp Nợ và Có; cột không thuộc nhóm trải cả hai hàng. Hàng thứ hai dính ngay dưới hàng thứ nhất. Đo độ rộng, sắp và hộp "Cấu hình cột" chỉ làm việc trên cột lá.
4. **Cây có nút "Mở hết / Gập hết"** tự thành thanh công cụ (bảng cân đối không có ô tìm).

Sắp xếp: bảng cân đối, tuổi nợ và bảng kê sắp ở phía máy khách (cả báo cáo đã có đủ); bảng cân đối sắp trong từng cấp, cha luôn đứng trên con. Hai sổ cái sắp ở máy chủ theo keyset (con trỏ giữ giá trị sắp và khoá của sổ cái). Số dư luỹ kế chỉ đúng khi các dòng nằm theo ngày, nên đổi sang cách sắp khác thì ẩn cột Số dư kèm một dòng giải thích và nút "Về thứ tự theo ngày"; các dòng số dư đầu kỳ, cuối kỳ và cộng của nhóm vẫn đúng và vẫn hiện.

Khung lọc của báo cáo (mục 5 "Hàng lọc" áp cho báo cáo như sau): hàng lọc chính chỉ giữ hai hoặc ba lọc hay dùng, cùng chiều cao, cùng kiểu ô, rồi nút "Lọc" có số đếm; lọc phụ và công tắc nằm trong popover (ở 390 là ngăn kéo từ đáy), mỗi lọc một dòng có tên rõ, ô có viền như ô form; lọc phụ đang áp hiện thành chip trên hàng lọc, bấm chip mở lại popover, × bỏ lọc đó. Chip không bao giờ co hẹp hơn chữ của nó. Chi tiết và phép đo: `.agents/rules/components.md`, "The report filter frame".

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
- Lọc nâng cao (2026-11-21): bảy điểm của mục "Lọc nâng cao"; đã làm ở giai đoạn 6g và 6i, giao diện làm lại thành chip
  ngày 2026-11-22.
- Tìm trong danh sách (2026-11-21): bảy điểm của mục "Tìm trong danh sách"; đã làm ở giai đoạn 6h và 6i. Chủ dự án chốt luôn các điểm
  agent đề xuất thêm khi viết: cột `searchText` bỏ dấu ghi lại trong cùng transaction, trường thuộc nhóm thông tin không
  được tìm, thời gian chờ ngừng gõ 300ms.
- Số liệu trên trang danh sách (2026-11-22): bỏ hàng thẻ số; mỗi con số đi qua bốn bước của mục "Số liệu trên trang
  danh sách". Đã áp cho tám trang thao tác (bảng "Đã áp"); thẻ chỉ còn ở trang tổng hợp.
- Chủ dự án bỏ Lọc sẵn 2026-11-22, mọi lọc qua lọc nâng cao. Mỗi mục lọc sẵn cũ thành một điều kiện (bảng "Đã áp");
  link cũ `preset=` được đổi thành điều kiện khi mở. Không có số đếm cạnh điều kiện, cũng không thêm thống kê theo bộ
  lọc (chủ dự án bỏ ý này, 2026-11-22).
- Giao diện Lọc làm lại toàn bộ thành chip (2026-11-22, hướng A, mục "Làm lại toàn bộ giao diện Lọc"): một nút "Xoá
  lọc" cho cả trang, ‹ › trên hàng tìm kiếm, thanh công cụ cách bảng 12px, bảng rỗng không có hàng tiêu đề, một lịch
  khoảng ngày dùng chung.
