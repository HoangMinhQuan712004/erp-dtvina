# Ngôn ngữ hình ảnh chung

Trạng thái: chủ dự án duyệt hướng ngày 2026-11-21 và bảo viết doc, rồi bảo "làm đi". Bước 1 (token) và bước 2 (thành
phần dùng chung) đã làm ngày 2026-11-21; bước 3 xong ngày 2026-11-21 (đợt A1 và A2); bước 4 và 5 cũng đã làm cùng ngày
(xem mục "Khi làm"). Doc này áp
cho mọi module: Người
dùng, Phân quyền, Tổ chức, Nhật ký, Tìm kiếm, Đánh số và mọi module sau này. Nó không phải bản vá cho riêng trang nào.

## Vì sao giao diện đang nhàm

Chủ dự án nhận xét (2026-11-21) rằng mọi module tới giờ đều "một màu nhìn nhàm chán". Gốc nằm ở theme, không ở từng
trang:

- `client/theme/themes/default.css` đi theo `DESIGN.md`: nền trắng, vùng phụ xám `#f5f5f7`, một màu hành động duy nhất
  là xanh `#0066cc`; `--accent` là `#edf3fa`, gần như trắng. `DESIGN.md` tự gọi mình là "near-invisible UI".
- Ngoài 9 màu trạng thái chứng từ thì không có màu nào khác, mà màu trạng thái chỉ hiện trên badge. Trang nào không có
  chứng từ (Người dùng, Phân quyền, Tổ chức) thì gần như chỉ còn trắng, xám và một chút xanh.
- Thiếu bộ màu chung nên mỗi session tự chế: 6k thêm `--audit-data/export/security/admin`, 6l mượn `--chart-2` và màu
  trạng thái cho ô icon. Cứ đà này mỗi module một kiểu.
- Các session UI trước không xem mẫu tham khảo bên ngoài (session 6i tự ghi điều đó). Từ nay bắt buộc xem ít nhất 5
  mẫu cộng ERPNext trước khi lên kế hoạch một trang.

## Ba lớp màu

| Lớp        | Dùng cho                                                               | Token                              | Hình dạng                                                      |
| ---------- | ---------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------- |
| Hành động  | nút chính, link, focus, ô đang chọn                                    | `--primary`, `--ring`              | nút chữ nhật bo góc 8px (`--radius-control`), không pill       |
| Trạng thái | trạng thái chứng từ, kết quả thành công hay lỗi                        | `--status-*` (giữ nguyên table.md) | badge pill bo tròn hẳn, luôn có chữ                            |
| Nhận diện  | phân hệ, module, đơn vị, vai trò, người, loại chứng từ, loại hành động | `--tone-*` (mới)                   | ô icon vuông bo góc, avatar tròn, chip bo góc vừa (không pill) |

- Màu nhận diện không mang nghĩa tốt hay xấu. Nó chỉ giúp nhận ra nhanh "cái này thuộc nhóm nào", như accent của
  Atlassian.
- Ba lớp phân biệt bằng hình dạng, không chỉ bằng màu. Pill luôn là trạng thái, ô vuông và chip bo góc luôn là nhận
  diện. Vì vậy một chip đơn vị màu teal đứng cạnh badge "Đã đóng" màu teal vẫn không lẫn được.
- Màu không bao giờ là thứ duy nhất mang thông tin: luôn đi kèm chữ hoặc icon.
- Nút không bao giờ là pill (lệnh chủ dự án 2026-11-21: "button hình viên thuốc khá xấu, ngay cả trên mobile"). Mọi
  nút, ô nhập, select, combobox, ô tìm kiếm, toggle và nhóm tab phân đoạn dùng chung một góc `--radius-control` (8px,
  cả hai preset); nút chỉ có icon là hình vuông bo góc. Nút chính bị disable chuyển sang nền xám, chữ xám, không còn
  là màu xanh mờ. Trên màn cảm ứng mọi nút và ô nhập cao tối thiểu 44px, nút icon là ô vuông 44px; chuột giữ mật độ
  desktop.
- Nút và link vẫn chỉ dùng `--primary`. Không có nút màu nhận diện.

## Bảng màu nhận diện

Mười tông, cùng độ sáng để không tông nào lấn tông nào. Mỗi tông có bốn token, cách pha giống màu trạng thái
(table.md mục 4):

- `--tone-<tên>`: màu gốc, dùng cho ô icon đậm và biểu đồ.
- `--tone-<tên>-surface`: nền nhạt, `color-mix(in srgb, var(--tone-<tên>) var(--tone-mix), var(--card))`, với
  `--tone-mix` là 14% ở theme sáng và 22% ở theme tối.
- `--tone-<tên>-foreground`: chữ và icon đặt trên nền nhạt.
- `--tone-<tên>-border`: viền chip khi đặt trên nền đã có màu, pha 30%.

| Tên     | Gốc       | Chữ (sáng) | Chữ (tối) |
| ------- | --------- | ---------- | --------- |
| blue    | `#3b82f6` | `#1e40af`  | `#93c5fd` |
| cyan    | `#06b6d4` | `#155e75`  | `#67e8f9` |
| teal    | `#14b8a6` | `#115e59`  | `#5eead4` |
| green   | `#22c55e` | `#166534`  | `#86efac` |
| lime    | `#84cc16` | `#3f6212`  | `#bef264` |
| amber   | `#f59e0b` | `#92400e`  | `#fcd34d` |
| orange  | `#f97316` | `#9a3412`  | `#fdba74` |
| rose    | `#f43f5e` | `#9f1239`  | `#fda4af` |
| magenta | `#d946ef` | `#86198f`  | `#f0abfc` |
| violet  | `#8b5cf6` | `#5b21b6`  | `#c4b5fd` |
| slate   | `#64748b` | `#334155`  | `#cbd5e1` |

- Bảng trên là màu đã ship trong `client/theme/themes/default.css` và `compact.css`. Chữ trên nền nhạt đạt ít nhất 6:1
  ở cả hai theme (thấp nhất: orange ở theme sáng 6,32:1, rose ở theme tối 6,95:1), kiểm bằng `tests/client/tone-palette.test.ts`; cả
  mười một tông đạt nên không phải chỉnh màu nào. Tông nào sau này không đạt thì chỉnh màu chữ, không hạ ngưỡng.
- Có thêm một tông trung tính `slate` (`--tone-slate`, gốc `#64748b`) cho thứ không thuộc nhóm nào, ví dụ "Hệ thống"
  trong nhật ký. Nó không nằm trong vòng gán tự động.
- `--chart-1` tới `--chart-5` trỏ sang các tông theo thứ tự blue, amber, teal, rose, violet, để biểu đồ cùng giọng màu
  với phần còn lại.
- Bốn token `--audit-*` của 6k đổi thành tên tông: dữ liệu là cyan, xuất là magenta, bảo mật là violet, quản trị là
  lime. Ô icon trong command palette của 6l chuyển sang tông của thứ nó trỏ tới (trang theo tông module, danh mục theo
  tông loại); chứng từ vẫn theo màu trạng thái của nó.

## Gán màu cho từng thứ

Màu phải ổn định: cùng một thứ thì ở trang nào, lần xem nào cũng một màu.

| Thứ                                     | Cách lấy màu                                                                                                                                                                                                               |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phân hệ trên rail, module trong cài đặt | khai báo `tone` trong code cạnh khai báo route hay thẻ cài đặt; hai module cạnh nhau không trùng tông                                                                                                                      |
| Loại chứng từ, danh mục                 | `tone` trong khai báo loại (`defineDocumentType`); không khai báo thì lấy tông phân hệ (`declareSubsystemTone`), không có nữa thì băm từ khoá loại như phía client; hai loại cùng phân hệ khai báo tông riêng để khác nhau |
| Đơn vị                                  | đơn vị cấp 1 có cột `tone` (null thì tính từ mã đơn vị, băm ra một trong mười tông); đơn vị con dùng tông của đơn vị cấp 1 chứa nó; quản trị đổi được ở trang Tổ chức                                                      |
| Vai trò                                 | cột `tone` (null thì băm từ id vai trò); đổi được ở trang Phân quyền                                                                                                                                                       |
| Người (avatar khi không có ảnh)         | băm từ id người dùng, không lưu, không cho chọn                                                                                                                                                                            |
| Loại hành động trong nhật ký            | cố định như mục trên                                                                                                                                                                                                       |

Phân hệ và module hiện có:

| Module                        | Tông                                   | Lý do chọn                                  |
| ----------------------------- | -------------------------------------- | ------------------------------------------- |
| Người dùng                    | blue                                   | gần màu hành động, là trang vào nhiều nhất  |
| Phân quyền                    | violet                                 | khớp tông "bảo mật" của nhật ký             |
| Tổ chức                       | teal                                   | tách hẳn khỏi hai trang cùng nhóm           |
| Nhật ký                       | amber                                  | gợi "theo dõi, lưu vết"                     |
| Đánh số chứng từ              | orange                                 |                                             |
| Quy trình                     | lime                                   | giai đoạn 9; cạnh Đánh số (orange)          |
| App foundation                | slate                                  | trang kỹ thuật, không cần nổi               |
| Database Explorer             | cyan                                   |                                             |
| Việc nền                      | violet                                 | giữa Excel (teal) và Database (cyan)        |
| Hộp thư                       | rose                                   | khớp chấm số chưa đọc                       |
| Thông báo (cài đặt)           | green                                  | chọn ở đợt A2, tách khỏi Hộp thư            |
| Trang chủ                     | green                                  | đợt A1; ở rail, không cạnh module Thông báo |
| Tìm kiếm                      | blue                                   | đợt A1; trang `/search` và "xem tất cả"     |
| Thông báo trình duyệt         | rose                                   | đợt A1; cùng họ thông báo với Hộp thư       |
| Cài đặt hệ thống              | slate                                  | đợt A1; khung chứa, không cần nổi           |
| Tính năng và tiện ích mở rộng | magenta                                | đợt A1; trang của plugin foundation         |
| Bán hàng                      | orange                                 | danh mục, [catalogs.md](catalogs.md)        |
| Kho                           | teal                                   | cạnh Bán hàng (orange)                      |
| Phân hệ nghiệp vụ khác        | chọn khi tạo phân hệ, ghi vào bảng này |                                             |

Trong module Thông báo (2026-11-22, `client/pages/settings/notifications/model.ts`): ba kênh có tông cố định để cột
ma trận, thẻ kênh, bản xem trước và lịch sử cùng một màu: Hộp thư rose (khớp trang Hộp thư), Thông báo đẩy violet,
Email cyan. Thông báo đẩy không dùng rose như trang "Thông báo trình duyệt" vì sẽ trùng cột Hộp thư ngay bên cạnh. Năm
nhóm loại thông báo: Duyệt chứng từ lime (khớp Quy trình), Phân việc orange, Bình luận magenta, Excel teal (khớp module
Excel), Tài khoản blue (khớp Người dùng).

Loại chứng từ và danh mục (đợt A1, bổ sung): server tính tông bằng `DocumentRegistry.toneOf` và trả trong mô tả loại
(`GET /api/documents/:type`) và kết quả `GET /api/search` (nhóm và chứng từ khớp đúng); Ctrl+K, trang Tìm kiếm và
"Gần đây" ở Trang chủ dùng tông đó qua `documentTypeTone(type, tone)`, chỉ băm khi không có. Server đã khai tông cho
hai phân hệ `sales` và `stock` (`server/catalogs/types.ts`); mục trên rail của chúng do phần giao diện thêm.

Cài đặt hệ thống (chủ dự án, 2026-12-11): mỗi nhóm một màu. Trang Cài đặt hệ thống và ô icon ở đầu các trang của nhóm
lấy màu nhóm (Công ty và người dùng green, Chứng từ và in ấn rose, Dùng chung blue, AI violet, Kỹ thuật slate); màu
riêng từng module chỉ còn ở Ctrl+K.

Khai báo ở đâu (đợt A1): route của ứng dụng bọc `navigation` bằng `withTone({ ..., tone })` từ `#lib/module-tone`, nên
thiếu `tone` là lỗi kiểu. Route của plugin (không sửa được) có tông trong `PLUGIN_MODULE_TONES` theo id route; trang không
có `navigation` (Hộp thư, Tìm kiếm, Thông báo trình duyệt) ở `SHELL_PAGE_TONES`. `tests/client/module-tones.test.ts` bắt
mọi mục trên rail và mọi module cài đặt có tông, hai mục cạnh nhau khác tông, và tông khai báo khớp
`SETTINGS_MODULE_TONES` mà đầu trang module của đợt A2 đọc.

- Cột `tone` của đơn vị đã có (2026-11-21, theo lệnh làm lại trang Tổ chức); null thì vẫn băm từ mã. Cột `tone` của vai
  trò cũng đã có (`erpRoleProfiles.tone`, migration `202611212100_role_profile_tone`, bước 5); null thì băm từ id vai
  trò.
- Chữ viết tắt trên avatar: tên Việt gọi theo tên riêng ở cuối, nên ô 24px hiện một chữ là chữ đầu của từ cuối
  ("Nguyễn Văn An" thành "A"); ô từ 32px hiện hai chữ là chữ đầu của từ đầu và từ cuối ("NA"). Tên một từ thì hiện một
  chữ.

## Thành phần dùng chung

Các thành phần này đặt ở `client/components/`, mọi trang dùng lại, không trang nào tự vẽ lại.

- **Ô icon** (`IconTile`): cỡ 24, 32, 40, 48px, góc tăng theo cỡ (24 `rounded-sm`, 32 `rounded-md`, 40 và 48
  `rounded-lg`, để ô 24px không thành hình tròn), nền `surface`, icon màu `foreground`. Biến thể `strong` nền là màu
  `foreground` của tông, icon màu `--card` (trắng ở theme sáng), chỉ dùng cho tối đa một thứ quan trọng nhất trên một
  màn (ví dụ chứng từ khớp đúng số trong Ctrl+K). Không dùng nền màu gốc với icon trắng: sáu tông chỉ đạt 2:1 tới 3:1.
- **Avatar** (`PersonAvatar`): tròn, có ảnh thì hiện ảnh, không có thì nền `surface` của tông người đó và chữ viết tắt.
  Nhóm nhiều người (`AvatarStack`) chồng nhau, quá 4 thì hiện "+N".
- **Chip nhận diện** (`ToneChip`): cho đơn vị và vai trò. Góc khoảng 6px (`rounded-md` của theme là 10px, ở chip cao
  24px nhìn như pill), nền `surface`, chữ `foreground`, có thể kèm icon nhỏ đứng trước. Không bao giờ bo tròn hẳn, vì pill dành cho trạng thái. Nhiều chip trong một ô bảng thì hiện
  chip đầu (đơn vị chính, vai trò đầu tiên) và "+N", di chuột hay chạm vào "+N" thì hiện đủ.
- **Ô số liệu** (`StatTile`): ô icon 32px, nhãn, con số lớn, một dòng phụ (ví dụ "3 người mới tuần này"). Chỉ dùng ở
  trang tổng hợp (Trang chủ, trang đầu Cài đặt hệ thống), 3 tới 4 ô trong một `StatStrip`. Trang thao tác (cài đặt,
  danh sách cần xử lý) không có ô số liệu (2026-11-22, [table.md](table.md) mục "Số liệu trên trang danh sách"): con số
  là trạng thái thì ghi trên dòng, là kiểu hay lọc thì thành một điều kiện của nút "Lọc" (không còn lọc sẵn, chủ
  dự án bỏ 2026-11-22), còn lại bỏ.
- **Đầu trang** (`PageHeader`): ô icon 40px tông module, tiêu đề, một dòng mô tả (không ghi tổng số), nút chính ở bên
  phải; không có dải ô số liệu (prop `stats` đã bỏ, 2026-11-22). Trên điện thoại nút chính thu về một nút icon 44px.
  Ở trang tổng hợp, dải ô số liệu do trang tự đặt: trên điện thoại xếp lưới hai cột (ô lẻ cuối chiếm cả hàng), không
  cuộn ngang (ở 390px dải cuộn ngang cắt ô thứ ba, thứ tư, thấy ở Nhật ký, đợt A2).
  Mô tả dưới tiêu đề hiện đủ ở mọi độ rộng, không cắt bằng dấu "…" (chủ dự án thấy "Hằng ng…" ở Thời hạn lưu trên
  điện thoại, 2026-11-21); mô tả dài thì chuyển phần dài vào `Alert`.
- **Form nhiều dòng cố định** (ví dụ Thời hạn lưu của Nhật ký): không dùng `<table>`. Mỗi dòng là một khối; khi vùng
  nội dung hẹp hơn 48rem (container query, không theo màn hình vì thanh bên chiếm chỗ) mỗi khối là một thẻ: ô icon,
  tên, câu giải thích ở trên, ô chọn và ô nhập rộng hết thẻ ở dưới, dòng phụ như "Sửa lần cuối" chữ nhỏ cuối thẻ. Từ
  48rem các khối xếp thành cột dưới một hàng tiêu đề. Nút Lưu nằm trong thanh lưu cuối form, luôn kèm một câu nói vì
  sao lưu được hay chưa ("Chưa có thay đổi để lưu", "Đã đổi 1 loại, chưa lưu", hoặc lỗi nhập); khi có thay đổi thanh
  này dính đáy màn hình để ngón cái với tới.
- **Lọc** (chip nhẹ, 2026-11-22, [table.md](table.md#chip-nhẹ-và-các-sửa-sau-lượt-thao-tác-thật-2026-11-22-lần-ba)):
  nút "Lọc" viền ngoài, không số. Mỗi điều kiện đang áp là một chip nền `accent`, không viền, không vạch ngăn, không mũi
  tên, cao 28px (vùng chạm 44px dưới ngón tay), bo `rounded-md`, chữ 13px: tên trường màu nhạt, giá trị `font-medium`,
  × nhỏ ở cuối. Rê chuột thì nền đậm một bậc; đang mở hoặc có con trỏ bàn phím thì chip có vòng màu ring. Chip nằm cùng
  hàng với ô tìm và nút "Lọc", hết chỗ thì xuống dòng; từ hai điều kiện có nút "Xoá lọc" chữ nhỏ màu nhạt đi liền sau
  chip cuối. Popover sửa điều kiện: đầu (tên trường, phép so sánh) và chân ("Bỏ điều kiện" chữ muted, "Xong" nút chính)
  luôn thấy, phần giữa cuộn. Chuyển động 150ms (nền, vòng sáng). Khác bản chip đầu cùng ngày (viền như ô nhập, cao
  32px, mũi tên, hàng chip riêng dưới ô tìm, "Xoá lọc" màu chính): làm lại sau lượt thao tác thật, xem table.md.
- **Lịch**: một kiểu cho cả ứng dụng (`date-range-panel.tsx`). Ngày được chọn tô đặc màu chính, dải giữa hai đầu khoảng
  màu chính 10%, hôm nay chỉ có vòng viền màu chính; ô ngày 36px với chuột, 44px dưới ngón tay; khoảng có sẵn là nút chữ
  thường, mục đang chọn nền màu chính 10% chữ màu chính.
- **Trạng thái trống** (`EmptyState`): ô icon 48px tông module, tiêu đề, một câu giải thích, nút chính để tạo cái đầu
  tiên. Khi rỗng vì bộ lọc thì câu giải thích nói rõ đang lọc gì và nút là "Xoá bộ lọc". Không còn kiểu một dòng chữ
  xám giữa trang.
- **Thẻ khối** trong trang chi tiết: viền mảnh đủ bốn cạnh, tiêu đề khối có ô icon 24px. Không viền một cạnh, không
  dùng "·" để ngăn thông tin.

## Mẫu dòng trong bảng

Bảng vẫn theo [table.md](table.md). Doc này chỉ thêm cách trình bày nội dung ô để một dòng mang đủ thông tin:

- **Người**: avatar 32px, tên đậm, email chữ nhỏ màu muted ngay dưới. Các cột còn lại: chip đơn vị (đơn vị chính
  trước), chip vai trò, badge trạng thái tài khoản, lần hoạt động cuối dạng tương đối ("2 giờ trước", di chuột thấy giờ
  đầy đủ).
- **Đơn vị**: ô icon 24px tông đơn vị, tên, mã chữ nhỏ; cột trưởng đơn vị là avatar kèm tên; cột thành viên là
  `AvatarStack` kèm số; cột đơn vị con là số.
- **Vai trò**: ô icon 24px tông vai trò, tên, mô tả một dòng; cột người được gán là `AvatarStack` kèm số; cột phạm vi
  là chip ngắn.
- **Chứng từ**: số chứng từ đậm, ô icon 24px tông loại khi bảng gom nhiều loại (ví dụ trang `/search`), badge trạng
  thái như cũ.

## Áp vào ba module đầu tiên

Phần này là khung. Chi tiết từng trang chờ báo cáo rà soát UX (đang chạy, sẽ ở
`storage/ui-workflow/ux-review-admin/report.md`) rồi mới chốt cùng chủ dự án.

- **Người dùng**: không có ô số liệu (2026-11-22). "Chưa có đơn vị", "Chưa đăng nhập lần nào", "Đã tắt" là giá trị của
  các trường Đơn vị, Đăng nhập, Trạng thái trong nút "Lọc". Dòng theo mẫu người ở trên.
- **Phân quyền**: mỗi vai trò là một thẻ hoặc dòng có ô icon tông riêng và `AvatarStack` người được gán. Không có ô
  số liệu (2026-11-22): "Chưa gán cho ai" là "Số người giữ" bằng 0, "Toàn quyền hệ thống" là
  trường có/không, đều trong nút "Lọc" của danh sách vai trò.
- **Tổ chức**: cây đơn vị có ô icon theo tông đơn vị cấp 1, nên nhìn cây là thấy ngay từng khối. Mỗi nút cây hiện
  trưởng đơn vị (avatar) và số thành viên. Không có ô số liệu (2026-11-22): "Thiếu trưởng", "Đơn vị trống", "Đã lưu trữ" là
  điều kiện của nút "Lọc" (Có trưởng đơn vị, Đơn vị trống, Trạng thái), thêm ở dạng cây hay sơ đồ thì mở dạng bảng.

## Không làm

- Không gradient trang trí, không bóng đổ trên thẻ, nút, ô nhập (giữ `DESIGN.md`).
- Không tô màu nhận diện lên cả nền trang hay nền thanh bên; màu nằm ở ô icon, avatar, chip, ô số liệu và biểu đồ.
- Không dùng màu nhận diện cho nút hay link.
- Không dùng chung một tông cho hai thứ cạnh nhau trên cùng màn khi tránh được.
- Không dùng "·" để ngăn thông tin; không viền một cạnh cho thẻ.
- Không chép giao diện của sản phẩm tham khảo; chỉ học cách họ giải quyết vấn đề.

## Thay đổi so với DESIGN.md

`DESIGN.md` vẫn đúng cho lớp hành động (một màu xanh, nhưng nút là chữ nhật bo góc, không pill), chữ, khoảng cách, viền mảnh và việc không có bóng
đổ. Doc này thay câu "color is either pure white or an off-white parchment" ở chỗ: thêm lớp màu nhận diện trên ô icon,
avatar, chip, ô số liệu và biểu đồ. Khi làm, ghi chú điều này ngay đầu `DESIGN.md` và trong comment đầu
`client/theme/themes/default.css`, `compact.css`, để lần nâng cấp template sau biết đây là thay đổi có chủ ý.

## Mẫu tham khảo

| Nguồn                                                                                                                                                                                                            | Lấy gì                                                                                                                   | Không lấy gì                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| [Atlassian, accent colors](https://atlassian.design/foundations/color/accents) và [iconography](https://atlassian.design/foundations/iconography)                                                                | bộ màu riêng không mang nghĩa, tách khỏi màu trạng thái; mỗi tông đủ token nền, chữ, viền, icon; ô icon trên nền màu     | tên token và số lượng tông của họ                                   |
| [SAP Fiori Horizon](https://www.sap.com/design-system/fiori-design-android/v25-8/foundations/colors/horizon-theme) và [colors](https://www.sap.com/design-system/fiori-design-android/v24-12/foundations/colors) | màu tươi nhưng vẫn đạt WCAG; accent cho avatar, icon và vùng trang trí; không dùng màu tham chiếu trực tiếp mà qua token | giao diện Fiori nói chung                                           |
| Odoo, theo [AdminLTE 2026](https://adminlte.io/blog/admin-dashboard-design/)                                                                                                                                     | ô KPI trên đầu trang; mỗi app một icon màu; kanban nhân viên có avatar                                                   | màn hình chọn app dạng lưới                                         |
| [Untitled UI, team settings](https://untitledui.com/react/components/settings-pages/settings-10) và [shadcnblocks, member cards](https://www.shadcnblocks.com/block/settings-members3)                           | dòng thành viên đầy đủ: avatar có chữ viết tắt, badge vai trò mỗi vai trò một màu, ngày tham gia, trạng thái             | bố cục trang cài đặt của họ                                         |
| [Dribbble, Access Control & Users Role Management](https://dribbble.com/shots/17123429-Access-Control-Users-Role-Management-Admin)                                                                               | vai trò dạng thẻ có màu riêng, bảng quyền mở rộng theo nhóm                                                              | phong cách minh hoạ                                                 |
| [G2, org chart software](https://learn.g2.com/best-org-chart-software)                                                                                                                                           | phần mềm sơ đồ tổ chức tốt cho tô màu từng phòng ban để nhìn ra khối                                                     | sơ đồ dạng tranh thay cho cây quản trị                              |
| [Linear](https://linear.app/blog/how-we-redesigned-the-linear-ui)                                                                                                                                                | theme sinh từ ít giá trị gốc (nền, accent, độ tương phản) thay vì hàng chục biến rời                                     | gần như không màu: hợp công cụ một việc, không hợp ERP nhiều module |
| ERPNext (bản chạy ở `127.0.0.1:8090`)                                                                                                                                                                            | avatar không ảnh có màu tính từ tên; badge trạng thái tô màu; mỗi module một icon                                        | danh sách xám, ô nhiều chữ nhỏ; giao diện của họ nói chung          |
| [Muzli, 50 dashboard 2026](https://muz.li/blog/best-dashboard-design-examples-inspirations-for-2026/)                                                                                                            | xu hướng: rõ ràng nhưng có cá tính, phân cấp bằng cỡ chữ và khoảng trắng                                                 | dashboard nhiều biểu đồ trang trí                                   |

## Khi làm

Thứ tự đề xuất, mỗi bước chỉ làm khi chủ dự án bảo "làm đi":

1. (Đã làm 2026-11-21) Token `--tone-*` trong `default.css` và `compact.css` (cả theme tối), đổi `--audit-*` và
   `--chart-*` sang tông, test tương phản cho mười tông.
2. (Đã làm 2026-11-21) Năm thành phần dùng chung ở trên, có test, và cập nhật `.agents/rules/components.md` để session
   sau dùng lại thay vì tự chế. Mẫu tham khảo và quyết định khi làm: `storage/ui-workflow/visual-language/design.md`.
3. (Đã làm 2026-11-21) Khai báo `tone` cho các module hiện có; Ctrl+K và Nhật ký chuyển sang tông. Đợt A1 làm khai báo
   cạnh route, ô rail tô tông khi đang mở, thẻ Cài đặt hệ thống, Trang chủ, Hộp thư, Tìm kiếm, Ctrl+K và Thông báo
   trình duyệt; xem `storage/ui-workflow/visual-redo-a1/design.md`. (Đợt A2 2026-11-21 đã làm phần trang
   cài đặt: tông theo tên route trong `client/pages/settings/module-tones.ts`, Nhật ký, Database Explorer, Mẫu thông
   báo và các trang đăng nhập; xem `storage/ui-workflow/visual-redo-a2/design.md`.)
4. (Đã làm 2026-11-21) Làm lại ba trang Người dùng, Phân quyền, Tổ chức theo báo cáo rà soát và doc này, mỗi trang qua
   bước xem ít nhất 5 mẫu; xem build-decisions.md "Làm lại Người dùng và Phân quyền" và "Làm lại Tổ chức".
5. (Đã làm 2026-11-21) Migration cột `tone` cho đơn vị và vai trò, cùng chỗ đổi màu trong hai trang đó. Đơn vị: migration
   `202611212000_org_unit_tone`, ô "Màu" trong dialog thêm và sửa đơn vị cấp cao nhất. Vai trò: migration
   `202611212100_role_profile_tone`, ô Màu trong hộp thông tin vai trò (`client/pages/settings/permissions/tone-field.tsx`).

## Đã chốt khi bắt đầu bước 3 (main session, 2026-11-21)

- Rail: ô icon của phân hệ đang mở tô tông của nó; các ô khác giữ xám. Màu xuất hiện ở chỗ người dùng đang đứng, rail
  không thành dải cầu vồng.
- Tông phân hệ nghiệp vụ do người làm hệ thống chọn trong code khi tạo phân hệ, ghi vào bảng ở trên; người dùng không
  tự chọn. Đơn vị và vai trò thì quản trị đổi được (bước 5).
- Trạng thái trống và nút tạo: không lặp nút tạo đã có ở đầu trang. Danh sách rỗng lần đầu có ô icon, tiêu đề, một câu
  giải thích; nút tạo chỉ xuất hiện trong trạng thái trống khi đầu trang không có nút đó. Rỗng vì lọc thì luôn có "Xoá
  bộ lọc".
