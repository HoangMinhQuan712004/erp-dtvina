# Trang Vai trò và khuôn chung cho Tài khoản và quyền

Trạng thái: **đã chốt** ngày 2026-11-24 (chủ dự án duyệt, rồi chỉnh ba lần trong ngày về dạng Lưới và Tổng quan). Chưa
sửa code. Mô hình quyền giữ nguyên theo [access-redesign.md](access-redesign.md) và [permissions.md](permissions.md);
tài liệu này là nguồn chính cho giao diện trang `/settings/permissions` (thay permissions.md mục 4 và access-redesign.md
mục "Vai trò") và đặt **khuôn chung danh sách và chi tiết** cho các module cài đặt. Người dùng áp khuôn ngay sau Vai trò;
Tổ chức có thiết kế riêng cho dữ liệu lớn ở organization-ui.md (phiên thiết kế khác), dựa trên khuôn ở mục 4.

Mockup và prototype: `storage/ui-workflow/roles/mockup.html`, một file HTML chạy offline (thư mục `storage/` không vào
git). Thanh đen trên cùng chọn trạng thái; tab Quyền bấm được thật (xem, chuyển Lưới và Tổng quan, sửa, hàng loạt, lọc,
xem thay đổi, hoàn tác, lưu). Dữ liệu trong mockup là dữ liệu giả. Ảnh chụp ở cùng thư mục, tên `mockup-<khổ>-<trạng
thái>.png`.

## 1. Vấn đề của trang hiện tại

- **Tiêu đề và khung thừa.** "Vai trò" hiện ba lần (breadcrumb, sidebar, tiêu đề lớn) kèm câu mô tả trang và hàng tab
  trang. Nội dung chính bắt đầu ở khoảng 400px trên màn 900px.
- **Một thông tin, nhiều chỗ.** Số người nhận hiện bốn lần (thẻ, đầu vai trò, cụm vòng tròn chữ cái, chấm số trên tab).
  Người gán trực tiếp hiện hai lần (khối Người và bảng Ai thực sự nhận). "Lịch sử quyền" là hai tab ở hai tầng.
- **Ma trận đọc không ra.** "N quyền" không nói quyền nào; ô đã tick rải trong khoảng 2.600px checkbox, cuộn ba màn mới
  thấy hết. Cả trang cuộn chung nên mất tên vai trò khi cuộn. Không có thao tác theo cột hay theo nhóm: với vài chục
  loại chứng từ, mỗi việc hàng loạt thành hàng chục lần bấm.
- **Người nhận là năm cơ chế chồng lên nhau**, mỗi khối một câu giải thích; "Trực tiếp", "Mọi đơn vị" và email lặp ở mọi
  dòng.
- **Gán có đơn vị phải lưu hai lần.** "Thêm người" lưu ngay với mọi đơn vị, rồi mới "Đổi đơn vị". Giữa hai lần lưu người
  đó có vai trò ở mọi đơn vị, và lịch sử quyền có hai dòng cho một ý định.
- **Vai trò toàn quyền** nói một ý bốn lần rồi vẫn hiện cả ma trận ô trống.
- **Hai cách lưu trong một trang mà không có dấu hiệu nào**: tab Quyền giữ nháp rồi Lưu, tab Người nhận lưu ngay.

## 2. Việc cần làm, đo trước và sau

Đo trên 1440×900. Việc 1 tới 6 dùng dữ liệu An Phát, việc 7 tới 11 dùng dữ liệu thử 50 module (mục 6). "Bấm" gồm cả chạm;
chọn một giá trị trong ô chọn tính 2; gõ chữ không tính. Số hiện tại đếm từ ảnh chụp ngày 2026-11-23; số mới đo bằng
kịch bản Playwright bấm thật trên prototype (việc 7 tới 11) hoặc đếm trên mockup.

| #   | Việc                                                           | Hiện tại                         | Mới                    |
| --- | -------------------------------------------------------------- | -------------------------------- | ---------------------- |
| 1   | Vai trò làm được gì (Kế toán trưởng)                           | 1 bấm, 3 cuộn                    | 1 bấm, 0 cuộn          |
| 2   | Ai có vai trò và vì sao (Xem báo cáo, 13 người)                | 2 bấm, 2 cuộn                    | 2 bấm, 0 cuộn          |
| 3   | Cấp cho một người, tại một đơn vị                              | 7 bấm, 2 lần lưu                 | 5 bấm, 1 lần lưu       |
| 4   | Gỡ một người gán trực tiếp                                     | 2 bấm, tới 1 cuộn                | 2 bấm, 0 cuộn          |
| 5   | Đổi gì, lúc nào                                                | 2 bấm                            | 2 bấm                  |
| 6   | Sửa một quyền rồi lưu ("Nhật ký: Xuất")                        | 3 bấm, 2 cuộn                    | 3 bấm, 0 cuộn (gõ tìm) |
| 7   | Thấy cả vai trò trong một màn (50 module)                      | không được (khoảng 10 màn thẻ)   | 0 bấm, 0 cuộn          |
| 8   | Cho xem và tạo mọi chứng từ của Phân hệ 2, phạm vi Cùng đơn vị | khoảng 12 bấm, 2 cuộn (ước tính) | 4 bấm, 0 cuộn (Lưới)   |
| 9   | Tìm xem vai trò có thao tác rủi ro nào                         | khoảng 10 cuộn, dò bằng mắt      | 1 bấm, 0 cuộn (Lưới)   |
| 10  | Bỏ quyền Xoá ở mọi module                                      | 1 bấm mỗi module có Xoá, cuộn    | 2 bấm, 0 cuộn (Lưới)   |
| 11  | Xem lại thay đổi trước khi lưu, trả một module về như cũ       | không có                         | 1 bấm, 1 bấm           |
| 12  | Ai được làm gì trên một module (mọi vai trò)                   | mở từng vai trò                  | 2 bấm, 0 cuộn          |

"Hiện tại" ở việc 7 tới 10 là ước tính nếu trang hiện nay có 50 module, vì hôm nay chưa có loại chứng từ nào. Việc 7: dạng
Tổng quan lọc "Đã cấp" vừa một màn (đo: nội dung 645px trong vùng 645px); "Tất cả 50 module" cần 1 cuộn. Số của dạng
Tổng quan cho việc 8 tới 10 ở mục 6.

## 3. Nguyên tắc

1. **Mỗi thông tin một chỗ trong một vùng nhìn.** Danh sách giữ những gì cần để so giữa các bản ghi (tên, màu, một con
   số); chi tiết giữ những gì của riêng bản ghi đó.
2. **Xem và sửa là cùng một giao diện.** Bố cục, bộ lọc và dạng hiển thị không đổi khi bấm "Sửa"; chỉ khác là ô bấm được
   và có thanh lưu.
3. **Một thành phần cho một việc ở mọi nơi.** Thêm người nhận, gỡ, chọn đơn vị, khung chi tiết module, bảng lịch sử
   quyền, tổng quan quyền là cùng một component ở Vai trò, Hồ sơ người dùng và Tổ chức.
4. **Giải thích theo yêu cầu.** Câu giải thích nằm sau ⓘ (rê chuột, hoặc chạm), trong trạng thái trống, hoặc ở chỗ thao
   tác bị chặn; không đặt đoạn giải thích cố định.
5. **Chịu được quy mô.** Ma trận dùng được với vài chục module có bộ thao tác khác nhau; người nhận dùng được với hàng
   trăm người (tìm và phân trang phía server).

## 4. Khuôn chung: danh sách và chi tiết

Áp cho các module cài đặt có danh sách bản ghi và chi tiết từng bản ghi (Vai trò, Người dùng, Tổ chức; về sau các danh
mục cài đặt khác). Vai trò là trang đầu tiên làm theo khuôn. Khuôn là một bộ component dùng chung ở
`client/components/list-detail/` (mục 9, phiên A), không phải quy ước viết lại ở từng trang.

```text
┌ thanh trên (shell): ☰  Cài đặt hệ thống › Vai trò                              🔔  TT ┐
├──────────────────────┬─────────────────────────────────────────────────────────────┤
│ [Tìm…]       [⚲] [+] │ ▣ Kế toán trưởng                                     [⋯]    │ ← DetailHeader, không cuộn
│ ▣ Kế toán trưởng   2 │   Duyệt chứng từ kế toán, quản lý số chứng từ…              │
│ ▣ Kế toán viên     5 │   Quyền   Người nhận 2   Lịch sử                            │ ← DetailTabs
│ …                    ├─────────────────────────────────────────────────────────────┤
│ ──────────────────── │ [Tìm…] [Tất cả 50|Đã cấp 18] [⚠ Rủi ro]   [Lưới|Tổng quan] │ ← TabToolbar, không cuộn
│ ⊞ Theo module        │ nội dung tab: vùng duy nhất cuộn                            │ ← TabBody
│ ↺ Lịch sử chung      │ thanh lưu khi đang sửa                                      │ ← SaveBar, không cuộn
└──────────────────────┴─────────────────────────────────────────────────────────────┘
  ListPane 272px          DetailPane: cột flex, chiếm phần còn lại
```

### Thành phần và kích thước

| Thành phần       | Gồm                                                                                                                                                                                                | Kích thước, hành vi                                                                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListDetail`     | hai vùng ListPane và DetailPane; cờ `listHidden`                                                                                                                                                   | cao bằng vùng nội dung của shell; trang không cuộn chung, mỗi vùng tự cuộn. `listHidden` dùng khi chi tiết cần cả bề ngang (Lưới, Theo module)                        |
| `ListPane`       | đầu: ô tìm, nút Lọc (biểu tượng, chấm số bộ lọc đang bật), nút Tạo (biểu tượng +); thân: các dòng; chân: mục đặc biệt sau một đường kẻ                                                             | rộng 272px (240px ở 1024–1279); nút 32px; dòng 40px: ô màu nhận diện 24px, tên một dòng cắt "…", một con số canh phải; dòng đang chọn nền `--accent`; thân cuộn riêng |
| `DetailHeader`   | ô màu 32px, tên, nhãn trạng thái nếu có, mô tả xuống dòng cho đủ, không cắt "…", menu ⋯ (Sửa thông tin, Nhân bản, Xoá); nút quay lại hoặc nút chuyển bản ghi khi chỉ có một vùng                   | cao khoảng 104px gồm tab; tên 16px đậm; mã và thông tin kỹ thuật nằm trong Sửa thông tin, không ở đầu                                                                 |
| `DetailTabs`     | tối đa bốn tab                                                                                                                                                                                     | số đếm chỉ ở tab là danh sách ("Người nhận 13"); tab ghi trên URL; điện thoại cuộn ngang                                                                              |
| `TabToolbar`     | ô tìm, bộ lọc dạng nút gộp có số, khoảng trống, công tắc dạng hiển thị nếu có, nút chính của tab bên phải                                                                                          | cao 52px; ô tìm tối đa 240px; điện thoại: ô tìm một hàng riêng, phần còn lại hàng dưới                                                                                |
| `TabBody`        | nội dung tab                                                                                                                                                                                       | vùng duy nhất cuộn trong chi tiết; lề 20px (điện thoại 12px)                                                                                                          |
| `SaveBar`        | "Đang sửa …", số thay đổi (bấm để xem thay đổi), Hoàn tác, Làm lại, thao tác phụ của phiên sửa (nút ghost có biểu tượng), Bỏ thay đổi (hoặc Thoát khi chưa đổi, nút phụ), Lưu (nút chính duy nhất) | thẻ nổi có bóng nhẹ, thẳng lề với thanh công cụ, đáy vùng chi tiết; điện thoại: đáy màn, hai dòng, chừa vùng an toàn; chỉ có khi đang sửa; là thanh duy nhất ở đáy    |
| `DetailDrawer`   | khung chi tiết của một dòng con (ví dụ một module)                                                                                                                                                 | từ 1024px: ngăn bên phải 340 tới 360px, có ✕; 768–1023px: ngăn bên phải 400px nổi trên nội dung; dưới 768px: bottom sheet (`PHONE_SHEET`). Esc đóng                   |
| `EmptyLine`      | một dòng nói thiếu gì, kèm một nút làm việc đó                                                                                                                                                     | thay cho khung trống lớn                                                                                                                                              |
| `DetailSkeleton` | khung xương đúng bố cục: dòng danh sách, đầu chi tiết, các dòng nội dung                                                                                                                           | không spinner giữa trang                                                                                                                                              |

Bảng trong chi tiết theo bảng chung (`DataTable`, [table.md](table.md)): dòng 40px, không dòng phụ trừ khi cần phân biệt
hai người trùng tên, thao tác cuối dòng luôn hiện trên màn cảm ứng. Màu chỉ dùng token ngữ nghĩa và lớp `--tone-*`; nút
bo `--radius-control` (chữ nhật bo góc, không viên thuốc); không ngăn thông tin bằng "·"; thẻ không có viền một cạnh.

### Hành vi

- **URL giữ chỗ đang xem**: bản ghi, tab, và các tham số con của tab (module đang mở, bộ lọc). Tải lại hay chia sẻ link mở
  đúng chỗ.
- **Bàn phím**: ↑ ↓ trong danh sách đổi dòng đang trỏ, Enter mở; "/" vào ô tìm của vùng đang dùng; Esc đóng ngăn, sheet,
  menu.
- **Rời khi còn nháp** (chuyển bản ghi, chuyển tab, rời trang): hỏi lại một lần, nút "Bỏ thay đổi" và "Ở lại".
- **Ghi**: mỗi kiểu thay đổi một cách lưu, cố định cho mọi trang:

| Việc                                    | Cách làm                                                               | Lưu                          |
| --------------------------------------- | ---------------------------------------------------------------------- | ---------------------------- |
| Thêm quan hệ (người, đơn vị, vai trò)   | Nút "Thêm …" mở hộp chọn nhiều, gồm luôn tuỳ chọn đi kèm (tại đơn vị)  | khi bấm Thêm, toast Hoàn tác |
| Gỡ quan hệ                              | Nút Gỡ cuối dòng                                                       | ngay, toast Hoàn tác         |
| Bật tắt một nguồn (mọi trưởng, mọi phó) | Công tắc tại chỗ                                                       | ngay, toast Hoàn tác         |
| Sửa thông tin chung                     | ⋯ › Sửa thông tin, hộp thoại nhỏ                                       | khi bấm Lưu                  |
| Sửa một tập ô liên quan (ma trận)       | nút "Sửa …" trên TabToolbar mở phiên sửa trên chính giao diện đang xem | SaveBar, khi bấm Lưu         |

Toast nằm trên SaveBar, không che nút Lưu (prototype bắt được lỗi này khi chạy kịch bản bấm).

- **Trạng thái**: đang tải là `DetailSkeleton`; trống là `EmptyLine`; tìm không thấy là một dòng kèm "Xoá lọc"; không được
  làm thì nút vẫn hiện nhưng tắt, kèm ⓘ nói vì sao; lỗi tải là một dòng lỗi và "Thử lại" ngay trong vùng lỗi, vùng kia
  vẫn dùng được.

### Các khổ

Theo shell: sidebar module chỉ ghim từ 1280px; 768 tới 1279px chỉ thanh icon; dưới 768px là điện thoại.

| Khổ             | Vùng nội dung | Bố cục                                                                                                                                                                                 |
| --------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| từ 1280 (1440)  | ~1100px       | hai vùng, ListPane 272px                                                                                                                                                               |
| 1024–1279       | ~970px        | hai vùng, ListPane 240px                                                                                                                                                               |
| 768–1023 (bảng) | ~710px        | một vùng. Tên bản ghi ở đầu chi tiết thành nút chuyển "▣ Kế toán viên ▾", mở ListPane dạng ngăn bên trái. Vùng chạm tối thiểu 40px, thao tác dòng luôn hiện, DetailDrawer nổi bên phải |
| dưới 768 (390)  | toàn màn      | như 768 nhưng ListPane và DetailDrawer là bottom sheet; bảng thành thẻ; tab cuộn ngang; vùng chạm 44px; SaveBar ở đáy màn                                                              |

### Biến thể

- **Danh sách hẹp** (Vai trò): như sơ đồ trên, khi số bản ghi vừa đọc trong một cột (vài chục) và chỉ cần một con số để so.
- **Danh sách rộng** (Người dùng): hàng trăm bản ghi, nhiều cột, thao tác hàng loạt. Danh sách là trang bảng đầy đủ
  (`DataTable`); chi tiết mở bằng **ngăn** bên phải đè lên danh sách (chủ dự án chọn ngăn ngày 2026-11-24, giữ quyết định
  ngày 22/11 của drawer.md), danh sách phía sau giữ bộ lọc. Trong ngăn là DetailHeader, DetailTabs, TabToolbar, TabBody,
  SaveBar, thêm nút Trước và Sau (kèm "12 / 42") đi qua danh sách đang lọc; đóng ngăn (×, Esc, bấm ra ngoài) về đúng
  danh sách đó, nên không có nút ‹. Đầu chi tiết dính khi cuộn. Ngăn mặc định rộng 1024px từ màn 1280px, 768px dưới đó,
  kéo mép để đổi và phóng to được. Mở từ trang khác (Vai trò › Người nhận, Tổ chức) thì cùng ngăn đó đè lên trang đang
  đứng, không có Trước và Sau.
- **Dạng cây** (Tổ chức): theo organization-ui.md, dùng cùng các thành phần chi tiết.

### Người dùng theo khuôn

Danh sách giữ như hiện nay (cột, lọc, hàng loạt, lời mời). Hồ sơ: đầu (ảnh, tên, nhãn Đang bật, đơn vị chính, chức danh,
⋯), Trước và Sau, tab Tài khoản, Quyền, Đơn vị, Phiên và đăng nhập, Nhật ký. Tab Quyền: bảng vai trò đang có (cách nhận,
gán trực tiếp sửa tại chỗ kèm "tại đơn vị", nhận qua nguồn khác có link tới nơi sửa), hộp "Thêm vai trò" có "tại đơn vị",
rồi **Quyền thực tế** bằng component Tổng quan của mục 6 ở chế độ chỉ đọc, mỗi module ghi thêm "từ vai trò …", rồi Kiểm
tra một chứng từ. Mockup: trạng thái "Khuôn: Người dùng".

## 5. Trang Vai trò

**Danh sách vai trò.** Ô màu, tên, số người nhận bên phải (tooltip "13 người nhận"). Vai trò toàn quyền dùng biểu tượng
khiên có tia trên nền `--status-warning-background`, tooltip "Toàn quyền hệ thống", không nhãn chữ. Lọc: Số người nhận.
Chân danh sách: **Theo module** rồi **Lịch sử chung** (mục 7 và dưới đây).

**Đầu vai trò.** Tên, một dòng mô tả công việc, menu ⋯. Không mã, không "N quyền", không cụm vòng tròn, không "N người
nhận". Tab Quyền, Người nhận 13, Lịch sử.

**Tab Quyền.** Mục 6.

**Tab Người nhận.**

- **Một bảng duy nhất** gồm mọi người thật sự nhận vai trò, mỗi người một dòng (đúng `recipients` hiện có). Không còn khối
  "Người" riêng: người gán trực tiếp là dòng có nhãn "Trực tiếp", có nút Gỡ và nút ✎ trên nhãn để đổi đơn vị. Dòng nhận
  qua đường khác không có nút Gỡ; nhãn của nó dẫn tới nơi sửa.
- **Nhãn cách nhận** chỉ ghi điều có nghĩa: "Trực tiếp", "Trực tiếp, tại Phòng Kế toán", "Qua Ban giám đốc", "Trưởng
  Phòng Kinh doanh", "Phó Kho Hà Nội", "Mọi người". Không ghi "Mọi đơn vị" (mặc định). Mỗi loại một màu nhận diện cố
  định. Không email dưới tên (email ở tooltip và hồ sơ); tên dẫn tới hồ sơ, tab Quyền.
- **Hàng "Cấp cho nhóm"** gom bốn nguồn không phải người: đơn vị (nhãn có ✕, nút "+ Đơn vị"), công tắc Mọi trưởng, Mọi
  phó, Mọi người đã đăng nhập. Câu giải thích chuyển vào ⓘ. Người không đổi được thấy công tắc tắt kèm 🔒 và tooltip
  "Chỉ quản trị hệ thống đổi được".
- **Lọc theo cách nhận** bằng nút gộp có số (Tất cả, Trực tiếp, Qua đơn vị, Trưởng và phó, Mọi người). Tìm, lọc và phân
  trang phía server.
- **Thêm người nhận** mở một hộp: chọn một hoặc nhiều người, ô **Tại đơn vị** không bắt buộc ngay trong hộp (gợi ý đơn vị
  của người đã chọn), nút "Thêm 2 người". Một lần lưu, toast Hoàn tác. Vai trò chưa có phạm vi Cùng đơn vị thì ô Tại đơn
  vị tắt kèm câu "Vai trò chưa có phạm vi Cùng đơn vị nên ghi đơn vị chưa có tác dụng".
- Điện thoại: mỗi người một thẻ, tên rồi các nhãn cách nhận xuống dòng.

**Tab Nhật ký và Nhật ký chung** (tên cũ Lịch sử, Lịch sử chung; đổi ngày 2026-11-24 theo luật tab Nhật ký, địa chỉ `sub=log`, link cũ `sub=history` tự chuyển). Component `PermissionHistory` hiện có: Thời gian, Người làm, Loại, Thay đổi (cũ →
mới). Loại có ba giá trị theo đúng dòng lịch sử đã ghi: Người nhận (gán, gỡ), Sửa vai trò (quyền và thông tin lưu cùng
một dòng), Tạo hoặc xoá vai trò; mỗi loại một màu. Lọc thời gian, loại, người làm. **Nhật ký chung** là mục cuối danh
sách vai trò (thay tab trang Lịch sử quyền), thêm cột và bộ lọc Vai trò; giữ địa chỉ `?tab=log` và quyền "Lịch sử quyền:
xem" (không có quyền thì mục không hiện). Hồ sơ người dùng dùng lại, lọc theo người.

**Vai trò toàn quyền.** Đầu: tên, nhãn "Toàn quyền hệ thống" (nền `--status-warning-background`), dòng dưới là câu duy
nhất "Bỏ qua mọi kiểm tra quyền. Chỉ quản trị hệ thống gán được." Không có tab Quyền; mở vai trò vào thẳng Người nhận,
không có hàng Cấp cho nhóm. Người không phải quản trị hệ thống thấy "Thêm người nhận" tắt kèm ⓘ.

**Vai trò mới, nhân bản, xoá.** "+" ở đầu danh sách mở hộp Vai trò mới (Tên, Mã, Mô tả, Màu, "Sao chép quyền từ"). Tạo
xong chọn vai trò mới, mở tab Quyền ở chế độ sửa. Xoá giữ luật hiện nay.

## 6. Ma trận quyền (tab Quyền)

### Dữ liệu và độ tổng quát

Ma trận vẽ hoàn toàn từ catalog server trả (`GET /api/erp/permissions/catalog`: mỗi loại có `subsystem`, `kind`, danh
sách thao tác với `standard` và `highRisk`, nhóm thông tin, phạm vi) và danh sách mục quản trị; không viết cứng tên
module, phân hệ hay số cột. Prototype thử với 50 module: 6 phân hệ nghiệp vụ (mỗi phân hệ 4 tới 8 module, tổng 37 gồm
loại chứng từ và danh mục) và mục Quản trị (13 mục). Module nghiệp vụ có 3 tới 13 thao tác, mục Quản trị 1 tới 10; 16
module có thao tác riêng; 17 module có nhóm thông tin. Loại chứng từ có ba phạm vi; danh mục chỉ Tất cả và Cá nhân; mục
Quản trị không có phạm vi. Tên module trong mockup là tên giả trông thật; app có những module nào không quyết ở đây.
Không có ô "Duyệt": ai duyệt là do luồng duyệt giao (permissions.md mục 2). Cột In chỉ có khi có phần in.

### Bộ thao tác không đồng đều: cột chung và Thao tác riêng

- **Cột chung** cho thao tác chuẩn, chia ba nhóm có tiêu đề: Đọc (Xem, In), Nhập liệu (Tạo, Sửa, Gửi duyệt, Nhân bản,
  Đổi người phụ trách), Rủi ro (Xoá, Huỷ, Xuất, Nhập; ô màu cam khi bật). Module không có thao tác đó thì ô để trống.
- **Cột "Thao tác riêng"**: mỗi dòng là các nút bật tắt mang tên thao tác của module đó; thao tác rủi ro có ⚠.
- **Mục Quản trị** ghép vào cột chung khi nghĩa trùng (Xem, Tạo, Sửa, Xoá, Xuất); phần còn lại vào Thao tác riêng.
- Lý do: thao tác chuẩn cùng nghĩa ở mọi module nên thẳng cột mới quét dọc và bật tắt cả cột được. Thao tác riêng hiếm
  khi chung giữa các module; đưa thành cột thì 50 module cho khoảng 35 cột, phần lớn trống. Số cột cố định, không tăng
  theo số module.

### Mức quyền: tóm tắt một module bằng một màu

| Mức       | Khi nào                                                               | Màu             |
| --------- | --------------------------------------------------------------------- | --------------- |
| Chưa có   | không thao tác nào                                                    | xám nhạt        |
| Chỉ xem   | chỉ Xem, In                                                           | `--tone-blue`   |
| Nhập liệu | thêm Tạo, Sửa, Gửi duyệt, Nhân bản, Đổi người phụ trách; không rủi ro | `--tone-teal`   |
| Có rủi ro | có ít nhất một thao tác rủi ro, chưa đủ hết                           | `--tone-orange` |
| Đầy đủ    | mọi thao tác, kể cả thao tác riêng                                    | `--tone-violet` |

Đi kèm mỗi module: thước ba vạch cho phạm vi (ba vạch Tất cả, hai Cùng đơn vị, một Cá nhân), "⚠N" số thao tác rủi ro đã
cấp, "+N" số thao tác riêng đã cấp. Mỗi phân hệ có một thanh màu ghép theo mức của các module và số "N/M module có
quyền". Mức chỉ để nhìn, không lưu; quyền thật vẫn là từng thao tác.

### Hai dạng: Lưới và Tổng quan, cùng cho xem và sửa

Tab Quyền có công tắc **Lưới | Tổng quan** trên TabToolbar, ở cùng một chỗ lúc xem và lúc sửa.

**Lưới.** Một bảng: dòng là module, chia nhóm theo phân hệ; cột như trên, rồi Phạm vi và Nhóm thông tin (chip đổi Ẩn,
Xem, Xem và sửa). Mỗi phân hệ có một **hàng phân hệ**, và khi phân hệ có cả chứng từ lẫn danh mục thì thêm hàng "Mọi
chứng từ" và "Mọi danh mục"; ô của các hàng này ba trạng thái (không, một phần, tất cả) và bấm là bật cả nhóm (tắt nếu
đang đủ). Ô Phạm vi ở hàng nhóm đặt cho mọi dòng đã có quyền, bỏ qua danh mục khi chọn Cùng đơn vị và báo số dòng bỏ
qua. Tiêu đề cột mở menu "Bật cả cột", "Tắt cả cột" cho mọi dòng đang hiện. Menu ⋯ ở hàng phân hệ đặt mức cho cả phân
hệ. "Thu gọn hết" còn các hàng phân hệ: cả vai trò theo thao tác trong một màn. Bấm tên module mở DetailDrawer. Cột tên
module dính trái, hai hàng tiêu đề dính trên, cuộn ngang trong bảng. Bàn phím: mũi tên đi giữa các ô, Space bật tắt,
Ctrl+Z, Ctrl+Shift+Z. Ở dạng Lưới danh sách vai trò ẩn (từ 1024px) để bảng có đủ chỗ; tên vai trò ở đầu chi tiết thành nút
chuyển vai trò. Ở 1440 vừa mọi cột.

**Tổng quan.** Mỗi phân hệ một thẻ, xếp nhiều cột; mỗi module một dòng: ô màu theo mức, tên, ⚠N, +N, thước phạm vi.
Chú giải màu ở đầu. Bấm một dòng mở DetailDrawer (từ 1024px là ngăn bên phải, hẹp hơn là sheet). Menu ⋯ của thẻ đặt mức
cho cả phân hệ hoặc mở hộp "Chọn thao tác và phạm vi" (áp cho mọi chứng từ, mọi danh mục hay cả phân hệ). Khi đang sửa có
thêm nút **"Hàng loạt…"** (bật hoặc tắt một thao tác ở mọi module đang hiện), thay cho menu cột của Lưới; nút này chỉ có
ở dạng Tổng quan.

**DetailDrawer của một module** dùng chung cho hai dạng: Đặt nhanh (Không, Chỉ xem, Nhập liệu, Đầy đủ; chỉ khi sửa), thao
tác chuẩn và thao tác riêng dạng nút bật tắt, phạm vi, nhóm thông tin, và link "Xem mọi vai trò trên module này" (mục 7).

**Xem và sửa.**

- Mở tab là chế độ xem. Mọi ô tick, ô phạm vi, chip nhóm thông tin, ô của hàng nhóm và DetailDrawer chỉ hiện trạng thái,
  không bấm được; menu cột, menu ⋯ phân hệ và Đặt nhanh không hiện.
- Lưới lúc xem phải đọc nhanh: ô đã cấp đậm màu (xanh, cam với thao tác rủi ro), ô chưa cấp mờ, cột không áp dụng để
  trống; phạm vi hiện chữ kèm thước thay cho ô chọn; thao tác riêng chưa cấp mờ.
- "Sửa quyền" (cần quyền sửa vai trò) làm các ô bấm được và hiện SaveBar: "Đang sửa quyền", số module đã đổi (bấm để
  xem thay đổi), Hoàn tác, Làm lại, "Sao chép từ…", "Bật/tắt theo cột…", Bỏ thay đổi hoặc Thoát, Lưu. TabToolbar giữ
  nguyên, chỉ nút "Sửa quyền" biến mất.
- Vào và thoát chế độ sửa giữ nguyên dạng đang chọn, bộ lọc, ô tìm, vị trí cuộn và module đang mở.
- Lần đầu mở là **Tổng quan**. Sau đó nhớ dạng người dùng chọn lần trước trên máy đó (bộ nhớ trình duyệt, đọc ghi trong
  try/catch; không có vẫn chạy đúng với Tổng quan).
- **Điện thoại (dưới 768px)** chỉ có Tổng quan và không hiện công tắc. Máy tính bảng (768px trở lên, dọc và ngang) và máy
  tính có cả hai dạng. Ở 768 tới 1023px Lưới dùng bằng chạm: cột tên module dính trái, cuộn ngang mượt các cột thao tác,
  tiêu đề cột dính khi cuộn dọc, ô chạm tối thiểu 40px (dòng 44px), DetailDrawer là ngăn nổi bên phải.

Đã kiểm trên prototype bằng kịch bản bấm ở 1440, 1024 và 768: lần đầu là Tổng quan; chuyển sang Lưới khi đang xem rồi bấm
vào ô không đổi gì; bật lọc Rủi ro rồi vào chế độ sửa thì giữ dạng Lưới và bộ lọc; Bỏ thay đổi về chế độ xem vẫn giữ;
tải lại trang mở Lưới; ô tick 40×40px ở 768 và 1024 cảm ứng; ở 390 không có công tắc và không có Lưới.

Số đo bằng kịch bản bấm thật, 1440×900, bắt đầu từ chế độ sửa ("Sửa quyền" thêm 1 bấm):

| Việc                                                   | Lưới                                 | Tổng quan                                    |
| ------------------------------------------------------ | ------------------------------------ | -------------------------------------------- |
| Xem và tạo mọi chứng từ Phân hệ 2, phạm vi Cùng đơn vị | 4 bấm, 0 cuộn                        | 6 bấm, 0 cuộn                                |
| Vai trò có thao tác rủi ro nào                         | 1 bấm, 0 cuộn (8 dòng)               | 1 bấm; khi ngăn module đang mở thì phải cuộn |
| Bỏ Xoá ở mọi module                                    | 2 bấm                                | 4 bấm                                        |
| Thấy cả vai trò trong một màn                          | 1 bấm (Thu gọn hết), chỉ mức phân hệ | 0 bấm, thấy từng module                      |
| Dùng trên điện thoại                                   | không                                | có                                           |

Lưới nhanh cho việc hàng loạt và quét dọc theo thao tác; Tổng quan cho cái nhìn tổng quát theo tên module và cho điện
thoại. Vì vậy cả hai là tính năng thật, người dùng tự chọn.

### Áp cho cả hai dạng

- **Lọc:** ô tìm khớp tên module, phân hệ và tên thao tác ("xuất" ra mọi module có Xuất); "Tất cả / Đã cấp" (số đếm trên
  nút; mở tab lọc sẵn "Đã cấp"); "⚠ Rủi ro" chỉ hiện module có thao tác rủi ro đã cấp. Không khớp gì thì một dòng kèm
  "Xoá lọc".
- **Luật quan hệ** giữ như permissions.md: bật thao tác nào thì tự có Xem; bỏ Xem thì bỏ hết và nhóm thông tin về Ẩn;
  Nhân bản và Nhập cần Tạo (ô tắt, tooltip "Cần quyền Tạo"; bật hàng loạt thì tự bật Tạo trước); nhóm thông tin cần Xem
  (chip mờ "Cần quyền Xem"). Thao tác đầu tiên của module đặt phạm vi mặc định Cá nhân (chứng từ) hoặc Tất cả (danh mục).
- **Mẫu và sao chép:** Đặt nhanh cho một module; đặt mức cho cả phân hệ; "Sao chép từ…" thêm quyền của một vai trò khác
  vào nháp (chỉ thêm, giữ quyền đang có). Mọi thứ vẫn là nháp tới khi Lưu.
- **Đánh dấu:** dòng đã đổi nền `--status-warning-background`; SaveBar đếm "N module đã đổi".
- **Xem thay đổi:** hộp liệt kê từng module đã đổi: thao tác thêm, bỏ, phạm vi cũ → mới, nhóm thông tin cũ → mới; mỗi
  dòng có ↶ trả module đó về như cũ; nút "Lưu N module".
- **Hoàn tác, Làm lại** từng bước trong phiên sửa. Sau khi lưu, Lịch sử của vai trò có bản trước và sau.
- **Lưu** gửi cả ma trận một lần với revision lúc tải (`PUT /api/erp/permissions/roles/:key`); người khác vừa lưu thì báo
  và cho tải lại (như hiện nay). Rời khi còn thay đổi thì hỏi lại.
- **Chưa có loại chứng từ** (hôm nay): một dòng "Chưa có loại chứng từ. Quyền theo loại chứng từ và danh mục hiện ở đây
  khi có." rồi phần Quản trị; không khung lớn. **Vai trò chưa có quyền nào:** một dòng kèm nút "Sửa quyền".

### Cách lưu: hai kiểu, thấy rõ

Giữ hai kiểu của access-redesign.md nguyên tắc 2: người nhận lưu ngay có Hoàn tác (mỗi thay đổi là một quan hệ độc lập);
ma trận giữ nháp rồi Lưu (một lần sửa chạm nhiều ô phụ thuộc nhau; lưu từng ô tạo trạng thái quyền nửa vời có hiệu lực
thật và làm lịch sử thành hàng chục dòng cho một ý định). Ngoài phiên sửa mọi thứ lưu ngay; trong phiên sửa SaveBar luôn
hiện và đếm thay đổi.

## 7. Theo module: một module, mọi vai trò

Trả lời "ai được làm gì trên module này". Chọn một module (loại chứng từ, danh mục hoặc mục quản trị), thấy mọi vai trò
với thao tác, phạm vi và nhóm thông tin; sửa được từng ô hoặc mở vai trò đó.

**Chỗ đặt: mục "Theo module" ở chân danh sách vai trò, trên Lịch sử chung.** Lý do: đây là cách xem xuyên vai trò như
Lịch sử chung, nên đứng cùng chỗ với nó; khuôn chung không có hàng tab trang; mỗi dòng của bảng đã là một vai trò nên khi
mở, danh sách vai trò ẩn đi để bảng có đủ bề ngang (như dạng Lưới). Lối vào thứ hai là link "Xem mọi vai trò trên module
này" trong DetailDrawer của tab Quyền. Địa chỉ: `?tab=byModule&module=<khoá>`; giữ cách dùng tham số `tab` hiện có
(`roles`, `log`, thêm `byModule`). Cần quyền xem vai trò; sửa cần quyền sửa vai trò.

- **Đầu:** nút ‹ Vai trò, ô màu, tên module, ô chọn module (tìm được, nhóm theo phân hệ), dòng phụ "Theo module: Bán hàng,
  chứng từ, 13 thao tác, 3 phạm vi, 2 nhóm thông tin". Mở lần đầu chọn module đầu tiên của catalog.
- **Thanh công cụ:** tìm vai trò, "Có quyền N / Mọi vai trò N" (mặc định Có quyền), nút "Sửa".
- **Bảng:** dòng là vai trò: ô mức, ô màu, tên (mở vai trò ở tab Quyền với module này mở trong DetailDrawer), số người
  nhận. Cột: Phạm vi (đặt ngay sau tên vì là thuộc tính của dòng), các thao tác chuẩn module có, các thao tác riêng của
  module (ở đây là cột thật vì một module có bộ thao tác cố định), mỗi nhóm thông tin một cột. Vai trò toàn quyền là một
  dòng nhãn "Toàn quyền hệ thống", không sửa. Cột tên dính trái, tiêu đề dính trên.
- **Sửa:** cùng cách của ma trận: "Sửa" làm các ô bấm được, cùng luật quan hệ, SaveBar đếm "N vai trò đã đổi", Xem thay
  đổi theo từng vai trò, Hoàn tác, Lưu một lần cho mọi vai trò đã đổi. Vai trò người khác vừa lưu thì báo đúng tên vai trò
  đó và cho tải lại.
- **Điện thoại:** mỗi vai trò một thẻ: mức, tên, số người, các thao tác đã cấp bằng chữ (⚠ cho thao tác rủi ro), phạm vi,
  nhóm thông tin; chạm thẻ mở vai trò. Sửa trên điện thoại: mở vai trò đó.
- Mockup: trạng thái "Theo module" (chỉ xem; nút Sửa chưa bấm được).

## 8. Đã chốt ngày 2026-11-24

1. Tab Quyền có hai dạng **Lưới** và **Tổng quan**, cùng một giao diện cho xem và sửa, công tắc ở cùng chỗ; lần đầu là
   Tổng quan, sau đó nhớ dạng đã chọn trên máy. Điện thoại chỉ Tổng quan; máy tính bảng và máy tính có cả hai.
2. Xem là chỉ đọc; "Sửa quyền" làm các ô bấm được và hiện SaveBar, Hoàn tác, Sao chép từ…; chuyển xem và sửa giữ dạng,
   bộ lọc, ô tìm, vị trí cuộn, module đang mở.
3. Năm mức quyền và màu như mục 6.
4. Tab Người nhận một bảng duy nhất; bỏ khối "Người" riêng; hộp Thêm người nhận có Tại đơn vị, lưu một lần.
5. "Lịch sử chung" là mục cuối danh sách vai trò.
6. Vai trò toàn quyền không có tab Quyền.
7. Áp khuôn chung cho Người dùng ngay sau Vai trò; Tổ chức theo organization-ui.md.
8. Thêm cách xem **Theo module** (mục 7), đặt ở chân danh sách vai trò.

## 9. Kế hoạch làm

Ba phiên code. A và B làm song song; C làm sau khi A vào main. Mỗi phiên chỉ sửa file trong phần của mình; file chung
được chia theo đoạn ghi rõ dưới đây.

### Đường nối giữa A và B

B sở hữu thư mục `client/pages/settings/permissions/matrix/`; A chỉ import từ `matrix/index.ts`. Việc đầu tiên của B (một
commit nhỏ, đẩy sớm) là tạo `index.ts` với đúng các props dưới đây và cách làm tạm: `RolePermissions` gọi lại
`MatrixEditor` hiện có, `ModuleAccess` hiện một `EmptyLine`. A viết theo các props này ngay từ đầu, không chờ B xong.

```ts
// client/pages/settings/permissions/matrix/index.ts (B)
export type PermissionLayout = 'grid' | 'overview';

export interface RolePermissionsProps {
  readonly catalog: Catalog; // GET /api/erp/permissions/catalog
  readonly adminItems: readonly AdminItem[]; // useAdminItems()
  readonly role: RoleDetail; // GET /api/erp/permissions/roles/:key
  readonly canEdit: boolean;
  readonly params: URLSearchParams; // m (module đang mở), q, granted, risk
  readonly safeGo: Go; // đổi tham số con, giữ nháp
  readonly onLayoutChange: (layout: PermissionLayout) => void; // A ẩn danh sách khi 'grid' và rộng từ 1024px
  readonly onDirty: (dirty: boolean, busy: boolean) => void;
  readonly registerDiscard: (discard: (() => void) | undefined) => void;
  readonly onSaved: (role: RoleDetail) => void;
  readonly onReload: () => void;
}
export function RolePermissions(props: RolePermissionsProps): ReactElement; // TabToolbar, Lưới hoặc Tổng quan, DetailDrawer, SaveBar

export interface ModuleAccessProps {
  readonly catalog: Catalog;
  readonly adminItems: readonly AdminItem[];
  readonly canEdit: boolean;
  readonly params: URLSearchParams; // module
  readonly safeGo: Go;
  readonly onOpenRole: (roleKey: string, moduleKey: string) => void; // A chuyển sang vai trò, tab Quyền, m=moduleKey
  readonly onDirty: (dirty: boolean, busy: boolean) => void;
  readonly registerDiscard: (discard: (() => void) | undefined) => void;
}
export function ModuleAccess(props: ModuleAccessProps): ReactElement; // đầu, thanh công cụ, bảng, SaveBar của mục 7

export interface PermissionOverviewProps {
  readonly catalog: Catalog;
  readonly adminItems: readonly AdminItem[];
  readonly matrix: RoleMatrix; // hoặc quyền thực tế đã gộp
  readonly sourceOf?: (moduleKey: string) => readonly string[]; // "từ vai trò …" ở hồ sơ
}
export function PermissionOverview(
  props: PermissionOverviewProps,
): ReactElement; // Tổng quan chỉ đọc, C dùng
```

A đặt `RolePermissions` vào TabBody của tab Quyền (nó tự vẽ TabToolbar và SaveBar trong vùng A cho, một cột flex cao hết
phần còn lại), và `ModuleAccess` vào DetailPane khi `tab=byModule` (danh sách ẩn). Khi A đã có `client/components/
list-detail/` trong main, B đổi phần vỏ của mình sang các thành phần đó; trước đó B dùng markup riêng cùng token.

### Phiên A: khuôn chung và vỏ trang Vai trò

Việc: các thành phần khuôn ở mục 4; danh sách vai trò với chân "Theo module" và "Lịch sử chung"; đầu dính và tab; tab
Người nhận một bảng, hàng Cấp cho nhóm, lọc theo cách nhận, hộp Thêm người nhận có Tại đơn vị; tab Lịch sử và Lịch sử
chung với bộ lọc Loại; vai trò toàn quyền; trạng thái tải, trống, lỗi; bố cục các khổ; ẩn danh sách khi B báo dạng Lưới.

File được sửa:

- mới: `client/components/list-detail/**`;
- `client/pages/settings/permissions/`: `index.tsx`, `roles-tab.tsx`, `role-nav.tsx`, `assignees-panel.tsx`,
  `recipients-table.tsx`, `role-assign.tsx`, `role-units.tsx`, `undo-change.ts`, `log-tab.tsx`, `trail.tsx`,
  `role-dialog.tsx`, `role-info-dialog.tsx`, `role-delete-dialog.tsx`, `tone-field.tsx`, `data.ts`;
- `client/locales/permission-admin/{en-US,zh-CN,vi-VN}.ts`;
- server, chỉ các đoạn sau: trong `server/routes/permissions.ts` schema `RecipientsQuery`, `LogQuery` và hai route
  `GET …/roles/:key/recipients`, `GET …/log`; trong `server/permissions/service.ts` hàm `recipients()`, `log()` và kiểu
  `PermissionLogQuery`;
- test: `tests/client/permissions-page.test.tsx`, `tests/client/role-list.test.tsx`, test mới cho `list-detail`,
  `tests/server/permissions.test.ts`, `tests/server/permission-trail-routes.test.ts`, Playwright mới
  `tests/playwright/roles-page.spec.ts`;
- `.agents/rules/users-permissions.md` mục "Client pages" và hai endpoint trên.

Endpoint A đổi (thêm tham số, không phá cách gọi cũ):

- `GET /api/erp/permissions/roles/:key/recipients`: thêm `via=direct|unit|position|everyone` (lọc theo cách nhận) và
  trả thêm `counts: { all, direct, unit, position, everyone }` cho số trên nút lọc.
- `GET /api/erp/permissions/log`: thêm `kind=recipients|roleUpdate|roleLifecycle`, tương ứng các hành động
  `permission.assign`/`permission.unassign`, `permission.roleUpdate`, `permission.roleCreate`/`permission.roleDelete`.

Dùng nguyên, không đổi: `POST …/roles/:key/users` với `add: [{ userId, units }]` (thêm có đơn vị trong một lần lưu),
`PUT`/`DELETE …/roles/:key/users/:userId`, `GET`/`PUT …/roles/:key/assignments`, `GET`/`PUT …/roles/:key/everyone`,
`GET …/units`, `GET …/userOptions`, `GET`/`POST`/`PUT`/`DELETE …/roles`.

### Phiên B: ma trận

Việc: đường nối ở trên; dạng Tổng quan và dạng Lưới cùng cho xem và sửa, công tắc và ghi nhớ dạng; DetailDrawer module;
thao tác theo dòng, cột, nhóm chứng từ hay danh mục, phân hệ; Đặt nhanh; Hàng loạt…; Sao chép từ…; lọc; bàn phím; Xem
thay đổi; Hoàn tác và Làm lại; Lưu và báo xung đột; Theo module kèm phần server; Lưới chạm được ở 768–1023px. Ma trận vẽ
tổng quát từ catalog (mục 6); không có giả định về số module hay số thao tác.

File được sửa:

- mới: `client/pages/settings/permissions/matrix/**`;
- `client/pages/settings/permissions/model.ts` (luật ma trận; được thêm, không đổi tên kiểu A đang dùng như `RoleSummary`,
  `RoleDetail`, `Catalog`);
- xoá khi không còn ai import (sau khi A đã chuyển sang `matrix/index.ts`): `matrix-editor.tsx`, `matrix-cells.tsx`,
  `admin-section.tsx`;
- mới: `client/locales/permission-matrix/{en-US,zh-CN,vi-VN}.ts`, cộng một dòng import và một khoá trong mỗi
  `client/locales/{en-US,zh-CN,vi-VN}.ts` (A không sửa các file này);
- server: mới `server/routes/permission-modules.ts`, một dòng đăng ký trong `server/routes/index.ts`; hai hàm mới đặt ở
  một khối riêng cuối lớp `PermissionAdminService` trong `server/permissions/service.ts`; hàm phụ nếu cần trong
  `server/permissions/matrix.ts`;
- test: mới `tests/fixtures/permission-catalog.ts` (catalog giả 50 module như prototype: 6 phân hệ, thao tác 3 tới 13 không
  đều, thao tác riêng có và không rủi ro, nhóm thông tin, đủ ba kiểu phạm vi), `tests/client/permission-matrix.test.tsx`,
  `tests/client/permission-module-access.test.tsx`, `tests/server/permission-module-access.test.ts`, Playwright mới
  `tests/playwright/permission-matrix.spec.ts` (1440, 1024, 768 cảm ứng, 390); sửa hoặc thay
  `tests/client/permission-editor.test.tsx`, `tests/client/permissions-model.test.ts`;
- mới `.agents/rules/permission-matrix.md` và một dòng trong bảng Index của `AGENTS.md`.

Endpoint B thêm (API hiện có thiếu cách đọc và ghi một module trên mọi vai trò; dùng `GET /roles/:key` cho từng vai trò
thì tốn N lần gọi, còn `PUT /roles/:key` đòi gửi cả ma trận):

- `GET /api/erp/permissions/moduleAccess?type=<khoá loại>` hoặc `?resourceType=<loại>&resourceId=<id>` (mục quản trị):
  trả `{ module, roles: [{ key, title, tone, revision, recipientCount, unrestricted, editable, access }] }`, trong đó
  `access` là `TypeAccess` (thao tác, phạm vi, nhóm) cho loại chứng từ và danh mục, hoặc `{ actions }` cho mục quản trị.
  Cần quyền xem vai trò.
- `PUT /api/erp/permissions/moduleAccess` với `{ type | resource, changes: [{ role, expectedRevision, access }] }` (tối
  đa 200 vai trò): một transaction; mỗi vai trò kiểm bảo vệ (`ROLE_PROTECTED`), revision (`409 ROLE_CONFLICT` kèm danh
  sách vai trò lệch) và luật ma trận (`MATRIX_INVALID`); chỉ thay quyền của module đó, giữ mọi quyền khác; mỗi vai trò
  một dòng lịch sử `permission.roleUpdate` có trước và sau của module; báo người giữ vai trò tải lại quyền như lưu ma
  trận. Cần quyền sửa vai trò. Test: chưa đăng nhập 401, thiếu quyền 403, xung đột, luật, quyền khác không đổi, lịch sử.

Dùng nguyên: `GET /catalog`, `GET`/`PUT /roles/:key` (lưu ma trận, đọc vai trò nguồn cho Sao chép từ…), `GET /roles`,
`GET /authorization/permissionSets/options` (mục quản trị).

### Phiên C: áp khuôn cho Người dùng (sau khi A vào main)

Việc: hồ sơ theo khuôn (đầu dính, Trước và Sau đi qua danh sách đang lọc, ‹ về danh sách giữ bộ lọc, tab theo mục 4); tab
Quyền với bảng vai trò và hộp Thêm vai trò có Tại đơn vị; Quyền thực tế bằng `PermissionOverview` của B (nếu B chưa vào
main thì giữ phần cũ và đổi sau). Danh sách Người dùng giữ như hiện nay. Không có thay đổi server: `GET
/api/erp/permissions/users/:userId/effective` đã trả vai trò nguồn cho từng thao tác.

File được sửa: `client/pages/settings/user-admin/**`, `client/pages/settings/users.tsx`, `client/pages/settings/
permissions/person-access.tsx`, nhóm khoá người dùng trong `client/locales/*`, test `tests/client/person-roles.test.tsx`,
`tests/client/account-permissions.test.tsx`, Playwright cho hồ sơ. Tổ chức không thuộc phiên C: làm theo
organization-ui.md.

### Kiểm khi giao

Mỗi phiên chạy kiểm trong phạm vi file của mình (lint file vừa sửa, tsc của gói, test liên quan, lần lượt qua
`flock /tmp/erp2-heavy.lock`), chụp 1440, 1024, 768 và 390, và chạy
`tests/server/authorization-assignment-safety.test.ts` nếu chạm khởi tạo quyền.

## 10. Tham khảo

Đã mở và nhìn ảnh trong phiên ngày 2026-11-24; ảnh ở `storage/ui-workflow/roles/` (tên file trong ngoặc).

| Mẫu                                                                                                         | Lấy gì                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ERPNext local, Role Permissions Manager bằng tài khoản quản trị (`erpnext-admin-rpm`, `-rpm-sales-invoice`) | Chọn một loại tài liệu rồi mỗi vai trò một dòng, cột Cấp độ, quyền là ô tick xếp ba cột trong một ô, "Only If Creator" là phạm vi cá nhân. Lấy: cách xem một module trên mọi vai trò (mục 7), phạm vi là thuộc tính của dòng. Tránh: ô tick không thẳng cột giữa các dòng. |
| ERPNext local, trang vai trò bằng tài khoản quản trị (`erpnext-admin-role-accounts-user`)                   | Vai trò là một bản ghi có tab Người dùng, Tài liệu, Báo cáo; đầu một hàng với nhãn trạng thái và Trước, Sau. Lấy: tab trong chi tiết vai trò, Trước và Sau ở biến thể danh sách rộng.                                                                                      |
| ERPNext, ảnh Role Permissions Manager trong tài liệu Frappe (`ref-frappe-rpm-img-1`)                        | Mỗi dòng một cặp loại tài liệu và vai trò, 15 quyền dạng lưới ô tick. Đối chiếu với bản local ở trên.                                                                                                                                                                      |
| ERPNext local: User, danh sách User, tab Thiết lập (`erpnext-06`, `-11`, `-15`)                             | Đầu bản ghi một hàng 48px, tab ngay dưới, nhóm thu gọn có mũi tên. Lấy: mật độ đầu chi tiết.                                                                                                                                                                               |
| Strapi, tài liệu RBAC (`ref-strapi-img-*`)                                                                  | Ma trận một bảng, hàng tiêu đề có ô bật cả cột; điều kiện từng thao tác ở hộp riêng. Lấy: bật cả cột, chi tiết phụ trong ngăn.                                                                                                                                             |
| Directus, tài liệu Access Control (`ref-directus-img-*`)                                                    | Thao tác là nút chữ nhật nhỏ bật tắt; quyền theo trường mở ở ngăn bên. Lấy: nút bật tắt cho thao tác riêng, DetailDrawer.                                                                                                                                                  |
| HubSpot, hướng dẫn quyền (`ref-hubspot-img-1`)                                                              | Mỗi đối tượng thu gọn còn một câu tóm tắt quyền và phạm vi; nhãn "Critical". Lấy: tầng tóm tắt từng module, dấu rủi ro.                                                                                                                                                    |
| Appsmith, tài liệu Roles (`ref-appsmith-img-3`, `-5`)                                                       | Tab Assignees lọc All, Direct, Via group và nhãn "via …" trên mỗi người. Lấy: một bảng người nhận với nhãn và lọc theo cách nhận.                                                                                                                                          |
| Dribbble: Taskora (`ref-dribbble-shot-1`)                                                                   | Ma trận lớn chia nhóm theo đối tượng, cột thao tác thẳng hàng trong nhóm. Lấy: hàng nhóm và cột thẳng.                                                                                                                                                                     |
| Dribbble: Countant (`ref-dribbble-shot-3`)                                                                  | Ô không áp dụng để trống. Lấy: ô trống khi module không có thao tác.                                                                                                                                                                                                       |
| Dribbble: Med care, Lettria, FractionAcre, AI Chatbot (`ref-dribbble-shot-2`, `-4`, `-5`, `-6`)             | Số trên tab; nhãn cách nhận gọn; phản ví dụ thẻ checkbox dài phải cuộn; ô tìm và nút thêm cùng hàng đầu danh sách.                                                                                                                                                         |
| GitHub Docs, Stripe Docs (`ref-github-img-1`, `ref-stripe-page`)                                            | Danh sách vai trò tối giản với thao tác ở ⋯; mỗi vai trò tóm tắt làm được và không làm được.                                                                                                                                                                               |

Không tải được hoặc không xem được: Mobbin cần đăng nhập; Odoo documentation trả 403; Retool docs trả 404; Metabase, Jira,
Auth0, Clerk, Microsoft Dynamics, Zendesk, NocoBase docs không có ảnh sản phẩm về vai trò. Tài khoản demo ERPNext không
mở được Role, Role Permission Manager, Role Profile, User Permission; ảnh bằng tài khoản quản trị do người điều phối chụp.
