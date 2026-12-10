# Thiết kế lại sidebar: mô hình hai tầng

Trạng thái: **đã làm** (2026-11-20). Cách dựng ghi ở `.agents/rules/shell.md`, mục Two-tier navigation. Tài liệu này bổ sung cho `DESIGN.md`. Màu, chữ và bo góc vẫn theo
`DESIGN.md`. Ở đây chỉ chốt cấu trúc, kích thước và hành vi của sidebar.

Từ 2026-12-10, cách chia phân hệ (mười phân hệ thay cho cây route) và bảng con khi rê chuột, chạm hoặc dùng bàn phím
theo [dieu-huong-phan-he.md](dieu-huong-phan-he.md). Khung hai tầng và thanh 56px chỉ biểu tượng ở đây giữ nguyên.
Chỗ nào tài liệu này nói phân hệ có tooltip thì nay là bảng con; Trang chủ, Hộp thư và Tìm kiếm vẫn là tooltip.

## Mục tiêu

- Đổi phân hệ bằng một thanh icon cố định. Sidebar chỉ chứa phân hệ đang mở, nên không dài thành cả cây ERP.
- Mật độ gọn như desk của Frappe/ERPNext đang chạy ở cổng 8090: dòng thấp, khoảng cách đều, ít trang trí.
- Thứ dùng hằng ngày nằm trên cùng. Danh mục, báo cáo và cấu hình được cất vào nhóm gập.

## Tham chiếu: desk Frappe ở cổng 8090 (đo ngày 2026-11-20, khung nhìn 1440×900)

| Phần            | Số đo                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| Thanh icon      | rộng 56px cộng viền phải 1px, nền `#f8f8f8`, đệm 8px trên, 11px hai bên                                             |
| Nút phân hệ     | ô 34×34, bo 8px, các nút cách nhau 38px (khe 4px); icon xám `#7c7c7c`; nút đang mở có nền trắng và viền mảnh        |
| Đầu thanh icon  | logo 32px, rồi Tìm kiếm và Thông báo (ô 28×28, cách nhau 30px), một đường kẻ, rồi danh sách phân hệ; avatar ở đáy   |
| Sidebar phân hệ | rộng 224px, cùng nền xám với thanh icon; vùng trang bên phải màu trắng                                              |
| Đầu sidebar     | cao 40px: tên phân hệ 14px đậm 500 với mũi tên; bấm vào mở menu "All apps", "Chỉnh sửa Thanh bên", "Trợ giúp"       |
| Dòng menu       | cao 28px, các dòng cách nhau 30px (khe 2px), lề trong sidebar 8px; chữ 14px, xám `#525252`; icon 16px               |
| Mục đang chọn   | nền trắng, bo 8px, viền và bóng rất nhẹ, chữ đậm hơn                                                                |
| Nhóm gập        | dòng có icon và mũi tên phải; mục con không có icon, thẳng hàng với chữ của dòng cha, có một đường kẻ dọc dẫn hướng |
| Thứ tự mục      | Trang chủ → Trang tổng quan → chứng từ chính theo trình tự quy trình → nhóm Báo cáo, Mục, POS… → Cấu hình ở cuối    |

Hai điểm ta không chép: chữ dãn dương (`+0.02em`) và bóng dưới mục đang chọn, vì cả hai trái với `DESIGN.md`.

## Cấu trúc

```text
┌──────┬──────────────────┬──────────────────────────────────────┐
│ logo │ Phân hệ 1      ⌄ │  breadcrumb                     (QL) │
│  🔔  │ ▣ Trang chủ      │                                      │
│ ──── │   Tổng quan      │                                      │
│  ⚙   │   Danh mục X     │          nội dung trang              │
│ [⌂]  │   Chứng từ A     │          (card trắng trên            │
│  ▤   │   Chứng từ B     │           nền #f5f5f7)               │
│  ▥   │   Chứng từ C     │                                      │
│  …   │ ▸ Báo cáo        │                                      │
│      │ ▾ Cấu hình       │                                      │
│      │   │ Danh mục Y   │                                      │
│      │   │ Danh mục Z   │                                      │
│      │                  │                                      │
└──────┴──────────────────┴──────────────────────────────────────┘
 56px      224px
```

### Tầng 1: thanh phân hệ

- Trên cùng: ô logo 32×32 bo 8px, nằm trong dải 48px trên cùng. Chưa có logo ERP thì ô nền `--primary` chứa
  chữ cái đầu của tên app (`client.app.title`) màu trắng, đúng kiểu ô chữ "E" của Frappe. Bấm vào thì về Trang chủ chung.
- Nhóm công cụ: Hộp thư có chấm báo chưa đọc, và số việc đang chờ khi có: việc duyệt và việc được giao. Việc duyệt, việc được giao
  và tab Hàng chờ nằm trong Hộp thư ([approval.md](approval.md#giao-diện), [assignment.md](assignment.md#giao-diện)). Nút Tìm kiếm mở bảng lệnh
  (mục [Tìm kiếm chung](#tìm-kiếm-chung)).
- Một đường kẻ mảnh.
- Cài đặt hệ thống (icon bánh răng, chỉ người có quyền mới thấy) đứng đầu danh sách, đúng chỗ Frappe đặt phân hệ
  "Thiết lập"/Cấu hình.
- Danh sách phân hệ, mỗi phân hệ là một icon; rê chuột hoặc focus bằng bàn phím thì hiện tooltip tên.
- Avatar mở menu tài khoản (Theme, Ngôn ngữ, Thông báo trình duyệt, Lịch sử đăng nhập, Đăng xuất) nằm ở góc trên bên phải của header
  trang, không ở thanh icon.

### Tầng 2: sidebar phân hệ

- Đầu sidebar: tên phân hệ đang mở. Phân hệ chưa có hành động phụ thì không có mũi tên.
- Thứ tự mục cố định, như Frappe:
  1. Trang chủ phân hệ: thẻ số liệu và danh sách báo cáo. Đây là chỗ chứa phần nhiều mục, để sidebar luôn ngắn.
  2. Ba đến sáu chứng từ dùng hằng ngày, có icon, xếp theo trình tự quy trình.
  3. Nhóm gập: Báo cáo và các nhóm chuyên đề. Mục con không có icon.
  4. Cấu hình của phân hệ (danh mục ít đổi, thiết lập riêng), luôn ở cuối.
- Mỗi người có quyền khác nhau thì thấy mục khác nhau: mục không có quyền bị ẩn, nhóm rỗng ẩn luôn, phân hệ rỗng
  biến khỏi thanh icon. Như hiện nay, ẩn mục chỉ là trình bày; mỗi trang và API vẫn tự kiểm tra quyền.

## Ánh xạ vào route của NocoBase

Không cần cơ chế khai báo mới. Cây route hiện có đã đủ:

| Tầng giao diện          | Khai báo trong `client/routes.ts`                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| Phân hệ trên thanh icon | nhóm route cấp cao nhất có `navigation` (bắt buộc có `icon`); `navigation.order` quyết định thứ tự |
| Trang chủ phân hệ       | trang đầu tiên trong nhóm (path gốc của phân hệ)                                                   |
| Mục có icon             | trang con trực tiếp có `navigation` và `icon`                                                      |
| Nhóm gập                | nhóm con có `navigation`; các trang trong đó thành mục con, không cần icon                         |
| Cấu hình phân hệ        | nhóm con đặt `navigation.order` lớn nhất, nên luôn nằm cuối                                        |

Trang chủ chung (`/`) và Hộp thư (`/inbox`) không thuộc phân hệ nào. Mở chúng thì ẩn tầng 2, nội dung chiếm hết
bề ngang.

### Cài đặt hệ thống

Đổi theo yêu cầu của chủ dự án (2026-11-21): Cài đặt hệ thống có tầng 2 như một phân hệ. Bản đầu không có tầng 2, vì
skill [settings-navigation](../../.agents/skills/nocobase-app-development/references/settings-navigation.md) của
template cấm sidebar cố định cho phần cài đặt; chủ dự án chọn đi khác quy tắc đó. Những gì skill yêu cầu vẫn giữ: mọi
trang quản trị nằm dưới **một** icon trên thanh phân hệ, và trang chủ dạng lưới thẻ vẫn còn.

- Icon bánh răng đứng đầu danh sách phân hệ. Mở bất kỳ trang cài đặt nào thì hiện tầng 2, tiêu đề "Cài đặt hệ thống".
- Mục đầu là "Tổng quan", mở trang lưới thẻ. Dưới đó mỗi nhóm của trang thẻ (Tài khoản và quyền, Hệ thống…) là một
  nhóm có tiêu đề nhỏ, mỗi module là một mục. Tầng 2 và trang thẻ dựng từ cùng một danh mục đã lọc theo quyền, nên
  luôn khớp nhau: module nào người dùng không được mở thì vắng ở cả hai, nhóm rỗng ẩn luôn.
- Mục được đánh dấu là module chứa trang đang mở, kể cả khi đang ở trang con hay hộp thoại của nó (ví dụ ngăn kéo
  người dùng trong Phân quyền).
- Module nhiều phần vẫn chia tab trong trang, không tách thành mục con trên tầng 2.
- Thu gọn, màn hình hẹp và bàn phím như tầng 2 của phân hệ. Trên điện thoại Cài đặt hệ thống là một dòng của tầng 1,
  chạm vào thì sang tầng 2 của nó (mục [Điện thoại: hai tầng](#điện-thoại-hai-tầng)).
- Mục "Cấu hình" trong từng phân hệ nghiệp vụ là các danh mục nghiệp vụ dùng riêng trong phân hệ đó. Không đưa người
  dùng, phân quyền hay quy trình vào đây; những thứ đó vẫn thuộc Cài đặt hệ thống.

## Kích thước và màu (theo `DESIGN.md`, mật độ theo Frappe)

| Phần             | Đề xuất                                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nền hai tầng     | `--background` (`#f5f5f7`; tối `#161617`), cùng màu nền trang; tầng 2 và vùng trang ngăn nhau bằng viền mảnh `--border`. Card nội dung vẫn trắng                            |
| Thanh icon       | rộng 56px; nút 34×34, bo `{rounded.sm}` 8px, khe 4px; icon 18px màu `--muted-foreground`; rê chuột thì nền `--hover`                                                        |
| Phân hệ đang mở  | nền `--card` (trắng), viền mảnh `--border`, icon `--foreground`; không bóng                                                                                                 |
| Sidebar          | rộng 224px, lề trong 8px                                                                                                                                                    |
| Đầu sidebar      | cao 48px, thẳng hàng với header của trang; tên phân hệ 14px đậm 600, khoảng chữ âm như heading. Header của sidebar không có viền dưới, như Frappe                           |
| Header của trang | hạ từ 64px xuống 48px; bên trái nút thu gọn sidebar và breadcrumb, góc phải là avatar 32px mở menu tài khoản; giữ viền mảnh dưới đáy, nền mờ và dính trên cùng như hiện nay |
| Dải trên cùng    | ô logo của thanh icon, đầu sidebar và header của trang cùng nằm trong một dải cao 48px, nên ba cột thẳng hàng                                                               |
| Dòng menu        | cao 28px, khe 2px, đệm ngang 8px, icon 16px, khoảng icon–chữ 8px; chữ 14px đậm 400, màu `--secondary-foreground` (`#333`); khoảng chữ `-0.224px` (`caption`)                |
| Mục đang chọn    | nền `--card`, bo 8px, viền mảnh `--border`, chữ `--foreground` đậm 600; không xanh, không bóng                                                                              |
| Nhóm gập         | mũi tên phải xoay xuống khi mở; mục con thụt 32px cho thẳng chữ dòng cha; đường kẻ dọc `--border`                                                                           |
| Hai preset       | sidebar giữ cùng mật độ ở Compact và Spacious, vì đây là khung điều hướng chứ không phải nội dung đọc. Chữ thân 17px của Spacious chỉ áp cho trang                          |

Màu xanh `--primary` chỉ dùng cho focus, chấm báo chưa đọc và nền ô logo tạm, đúng nguyên tắc "một màu nhấn cho thứ bấm được"
của `DESIGN.md`.

## Tìm kiếm chung

Trạng thái: đã chốt (chủ dự án, 2026-11-21); đã làm cả server (`GET /api/search`) lẫn giao diện
(Ctrl+K, trang `/search`; giai đoạn 6l, build-decisions.md). Đây là tầng hai của tìm kiếm; tầng một (ô tìm trong từng
danh sách) ở [table.md](table.md#tìm-trong-danh-sách), và tầng hai dùng lại đúng cách so khớp của tầng một: không dấu,
mỗi từ đều phải có, khớp đúng số chứng từ đứng đầu.

### Bảng lệnh

- **Mở:** Ctrl+K (Cmd+K trên Mac) ở bất kỳ trang nào, hoặc nút Tìm kiếm trên thanh icon. Trên điện thoại, nút Tìm
  kiếm ở header mở bảng lệnh toàn màn hình.
- **Khi chưa gõ gì:** hiện các chứng từ đã mở gần đây và các trang đã vào gần đây, mỗi nhóm tối đa 5 mục. Danh sách
  này lưu trong trình duyệt theo từng người dùng, chỉ để đi nhanh. Mở một mục vẫn kiểm quyền như bình thường.
- **Khi gõ:** các nhóm hiện theo thứ tự sau, nhóm nào không có mục thì không hiện.
  1. **Mở chứng từ:** chữ gõ trùng đúng một số chứng từ mà người dùng xem được thì có dòng mở thẳng chứng từ đó.
  2. **Trang:** các trang có trong menu mà người dùng được vào, khớp theo tên, không dấu.
  3. **Tạo mới:** "Tạo …" cho các loại chứng từ người dùng được tạo.
  4. **Chứng từ và danh mục:** tối đa 8 kết quả tốt nhất, lấy từ các loại người dùng được xem. Mỗi dòng có số, tên,
     loại và trạng thái.
  5. **Tìm trong danh sách đang mở:** khi đang ở trang danh sách, có dòng "Tìm '…' trong <tên danh sách>". Dòng này
     điền `q` vào ô tìm của danh sách đó.
  6. **Xem tất cả kết quả:** dòng cuối, mở trang kết quả tìm kiếm.
- **Thời điểm tìm:** tìm chứng từ khi đã gõ từ 2 ký tự và ngừng gõ 200ms; trang và mục "Tạo …" lọc ngay trên máy.
  Đang tải thì nhóm Chứng từ hiện dòng chờ, các nhóm khác vẫn dùng được.
- **Bàn phím:** mũi tên lên xuống để chọn, Enter để mở, Esc để đóng. Focus trở về chỗ cũ khi đóng.
- **Thành phần:** primitive `command` của shadcn/ui, thêm bằng CLI.

### Trang kết quả tìm kiếm

- Đường dẫn `/search?q=…&type=…`, nên tải lại hay gửi link vẫn giữ kết quả.
- Ô tìm ở đầu trang, rồi các tab: "Tất cả" và một tab cho mỗi loại có kết quả, kèm số kết quả (đếm tối đa đến 1.000).
- Tab "Tất cả": kết quả gom theo loại, mỗi nhóm 5 dòng, có nút "Xem thêm" chuyển sang tab của loại đó.
- Tab của một loại: bảng `DataTable` có phân trang, với các cột số, tên, trạng thái, ngày. Có nút "Mở trong danh
  sách" đưa sang danh sách của loại đó với `q` điền sẵn, để lọc và xuất tiếp.
- Chữ khớp được in đậm trong kết quả, không đổi màu.
- Không có kết quả: nói rõ không tìm thấy gì cho chữ đã gõ, và gợi ý kiểm lại chính tả hoặc gõ ít từ hơn.

### Quyền và hiệu năng

- Tìm trên từng loại chứng từ qua đúng đường đọc của danh sách, nên phạm vi dữ liệu và nhóm thông tin bị ẩn đã được
  áp sẵn. Không dựng một bảng chỉ mục tìm kiếm chung, vì bảng đó phải tự tính lại quyền và dễ làm lộ dữ liệu.
- Server có một endpoint tìm kiếm chung. Endpoint chỉ chạy trên các loại mà người dùng được xem và loại đó cho phép
  tìm kiếm chung (mặc định có). Mỗi loại tối đa 5 kết quả. Trên Postgres các loại chạy song song, trên SQLite chạy lần
  lượt. Mỗi loại có giới hạn thời gian; loại nào quá giờ thì bị bỏ qua, và nhóm của nó ghi là chưa tải xong, kèm link
  sang danh sách của loại đó.
- Mỗi lần tìm dùng cột `searchText` có index ở tầng một, không quét bảng.

## Điện thoại: hai tầng

Trạng thái: **đã làm** (2026-11-21, theo lệnh chủ dự án: "thanh trên và giao diện điện thoại rất khó chịu; sau này 10
phân hệ, mỗi phân hệ 5 module, tìm và cuộn sẽ rất lâu; tách thành hai tầng như laptop"). Cách dựng ghi ở
`.agents/rules/shell.md`, mục Phone navigation. Áp dưới 768px; máy tính bảng (768–1279px) vẫn là thanh icon cộng ngăn
kéo của phân hệ, desktop không đổi.

Trước đây nút ở header mở một ngăn kéo phẳng: Trang chủ, Hộp thư, rồi mọi module của Cài đặt hệ thống, và mỗi phân hệ
nghiệp vụ sau này sẽ đổ hết trang vào cùng danh sách đó. Với 10 phân hệ × 5 trang là hơn 60 dòng phải cuộn.

### Header

```text
┌──────────────────────────────────────────────┐
│ [▣⌄]  ←  Cài đặt hệ thống           🔍   (SA) │
│          Người dùng                           │
└──────────────────────────────────────────────┘
```

- Nút điều hướng ở góc trái, 44px: ô icon 32px của phân hệ đang đứng, đúng icon và tông của nó, cạnh một mũi tên xuống.
  Nhìn là biết đang ở phân hệ nào và biết chạm vào thì mở ra. Ngoài mọi phân hệ (Trang chủ, Hộp thư, Tìm kiếm…) ô là
  icon menu màu slate, để ô nhà kèm mũi tên không bị hiểu là "về trang chủ".
- Có thư chưa đọc thì ô có một chấm xanh, vì điện thoại không có thanh icon để hiện chấm của Hộp thư.
- Cột tiêu đề: dòng nhỏ tên phân hệ ở trên, tên trang ở dưới. Trang sâu hơn vẫn có mũi tên về trang cha như cũ, nằm
  thành một cột riêng 44px bên trái cột tiêu đề, nên header vẫn cao 48px.
- Bên phải giữ nút Tìm kiếm (mở bảng lệnh toàn màn hình) và avatar.

### Tầng 1: danh sách phân hệ

- Đầu ngăn kéo: chữ "Điều hướng" và nút đóng 44px. Không còn ô logo, nên không còn tooltip "Về trang chủ" bật lên.
- Trang chủ và Hộp thư (kèm số chưa đọc, quá 99 thì "99+") là link.
- Dưới tiêu đề nhỏ "Phân hệ": Cài đặt hệ thống trước, rồi các phân hệ theo thứ tự của thanh icon. Mỗi dòng cao 44px, có ô
  icon 32px theo tông của phân hệ và mũi tên phải. Chạm vào thì sang tầng 2, trang chưa đổi.
- Phân hệ chứa trang đang mở được đánh dấu như mục đang chọn của tầng 2 (ô trắng, viền mảnh, chữ đậm).
- Danh sách này luôn có màu cho từng dòng, khác thanh icon desktop chỉ tô ô đang mở: ở đây mỗi dòng có nhãn chữ và màu
  giúp nhận ra phân hệ nhanh hơn, theo yêu cầu của chủ dự án.
- Mười phân hệ cộng Trang chủ, Hộp thư và Cài đặt là 13 dòng, khoảng 660px, vừa một màn iPhone 13 không phải cuộn.

### Tầng 2: trang của một phân hệ

- Hàng đầu: nút "‹ Phân hệ" (quay lại tầng 1, có chữ để không phải đoán) và nút đóng.
- Dưới đó là ô icon và tên phân hệ, chữ 17px đậm.
- Danh sách là đúng danh sách tầng 2 trên desktop: "Trang chủ" của phân hệ trước, rồi các trang và nhóm gập; Cài đặt hệ
  thống có "Tổng quan" và các nhóm có tiêu đề. Trang đang mở được đánh dấu.

### Hành vi

- Mở ngăn kéo khi đang ở một trang thuộc phân hệ thì vào thẳng tầng 2 của phân hệ đó, trang hiện tại được đánh dấu. Ngoài
  mọi phân hệ thì mở tầng 1. Lần mở nào cũng tính lại từ trang đang đứng, không nhớ chỗ đã duyệt lần trước.
- Vào tầng 2 thì focus sang nút quay lại; quay lại thì focus về dòng phân hệ vừa rời. Tầng 2 trượt vào 150ms, tắt khi
  người dùng chọn giảm chuyển động.
- Chọn một trang thì đổi trang và đóng ngăn kéo. Esc đóng hẳn. Trang đổi dưới ngăn kéo (nút back của trình duyệt) cũng
  đóng nó. Kéo cửa sổ rộng quá 768px thì ngăn kéo đóng.
- Chỉ dùng cây điều hướng đã lọc quyền của shell: trang không được mở thì không có dòng, phân hệ rỗng không có dòng.
  Quyền đổi khi ngăn kéo đang mở mà phân hệ đang xem biến mất thì về tầng 1.

### Tham khảo đã xem

- Desk của Frappe trên điện thoại (đọc code): tiêu đề trang là nút mở một tấm từ đáy, hàng ô phân hệ cuộn ngang ở trên,
  danh sách trang của phân hệ ở dưới, chạm ô thì đổi danh sách tại chỗ. Lấy ý "đổi phân hệ không chuyển trang" và dòng
  cao cho ngón tay. Không lấy hàng ô cuộn ngang: 10 phân hệ trên 390px chỉ thấy khoảng 5, phần còn lại phải vuốt mới thấy.
- Odoo (burger menu trên điện thoại): ngăn kéo chỉ chứa mục của ứng dụng đang mở, chia nhóm bằng tiêu đề.
- Power Apps / Dynamics 365: ba cấp ứng dụng, khu vực, trang; thanh điều hướng chỉ liệt kê trang của khu vực đang mở và
  ghi tên khu vực hiện tại.
- Shopify Polaris Navigation: ở màn nhỏ chạm mục cha thì mở mục con chứ không chuyển trang; chạm mục lá thì đóng.
- iOS Settings: drill-in, nút quay lại có chữ ở góc trái, tiêu đề tầng hiện tại, dòng có ô icon màu và mũi tên phải.
- Material navigation drawer: ngăn kéo modal ở màn hẹp, nhóm bằng tiêu đề nhỏ. Mục đang chọn ở đây là hình chữ nhật bo
  góc, không phải viên thuốc.

## Chuông thông báo (2026-11-22)

Chủ dự án yêu cầu một cái chuông ở góc phải đầu trang để nhận thông báo. Chuông nằm bên trái ảnh đại diện, có mặt ở mọi
cỡ màn hình; ô Hộp thư trên thanh phân hệ vẫn giữ.

- Trên chuông là số tin chưa đọc trong một viên tròn màu hồng của Hộp thư, quá 9 thì ghi "9+"; đọc hết thì không có số.
  Tên đọc cho trình đọc màn hình: "Thông báo, N chưa đọc".
- Bấm chuông mở một bảng rộng tối đa 24rem (trên điện thoại gần bằng chiều ngang màn hình): đầu bảng có tiêu đề, số chưa
  đọc và nút "Đọc hết"; giữa là 8 tin mới nhất, tin chưa đọc chữ đậm, nền hồng nhạt và chấm hồng bên trái; cuối bảng là
  "Mở hộp thư". Danh sách chỉ tải khi mở bảng, nên chuông đóng không tốn thêm yêu cầu nào ngoài số chưa đọc vốn có.
- Bấm một tin thì mở đúng tin đó trong Hộp thư (`/inbox?item=`), nơi hiện đầy đủ, có nút xử lý và đánh dấu đã đọc.
- Chưa có tin: một ô chuông hồng, "Chưa có thông báo nào" và một câu nói sẽ có gì ở đây.
- Số chưa đọc và danh sách cập nhật ngay khi có tin mới, qua kênh realtime mà Hộp thư đang dùng.

Tham khảo cách đặt chuông và bảng tin ở các sản phẩm quen thuộc: GitHub (chấm báo trên chuông, bấm vào là tới hộp
thư), Linear (tin chưa đọc đậm hơn, mở tin là tới trang của nó), Jira (bảng thả xuống có "đánh dấu đã đọc hết" ở đầu),
Vercel (bảng gọn, liên kết "xem tất cả" ở chân), Slack (số đếm trên biểu tượng, quá ngưỡng thì rút gọn) và ERPNext (chuông
ở thanh trên cùng, cạnh ảnh đại diện). Thiết kế ở đây là của mình: màu, kích thước và cách đánh dấu theo hệ màu sẵn có.

Mã: `client/layouts/components/notification-bell.tsx`, gắn qua `HeaderActions`; test `tests/client/notification-bell.test.tsx`.

## Trạng thái

- **Thu gọn:** chỉ ẩn tầng 2; thanh icon luôn còn. Nút thu gọn ở đầu header (chỉ hiện khi có phân hệ đang mở) và
  tay nắm ở mép sidebar. Không có phím tắt: template chặn Ctrl+B vì đó là phím in đậm của trình soạn thảo. Trình
  duyệt nhớ lựa chọn này.
- **Màn hình hẹp** (dưới `md`): không có thanh icon; hai tầng nằm trong một ngăn kéo có nhãn chữ, xem mục
  [Điện thoại: hai tầng](#điện-thoại-hai-tầng).
- **Bàn phím:** Tab đi từ thanh icon sang sidebar rồi vào trang. Mũi tên lên xuống trong mỗi tầng. Focus là viền
  xanh 2px, như các nút khác.
- **Đang tải hoặc từ chối quyền:** giữ khung sidebar, chỉ phần nội dung hiện trạng thái. Đây là hành vi hiện tại
  của `AppLayout`.

## Ngoài phạm vi lần này

- Người dùng tự sửa sidebar ("Chỉnh sửa Thanh bên" của Frappe).
- Màn hình lưới "All apps": app chỉ có một ứng dụng nên không cần.
- Ghim mục yêu thích.

## Đã chốt

- Mô hình hai tầng và mật độ theo Frappe: nút phân hệ 34px cách nhau 4px, dòng menu 28px cách nhau 2px.
- Các phần liên quan đổi theo cho khớp: header trang 48px; đầu sidebar 48px thẳng hàng với header; avatar ở góc
  trên bên phải header; logo là ô chữ cái đầu trên nền `--primary` cho đến khi có logo ERP.
- Cài đặt hệ thống đứng đầu danh sách phân hệ như "Thiết lập" của Frappe, không xuống đáy thanh icon.
- Tài liệu chỉ bàn khung thiết kế, không phụ thuộc danh sách phân hệ. Tên phân hệ, danh mục và chứng từ trong sơ đồ chỉ là chỗ
  giữ chỗ.
- Tìm kiếm chung (2026-11-21): bảng lệnh Ctrl+K và trang kết quả `/search` theo mục "Tìm kiếm chung"; đã làm ở giai đoạn 6l. Chủ dự
  án chốt luôn các điểm agent đề xuất thêm khi viết: danh sách gần đây lưu trong trình duyệt theo từng người dùng, mỗi
  loại chứng từ có giới hạn thời gian và nhóm quá giờ ghi là chưa tải xong, 200ms và tối thiểu 2 ký tự trong bảng lệnh,
  tối đa 8 kết quả trong bảng lệnh và 5 kết quả mỗi loại.
- Cài đặt hệ thống có tầng 2 (chủ dự án, 2026-11-21): "Tổng quan" mở trang thẻ, rồi các nhóm và module của trang thẻ.
  Đi khác skill settings-navigation của template ở đúng một điểm là có sidebar cho phần cài đặt.
- Điện thoại hai tầng (chủ dự án, 2026-11-21): ngăn kéo có tầng 1 là danh sách phân hệ, tầng 2 là trang của một phân
  hệ; nút điều hướng ở header hiện ô icon theo tông của phân hệ đang đứng. Mục [Điện thoại: hai tầng](#điện-thoại-hai-tầng).
