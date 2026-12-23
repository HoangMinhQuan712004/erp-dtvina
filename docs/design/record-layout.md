# Màn một bản ghi: đầu trang, dòng thông tin, thân gọn, cột thuộc tính (2026-12-05)

> **Phạm vi (chủ dự án 2026-12-22):** tệp này đúng cho bản đủ và màn kế toán. Dự án đóng `fullEntry` vẽ màn nhập và màn xem của Bán hàng, Mua hàng, Kho, Tài sản, Sản xuất theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md). Bình luận, Nhật ký và việc không có thẻ Tệp đính kèm áp cho mọi bản ghi của cả hai bản: [`.agents/rules/record-page.md`](../../.agents/rules/record-page.md).

Trạng thái: **thiết kế chốt để dựng ngay** (người điều phối được chủ dự án giao quyền duyệt). Mỗi chỗ chọn đúng một cách. Luật rút gọn nằm ở [`.agents/rules/record-layout.md`](../../.agents/rules/record-layout.md); tài liệu này là phần chi tiết, đo đạc, ánh xạ trường và kế hoạch dựng.

Bản phác: [`mockups/record-layout.html`](mockups/record-layout.html). Ảnh: `storage/ui-workflow/record-layout/` (`new-<biến thể>-<bề rộng>.png`, ảnh đặt cạnh hiện trạng `so-<biến thể>-<bề rộng>.png`, `font-compare.png`).

Tham số URL của bản phác (thêm `&theme=dark` cho nền tối; bề rộng lấy từ cửa sổ 1780, 1440, 1024, 390):

| `?v=` | Màn | Dữ liệu thật (staging, chỉ đọc) |
| --- | --- | --- |
| `hdb-draft` | hoá đơn bán nháp đang soạn | HDB-2026-01030 |
| `hdb-paid` | hoá đơn bán đã duyệt, trả một phần | HDB-2026-00003 |
| `hdm-00003` | hoá đơn mua đã duyệt, trả một phần, quá hạn | HDM-2026-00003 (ca chủ dự án chê "lặp thông tin") |
| `pkt` | phiếu kế toán đã duyệt, khung chi tiết dòng mở | PKT-2026-00383 |
| `pay` | chứng từ thanh toán | PT-2026-00002 |
| `item` | danh mục Mặt hàng | SMOKE-001 |
| `list` | danh sách Hoá đơn bán (bảng danh sách) | 12 dòng thật |
| `ledger` | Sổ cái chi tiết (bảng báo cáo) | tài khoản 111 |

## 1. Đã đọc gì, đã mở gì

Mẫu của chủ dự án: hai màn một đơn mua của một app khác (`owner-ref-po.png`, `owner-ref-po2.png`); màn bị chê: hoá đơn bán nháp (`owner-two-columns.png`, `owner-hdb-01030.png`) và hoá đơn mua HDM-2026-00003 (`owner-hdm-00003.png`). Mã và luật đã đọc: `document-form/` (DocumentFrame, DocGrid, DocLines, DocTotals, DocBalance, DocFold, DocMeta/DocView, DocBar, doc-line-details), `record-page/`, `components.md` (khung chứng từ, các lần chê 11-24, 11-25, 12-05), `line-details.md`, `record-side.md`, `table.md`.

Hiện trạng đã chụp trên staging (1780 và 1440, một phần 1024 và 390) vào `storage/ui-workflow/record-layout/so-*.png` (nửa trái): hoá đơn bán nháp và đã duyệt, hoá đơn mua, phiếu kế toán, chứng từ thanh toán, Mặt hàng, danh sách Hoá đơn bán, Sổ cái. Người dùng (`lvthong`) đã chụp, chưa đưa vào bản phác (xem mục 6, "Danh mục, người dùng, vai trò, đơn vị").

Nguồn tham khảo ngoài, đã mở thật:

- **Odoo demo, đơn mua P00019**: lấy ô nhập không khung (chỉ hiện gạch dưới khi rê và focus), tổng căn phải ở cuối bảng, hàng thông tin hai cột nhãn và giá trị; không lấy phần chatter chiếm nửa màn.
- **ERPNext cục bộ (cổng 8090), hoá đơn bán ACC-SINV-2026-00383**: làm tham chiếu trường và quy tắc, không làm tham chiếu giao diện (ô nhập to, nhóm gập, cột phải chỉ có Chỉ định, Tệp, Thẻ, Chia sẻ). Đã đọc `depends_on` và `allow_on_submit` của `purchase_invoice.json` và `sales_invoice.json` (mục 5).
- **GitHub, trang pull request**: cột phải là danh sách thuộc tính (Reviewers, Assignees, Labels, Projects, Milestone), mỗi nhóm một tiêu đề nhỏ đậm, "None yet" một dòng xám khi trống, thanh tiến độ mảnh ở Milestone; không thẻ, không khung.
- Không mở được: Invoice Ninja demo (danh sách rỗng, bấm dòng quá thời gian), Twenty, Linear, Stripe, Attio, HubSpot (đòi đăng nhập), Akaunting demo (không phân giải tên miền).

## 2. Chữ và màu (đo, không đoán)

### Phương pháp

Đo bằng cách đọc điểm ảnh của `owner-ref-po2.png` (1581 px) và `owner-ref-po.png`: đo chiều cao nét của chữ in hoa và chữ số trong khung chữ nhật chọn tay (`ink` > ngưỡng), quy ra cỡ chữ bằng chiều cao chữ hoa của Inter (0,727 em). **Tỉ lệ ảnh**: ảnh của chủ dự án không ở 100%. Đo cùng cách trên chính màn erp2 chủ dự án chụp (`owner-hdb-01030.png`, chữ số dòng 13 px, mã 22 px, tổng 22 px) và trên ảnh chụp 1:1 của tôi (10, 18, 18 px; chữ 14 px và mã 24 px) cho tỉ lệ 1,22 đến 1,3; dùng **1,27**. Sai số ±1 px.

### Phông: giữ Inter, không đổi gói

Dựng cùng chuỗi chữ của mẫu ("Công ty TNHH Giấy Hải Phát", "DMH-261029-5G3X", "Còn nợ 1.391.040 đ") bằng Inter, Be Vietnam Pro, Plus Jakarta Sans, Manrope, Lexend, Roboto, Noto Sans, Open Sans, Nunito Sans, DM Sans và system-ui. Cận cảnh (`font-compare.png`): chữ `y` đuôi thẳng, `G` có mấu, số `1` có cờ, `a` hai tầng, dấu tiếng Việt đặt thấp khớp **Inter** từng nét; các phông còn lại khác ở `y`, `G` hoặc độ rộng. **Phông của mẫu chính là Inter, app đã dùng `@fontsource-variable/inter`.** Vậy khác biệt chủ dự án thấy nằm ở cỡ, độ đậm, màu và khoảng cách, không ở phông. Không thêm gói phông. (Chưa so trục `opsz`; bước dựng đầu thử `@fontsource-variable/inter/opsz.css` trên một màn, giữ nếu chữ tiêu đề rõ hơn.)

### Thang cỡ chữ (px CSS, Inter)

| Bậc | Cỡ / đậm | Dùng cho | Đo trên mẫu |
| --- | --- | --- | --- |
| 12 | 12 / 500 | tiêu đề cột bảng, tiêu đề nhóm cột phải, số đếm tab, chip, dòng nhỏ ("quá 170 ngày", bằng chữ) | chữ hoa tiêu đề cột 11 px ảnh |
| 13 | 13 / 400 và 500 | ô bảng, hàng của cột phải (nhãn xám 400, giá trị 500) | chữ số ô 12 px ảnh |
| 14 | 14 / 500 | tab, nút, nhãn trong dòng thông tin, tiêu đề mục ("Dòng hàng") | chữ M của tab 12 px ảnh |
| 15 | 15 / 400 xám và 500 đen | dòng mục đích (xám), giá trị trong dòng thông tin | chữ T 14 px ảnh |
| 16 | 16 / 700 | dòng tổng đậm ("Tổng cộng", "Còn nợ") | chữ số tổng 14 px ảnh |
| 20 | 20 / 700, `letter-spacing -0,01em` | mã chứng từ | chữ số mã 19 px ảnh |

Hiện trạng erp2: mã 24, nhãn 12 trên giá trị 14, tổng 24, ô bảng 14. **Thay bằng thang trên** vì mẫu có độ tương phản giữa các bậc rõ hơn (mã 20 bậc trên 15 bậc trên 13) mà tổng thể nhỏ hơn, nên nhìn được nhiều hơn một lượt. Dưới con trỏ thô (chạm) cỡ không đổi nhưng ô và nút lên 44 px.

Khoảng cách đo: hàng bảng 32 px (ảnh 41), hàng tiêu đề 30 px (38); đệm trái phải ô 10 px; hàng cột phải 28 px; khoảng giữa các nhóm cột phải 18 px; dòng thông tin cách nhau 28 px ngang và 8 px dọc.

### Màu: mẫu dùng bảng slate; ánh xạ vào token có sẵn

Lấy mẫu điểm ảnh (hex đọc trực tiếp):

| Vai trò | Mẫu đo | Token hiện tại (sáng) | Đổi thành (sáng) |
| --- | --- | --- | --- |
| chữ chính (mã, giá trị, ô bảng, tab đang chọn, gạch chân tab) | `#0f172a` | `--foreground #1d1d1f` | `#0f172a` |
| chữ phụ (nhãn, mục đích, tiêu đề cột và nhóm, tab chưa chọn) | `#64748b` | `--muted-foreground #6e6e73` | `#64748b` |
| nền hàng tiêu đề | `#f8fafc` | `--muted #f5f5f7` | `--muted #f1f5f9`; nền tiêu đề bảng `#f8fafc` (token mới `--table-head`) |
| khung ngoài bảng, đường dưới tiêu đề, đường ngăn cột phải | `#e2e8f0` | `--border rgb(0 0 0 / 8%)` | `#e2e8f0` |
| đường kẻ dọc giữa cột bảng, nền số đếm tab | `#f1f5f9` | đường dọc dùng `--border` (đậm hơn) | token mới `--table-column-line #f1f5f9` |
| liên kết | `#1d4ed8` | `--primary #0066cc` | `--primary #1d4ed8` (nút chính và liên kết cùng màu; nền nút chữ trắng đạt 6,7:1) |
| chip xanh lá (nền, chữ) | `#dcfce7`, `#15803d` | `--status-completed` trộn 18%, chữ `#166534` | giữ: trộn 18% cho `#d7f5e1`, gần như trùng |
| chip vàng cam | `#fef3c7`, `#b45309` | `--status-pay-noted` | giữ |
| chip tím (mã sản xuất) | `#ede9fe` | `--tone-violet-surface` | giữ |
| thanh đầy / thiếu / quá hạn | `#22c55e` / `#f97316` / chữ đỏ `#b91c1c` | `--tone-green`, `--tone-orange`, `--destructive` | token mới `--bar-ok`, `--bar-partial`, `--bar-late` trỏ vào ba màu này |

Màu trạng thái vẫn tươi và mỗi trạng thái một màu (luật cũ giữ); chỉ thêm **chấm tròn 6 px cùng màu gốc** trước chữ chip. Tối: dựng cùng thang slate (`--background #0b1120`, `--card #0f172a`, `--foreground #f1f5f9`, `--muted-foreground #94a3b8`, `--border #263247`, `--primary #60a5fa`), suy ra từ thang sáng, không đo trên mẫu (mẫu chỉ có bản sáng); `tests/client/tone-palette.test.ts` (6:1 cho chữ trên nền tone) phải xanh sau khi đổi. Đổi giá trị token trong `client/theme/themes/default.css` và `compact.css`, không tô riêng một màn.

## 3. Bảng (áp mọi bảng của app, giữ nguyên chức năng)

Chủ dự án: mẫu chỉ để bổ sung và làm đẹp; **không bỏ hay đổi hành vi nào của `DataTable`** (cấu hình cột ẩn/hiện/thứ tự/độ rộng, sắp xếp, lọc, thanh công cụ, chọn nhiều, phân trang, xuất Excel, dính tiêu đề, cây, nhóm, đo bề rộng theo nội dung, cột số không cắt chữ số). Chỉ đổi phần nhìn, từng chỗ ghi "hiện tại / mẫu / chọn":

| Chỗ | Hiện tại | Mẫu (đo) | Chọn và vì sao |
| --- | --- | --- | --- |
| Cao hàng dữ liệu | 40 px (một dòng) | 32 px | **32 px** cho con trỏ chính xác; 44 px khi chạm. Nhìn được nhiều dòng hơn, đúng ý "bao quát". Dòng bọc chữ cao theo nội dung. |
| Cao hàng tiêu đề | ~30 px, nền xám đậm | 30 px, nền `#f8fafc` | **30 px**, nền `--table-head`. |
| Chữ tiêu đề | 14 / 500 xám | 12 / 500 `#64748b`, viết thường | **12 / 500**, không in hoa (đã đúng chiều). |
| Chữ ô | 14 | 13 | **13**, số tabular, căn phải (giữ). |
| Đệm ô | 12 | 10 | **10 px**. |
| Đường kẻ dọc | có, `--border` đậm | `#f1f5f9`, mảnh | **giữ đường dọc** (luật 11-28), đổi màu sang `--table-column-line` mảnh hơn: vẫn nhìn rõ cột mà không "lưới". |
| Khung ngoài, đường ngang | `--border` 8% | `#e2e8f0`, bo 8 px | **`#e2e8f0`, bo 8 px**. Đường ngang dưới mỗi dòng giữ. |
| Mũi tên mở dòng | nút ⌄ hoặc cuối hàng | ▸ trước tên dòng | **▸ trước tên** cho bảng có chi tiết dòng ([line-details.md](../../.agents/rules/line-details.md)); nút `PanelRightOpen` cuối hàng khi soạn giữ. |
| Ô trạng thái có chữ màu | số 0 hiện "0" | "Đủ" xanh khi bằng 0, số thiếu màu cam/đỏ | **Chọn mẫu** cho cột dẫn xuất (Còn nợ, Còn thiếu); xem luật 7. Cột đo lường thuần (tổng tiền) vẫn là số. |
| Cắt tên | `…` ở độ rộng đủ (luật cũ: xuống dòng) | mẫu cắt "Giấy Xuất khẩu ..." (lỗi) | **giữ luật erp2**: xuống dòng tối đa 3, tooltip có đủ chữ. |
| Kích thước "650 × 860 mm", cột đơn vị | | chữ thường căn trái | **giữ**: đơn vị chữ thường, căn trái, không bao giờ xuống dòng (luật 24). |
| Chip lọc có chấm và số trên bảng | không có | có | chỉ khi có trạng thái dòng thật và từ 6 dòng (luật 8). **Chưa màn nào của erp2 đủ điều kiện**; component làm sau khi có loại chứng từ cần. |

Giữ nguyên: thanh công cụ và tiêu đề dính, đo bề rộng theo nội dung, cột số không cắt chữ số, cấu hình cột, cây. Bảng danh sách và bảng báo cáo đã gần mẫu (xem `so-list-1440.png`, `so-ledger-1440.png`): thay đổi chỉ là hàng thấp hơn (32), màu slate, chip có chấm, "Quá hạn N ngày" ngay cạnh chip trạng thái, "Đủ" ở Còn nợ bằng 0. Chip "Quá hạn" chữ đỏ rời trong danh sách đổi thành "Quá hạn 214 ngày" (luật 13).

## 4. Bên trái

**Đầu trang** (luật 1 đến 4): mã 20 đậm, chip mỗi chiều trạng thái một chip có chấm, dòng mục đích xám 15, dòng thông tin, nút chính ở đầu. Khác hiện trạng: nhãn nhỏ "Hoá đơn mua" vẫn nằm trên mã; `‹ ›` và `⋯` và `✕` giữ nguyên; ở dưới 640 px `‹ ›` và nút "mở rộng" ẩn (đã vậy ở 390), nút chính chiếm cả hàng dưới tiêu đề, cao 44 px.

**Hai chiều trạng thái**: hoá đơn có (a) tình trạng thanh toán (Chưa trả, Trả một phần, Đã trả, Trả hàng) và (b) khi nháp là "Nháp". Chip "Quá hạn" **bỏ khỏi đầu trang**: "quá 170 ngày" đã ở dòng Hạn thanh toán (luật 13), giữ cả hai là nói một sự thật hai lần. Loại chứng từ phụ (Phiếu thanh lý tài sản, Thu tiền) là chip xám không chấm cạnh trạng thái (không phải chiều trạng thái, nên không chấm).

**Dòng thông tin** (luật 3): chỉ chứa *ai, khi nào, tham chiếu nào*: đối tác (tên là liên kết xanh, MST chữ nhỏ xám ngay sau, địa chỉ sang cột phải nhóm "Liên hệ"), ngày hạch toán (kèm giờ chỉ khi `set_posting_time`), số và ngày chứng từ đối tác (hoá đơn mua) hoặc số và ngày đơn đặt hàng khách (hoá đơn bán), "Trả cho HDB-…" khi là trả hàng, tiền tệ chỉ khi khác tiền tệ công ty (khi soạn luôn có). Chip cho bản ghi của loại khác phục vụ nó (dự án nếu có giá trị). Hạn thanh toán không nằm ở đây mà ở cột phải (một chỗ).

**Soạn** (một cách, vì sao). Mẫu thứ ba của chủ dự án (`owner-ref-entry.png`, bảng lập đơn mua từ yêu cầu, "thiết kế chỗ lúc nhập liệu tôi cũng ưng") là chuẩn: nền trang xám rất nhạt (`--table-head`), bảng và thẻ trắng bo góc; **ô nhập có khung mảnh 1 px `--input`, nền trắng, cùng một chiều cao 32 px (44 px khi chạm) và căn giữa dọc theo hàng**; số căn phải trong ô, định dạng chấm nghìn như chỗ khác ("1.221", không "1221"); nhãn trường ở trên, 13/500, dấu sao đỏ; dòng gợi ý mờ dưới ô khi suy ra được từ dữ liệu ("Hôm nay", "Yêu cầu sớm nhất cần 29/11/2026"); ô tính ra chưa có giá trị ghi chữ mờ "Chưa tính", không phải 0 hay trống; nút cuối hàng mờ và nhỏ. **Thay bằng** (trước đó tôi chọn "không khung tới khi rê"): mẫu này cho thấy chủ dự án thích ô có khung mảnh đồng chiều cao, còn thứ chủ dự án chê ở màn cũ là ô *to* và *lệch hàng*, không phải khung. Ô viền đứt chỉ còn ở hai chỗ: hàng sửa tại chỗ của cột phải khi trống (luật 15) và trường `allow_on_submit` còn trống của chứng từ đã duyệt. Đầu một bản nháp là hàng trường (nhãn trên, ô khung), không còn là dòng thông tin; xem lại thì lại là dòng thông tin (bố cục đổi khi bấm Sửa, như chính mẫu: form nhập và màn xem khác nhau). Bảng dòng: hàng đang chọn khung bốn cạnh primary nền `--accent`; nút hàng chỉ hiện khi rê/chọn, luôn hiện khi chạm.

**Ô tên dòng khi soạn (chốt, sửa `line-details.md`)**: dòng *đã chọn* mặt hàng thì ô tên là **chữ** (tối đa 3 dòng, không cắt; bấm vào để đổi mặt hàng, rê hiện viền) và dưới nó được phép có chip xám nhỏ nêu thứ định danh dòng (mã yêu cầu nguồn, thông số); các ô khác căn giữa hàng nên không lệch. Dòng *mới* còn trống là **ô chọn** (khung, mũi tên) và không có gì dưới nó. Lý do: mẫu cho thấy thông tin phụ dưới tên chỉ xấu khi nằm dưới một ô chọn và đẩy ô đó lệch hàng; dưới chữ thì không. Nhóm mặt hàng và các chữ chỉ đọc khác vẫn ở khung chi tiết dòng, không thành chip. Đơn vị chỉ có một lựa chọn là chữ thường ("thùng"), nhiều lựa chọn mới là ô chọn của app; không dùng ô chọn của trình duyệt (một kiểu ô chọn duy nhất).

**Tab có số** (luật 5): `Dòng hàng 1 | Thanh toán 1 | Bút toán 3 | Nhật ký 2`. Số 0 làm mờ cả nhãn lẫn số (còn bấm được). Tab chỉ có khi có nội dung hoặc khi đang soạn (tab Khấu trừ, Thuế của chứng từ thanh toán ẩn ở màn xem khi bằng 0). "Chi tiết" không còn là tên tab: tab đầu là nội dung chính (Dòng hàng, Dòng bút toán, Phân bổ, Bảng giá).

**Nhóm gập cũ** đổi thành gì:

| Cũ (DocFold, khối to có viền) | Mới |
| --- | --- |
| Thuế và phí (mẫu thuế, "Cách tính thuế và phí", bảng dòng thuế, bảng thuế theo mặt hàng) | một dòng ở nhóm "Tiền" của cột phải: "▸ Thuế GTGT 10%  2.635.000", bấm mở ra phép tính (cơ sở × thuế suất theo từng dòng hàng). Khi soạn: nhóm "Thuế và phí" ở cột phải chứa mẫu thuế, loại thuế, và bảng dòng thuế (loại, tài khoản, thuế suất) ở dưới bảng dòng hàng; số tiền thuế tính ra chỉ ở nhóm Tiền |
| Điều khoản và tiền trả trước | nhóm "Điều khoản" của cột phải; bảng lịch thanh toán (từ 2 đợt) và bảng trả trước ở tab "Thanh toán" |
| Kế toán | nhóm "Kế toán" của cột phải, mỗi trường một hàng; trường sửa được sau duyệt mà còn trống là hộp viền đứt (luật 15) |
| Thông tin thêm | nhóm "Khác" (bảng giá, nhóm đối tác, công ty); liên hệ và địa chỉ thành nhóm "Liên hệ" |
| In ấn | nhóm "In ấn" đóng sẵn, một dòng tóm tắt "0 trong 6 đã nhập", ▸ mở |

Một nhóm đóng chỉ là dòng tiêu đề nhỏ xám có "▸ mở"; mở khi có giá trị hoặc lỗi. Ở màn xem nhóm không có gì thì không vẽ.

## 4c. Nhóm gập, tệp, bình luận, giao việc: một cách cho mọi module (chủ dự án 2026-12-06)

Chủ dự án chê hai thứ trên HDB-2026-01030 nháp (`owner-folds.png`, `owner-folds2.png` trong phiên điều phối). Một là chồng năm thẻ gập to dưới bảng dòng: Thuế và phí, Điều khoản và tiền trả trước, Kế toán, Thông tin thêm, In ấn và điều khoản. Trường bắt buộc "Bảng giá *" còn nằm khuất trong thẻ gập "Thông tin thêm". Hai là tệp đính kèm, bình luận và "Được giao": chứng từ đặt chúng ở cuối thân trái, danh mục đặt ở cột phải, và chỗ nào cũng xấu.

**Đã tham khảo.** Hai ảnh mẫu của chủ dự án (DMH-261029-*): không có thẻ gập nào; tab có số "Mặt hàng 1, Đợt giao 1, Thanh toán 0, Chứng từ 0, Lịch sử 5", nên tệp là một tab; cột phải có các nhóm "Tiền, Điều khoản, Người". Các mẫu sau nhớ từ sản phẩm, không mở lại ảnh, nên kiểm lại khi dựng bản phác:
- Attio: tab "Activity, Notes, Tasks, Files" có số.
- Linear và GitHub: thuộc tính ở cột phải, người được giao là một hàng thuộc tính.
- Odoo: tệp và tin nhắn gom một chỗ có số.
- ERPNext: Assigned To, Attachments, Tags ở thanh bên; bình luận cùng dòng thời gian ở cuối form.

Điểm chung của các mẫu: người được giao là thuộc tính; tệp và trao đổi là nội dung có số đếm, có chỗ riêng, không chen giữa các trường.

**Chốt (người điều phối duyệt, theo quyền chủ dự án giao 2026-12-05):**

1. **Không còn thẻ gập to ở thân trái, ở mọi module.** Thân trái chỉ còn nội dung chính của tab: bảng dòng. Khi soạn, thêm mục gọn "Thuế và phí" ngay dưới bảng dòng hàng: tiêu đề 14/600 không khung, bảng dòng thuế, và "+ Thêm dòng thuế". Mục này chỉ hiện khi có dòng thuế hoặc khi đang soạn. Các trường còn lại về cột thuộc tính theo bảng ở mục 4: Điều khoản, Kế toán, Khác, Liên hệ, In ấn.
2. **Khi soạn, cột thuộc tính là nơi nhập.** Mỗi hàng là nhãn bên trái, ô nhập gọn bên phải, cao 32px. Ô trống có trường bắt buộc thì hiện viền đứt và dấu sao đỏ. Nhóm không gập, trừ "In ấn": nhóm này đóng sẵn với một dòng tóm tắt, và tự mở khi có giá trị hoặc lỗi. **Trường bắt buộc không bao giờ nằm trong chỗ bị gập.** Lỗi lưu cuộn tới và tô đúng hàng đó.
3. **Bình luận và Nhật ký là hai tab có số, ở mọi module:**
   - Thứ tự tab: tab nội dung chính, các tab nghiệp vụ, Chứng từ N, Bình luận N, Nhật ký N.
   - Số 0 thì làm mờ tab, nhưng vẫn bấm được.
   - Không có tab hay khối Tệp đính kèm. Ảnh, video và tệp gửi trong bình luận.
   - Tab Bình luận: cũ ở trên, mới ở dưới, mở ra ở cuối, cuộn lên thì tải thêm; ô viết sát đáy; nhắc tên bằng @, trả lời, sửa và xoá câu của mình. Chi tiết ở [`.agents/rules/record-page.md`](../../.agents/rules/record-page.md).
   - Mở từ thông báo nhắc tên hay trả lời (`?comment=`) thì tự mở tab Bình luận và tô bình luận đó.
   - Không có khối bình luận ở cuối thân trái hoặc cuối cột phải. Nhật ký là tab riêng (luật Nhật ký 2026-11-24).
4. **Được giao là hàng của nhóm "Người"** ở cuối cột thuộc tính: Người tạo, Người sửa cuối, Được giao (tên người kèm ảnh nhỏ, "+ Giao" một dòng). Nhóm này cùng chỗ ở chứng từ, danh mục, người dùng, vai trò, đơn vị.
5. **Dưới 64rem** cột thuộc tính xuống dưới thân, cùng thứ tự nhóm, không thành thẻ. Tab Bình luận và Nhật ký giữ nguyên; dải tab cuộn ngang được.
6. **Áp một lần ở chỗ dùng chung** (`record-page.tsx`, `record-side.tsx`, `document-form.tsx` và `DocFold`, `catalogs/record-drawer.tsx`), không sửa từng màn. `DocFold` chỉ còn là nhóm đóng của cột thuộc tính. Làm ở đợt 2 (thành phần khung), cùng `PropertyColumn` và `CountTabs`.

## 5. Bên phải: cột thuộc tính

Luật 10 đến 16. Cột rộng 20rem, ngăn bằng một đường dọc `#e2e8f0`, cuộn riêng (đợt khác đang làm cuộn hai cột). Thứ tự nhóm cố định: **Tiền, Thanh toán (hoặc Phân bổ, Công nợ), Điều khoản, Kế toán, [Thuế và phí, Xoá số lẻ, Giữ lại, In ấn: đóng], Khác, Liên hệ, Người.** (Bình luận là tab, Được giao nằm trong nhóm Người. Xem mục 4c.) Hai nhóm đầu là "tóm tắt": ở bề hẹp chúng lên trên các tab.

- **Dòng tổng đậm thay thế `DocTotals` và `DocBalance`**: không nền `--accent`, không khối xanh "Cân". "Tổng cộng 55.770.000 đ" cỡ 16 đậm. "Còn nợ" cùng kiểu. "Bằng chữ" là dòng 12 xám căn trái cuối nhóm Tiền.
- **Tiến độ là thanh 4 px dưới hàng của nó**, màu theo mức: cam khi còn thiếu, xanh khi đủ, đỏ khi quá hạn. Hoá đơn có một chiều ("Đã thanh toán"); chứng từ thanh toán có "Đã phân bổ"; **hai chiều nào của cùng một loại vẽ cùng cách** (mẫu có thanh "Hàng đã về" mà "Đã chi" không có: lỗi cần tránh).
- **Khi hai số bằng nhau thì gộp**: Phân bổ đủ là thanh đầy và chữ xanh "Đủ", không in lại 2.000.000 lần thứ hai (mẫu in 1.391.040 năm lần).
- **Hạn thanh toán** đỏ kèm số ngày quá ("18/06/2026", dòng nhỏ "quá 170 ngày"); hạn từng đợt: ô khung mảnh một hàng riêng ("Đợt 1  nhận 29/10  hạn 25/12/2026") khi có từ hai đợt.
- **Khoá**: điều khoản đã chốt hiện ổ khoá và "đã duyệt" cạnh giá trị.
- **Chữ dài căn trái dưới nhãn** (luật 16): tự động khi giá trị dài hơn khoảng 26 ký tự ("6321 Giá vốn hàng bán (chi tiết)", địa chỉ).
- **Ô sửa tại chỗ**: giá trị có sẵn = chữ, khung khi rê; trống = hộp viền đứt. Công tắc tắt ở màn xem chỉ vẽ khi trường `allow_on_submit` (nhỏ 30×18 px, cùng hàng với nhãn); công tắc không `allow_on_submit` và tắt không vẽ (luật 18).
- **Khung chi tiết dòng** ([line-details.md](../../.agents/rules/line-details.md)): khi một dòng mở, cột phải chỉ còn *một dòng tổng nhỏ ghim ở đầu* ("Tổng 10.000.000 đ") rồi khung chi tiết dòng ngay dưới; các nhóm khác ẩn tới khi đóng khung bằng ✕ hay Esc. Thay cho luật cũ "khung dưới khối tổng": cột phải bây giờ dài, đặt khung sau các nhóm là ngoài tầm mắt. Tổng vẫn luôn trong tầm nhìn (luật 6 cũ giữ).
- ~~**Được giao, Tệp, Bình luận** là ba nhóm cuối cột phải~~ (thay ngày 2026-12-06 bằng mục 4c) với tiêu đề nhỏ và hành động "＋" một dòng, cho cả chứng từ lẫn danh mục (hiện chứng từ đặt chúng cuối thân trái, danh mục ở cột phải: thống nhất về cột phải). Ô bình luận một dòng khi chưa dùng. Mẫu không có ba nhóm này; erp2 giữ vì đã có và ERPNext có Chỉ định/Tệp/Bình luận.

## 6. Mỗi thông tin một lần

### Luật chung (đề xuất thêm cách kiểm)

1. Mỗi sự thật một khoá (`data-fact="grand-total"`); trên một màn khoá không xuất hiện hai lần. Hai thứ bằng nhau được nói một lần ("Đủ", thanh đầy, "Chưa trả gì").
2. Một số *tổng hợp* chỉ ở cột phải; bảng dòng chỉ có số của chính dòng. Bảng dòng thuế khi soạn không có cột tiền thuế (tiền thuế ở nhóm Tiền).
3. Trường có `depends_on` không thoả thì không vẽ.
4. Trường trống, chỉ đọc, không vẽ ở màn xem.
5. Hai dòng nói gần một ý là một dòng.

**Kiểm tự động** (đợt dựng 7): thêm `data-fact` vào các hàng của cột phải, dòng thông tin và tab; test `tests/client/each-fact-once.test.tsx` dựng từng màn bằng `page-harness` với dữ liệu thật (HDM-2026-00003 và các fixture hiện có) và khẳng định (a) mỗi `data-fact` một lần, (b) mọi chuỗi số từ 5 ký tự trong `[data-slot=doc-pane]` xuất hiện tối đa một lần, trừ một danh sách cho phép có lý do ghi trong test (số của dòng hàng bằng tiền hàng khi chỉ có một dòng). Chạy thêm trong khảo sát trình duyệt `storage/ui-workflow/record-layout/` như `line-edit-sweep`.

### Bản kiểm kê HDM-2026-00003 (ca chủ dự án chê)

Hiện trạng lặp (đếm trên `owner-hdm-00003.png`): thuế 5 lần (mẫu thuế, câu "Cách tính", bảng dòng thuế, bảng theo từng mặt hàng, dòng cột phải); tiền hàng 50.700.000 bốn lần; tổng 55.770.000 hai lần (cột phải và "Tổng: 55.770.000" ở dòng thuế); "Đã trả 0" ở đầu trang cạnh "Đã thanh toán 1.000.000"; bốn ô sửa sau duyệt trống thành ô to; công tắc Số dư đầu kỳ.

| Sự thật | Chỗ DUY NHẤT | Ghi chú |
| --- | --- | --- |
| tên và MST nhà cung cấp | dòng thông tin | địa chỉ ở nhóm Liên hệ |
| số, ngày hoá đơn NCC, ngày hạch toán | dòng thông tin | |
| diễn giải "quá hạn" | dòng mục đích | `remarks` không lặp ở nhóm Kế toán |
| tình trạng thanh toán | chip đầu trang | bỏ chip "Quá hạn" |
| mặt hàng, số lượng, đơn giá, thành tiền dòng | bảng dòng hàng | |
| tiền hàng 50.700.000 | hàng "Tiền hàng" nhóm Tiền | khác với cột "Thành tiền": số của dòng, khi chỉ một dòng được phép trùng (danh sách cho phép) |
| thuế 5.070.000, mẫu thuế, cách tính, từng mặt hàng | một hàng "▸ Thuế GTGT được khấu trừ 10%", mở ra phép tính | bỏ 4 chỗ còn lại; bảng dòng thuế chỉ khi soạn |
| tổng 55.770.000 | dòng tổng đậm nhóm Tiền | bỏ "Tổng: 55.770.000" ở dòng thuế |
| đã thanh toán 1.000.000 | hàng + thanh đầu 2% (cam) | |
| còn nợ 54.770.000 | dòng đậm nhóm Thanh toán | |
| hạn 18/06/2026 | hàng Hạn thanh toán, đỏ "quá 170 ngày" | |
| `paid_amount` "Đã trả 0" | **không vẽ** | `depends_on: is_paid` ( `purchase_invoice.json`); chỉ có khi bật "Đã trả ngay" |
| mẫu điều khoản thanh toán | hàng "Mẫu điều khoản" | `payment_terms_template` còn vì `!is_paid && !is_return` |
| Bộ phận (`cost_center`), Dự án (`project`), Số dư đầu kỳ (`is_opening`) | nhóm Kế toán: "Chính", hộp viền đứt, công tắc nhỏ | cả ba `allow_on_submit: 1` |
| `cash_bank_account`, `write_off_account` | **không vẽ** | `cash_bank_account` chỉ có nghĩa khi `is_paid`; `write_off_account` khi `write_off_amount ≠ 0` (`depends_on` trong json) |

Bằng chứng ERPNext (đọc json trên bản local): `purchase_invoice.paid_amount depends_on is_paid`; `payments_section depends_on is_paid || advances`; `payment_terms_template/payment_schedule depends_on !is_paid && !is_return`; `rounding_adjustment, rounded_total depends_on !disable_rounded_total`; `release_date, hold_comment depends_on on_hold`; `return_against depends_on return_against`; `write_off_account/write_off_cost_center depends_on write_off_amount != 0`; `only_include_allocated_payments depends_on allocate_advances_automatically`; `get_advances depends_on !allocate_advances_automatically`. `allow_on_submit` ở hoá đơn mua: `title, cost_center, cash_bank_account, write_off_account, letter_head, group_same_items, select_print_heading, is_opening, project`; ở hoá đơn bán: `project, cost_center, po_no, po_date, additional_discount_account, write_off_account, letter_head, group_same_items, select_print_heading, cash_bank_account`.

### Ánh xạ trường: hoá đơn bán và mua (theo `invoices/places.ts`)

| Nhóm của `places.ts` | Trường | Về đâu |
| --- | --- | --- |
| `head` | `customer`/`supplier`, `customerName`, `taxId` | dòng thông tin (một ô: tên, MST nhỏ) |
| | `isReturn`, `isDebitNote`, `isImport` | chip loại cạnh trạng thái (chỉ khi bật; khi soạn là công tắc ở hàng "Loại" của nhóm Kế toán... xem Đề xuất sửa luật 1) |
| | `postingDate`, `postingTime`, `setPostingTime` | dòng thông tin; giờ khi `setPostingTime` |
| | `dueDate` | nhóm Điều khoản (soạn) / hàng Hạn thanh toán (xem) |
| | `billNo`, `billDate` (mua) | dòng thông tin |
| | `currency`, `conversionRate` | tiền tệ ở dòng thông tin khi khác công ty hoặc soạn; tỉ giá nhóm Tiền khi khác tiền tệ công ty |
| | `returnAgainst` | dòng thông tin ("Trả cho …", `depends_on` có giá trị) |
| | `addressDisplay`, `billingAddressDisplay` | nhóm Liên hệ |
| | `updateOutstandingForSelf` | nhóm Kế toán, chỉ khi `isReturn && returnAgainst` |
| `paid` (mua) | `isPaid` | công tắc "Đã trả ngay" ở nhóm Thanh toán khi soạn; khi bật: `modeOfPayment`, `cashBankAccount`, `clearanceDate`, `paidAmount` thành các hàng ngay dưới (chỉ khi bật) |
| `more` | `company`, `companyAddressDisplay`, `companyTaxId` | nhóm Khác (trống thì không vẽ) |
| | `poNo`, `poDate` | dòng thông tin (bán) |
| | `contactDisplay`, `contactMobile`, `contactEmail`, `territory`, `customerGroup`/`supplierGroup` | nhóm Liên hệ và Khác |
| | `sellingPriceList`/`buyingPriceList` | nhóm Khác |
| `print` | `letterHead`, `selectPrintHeading`, `language`, `groupSameItems`, `tcName`, `terms` | nhóm In ấn đóng; `terms` là chữ dài căn trái |
| `accounting` | `costCenter`, `debitTo`/`creditTo`, `isOpening`, `againstIncomeAccount`/`againstExpenseAccount`, `useCompanyRoundoffCostCenter` | nhóm Kế toán |
| | `remarks` | **dòng mục đích đầu trang** (không lặp) |
| `hold` (mua) | `onHold`, `releaseDate`, `holdComment` | nhóm Giữ lại đóng sẵn; hai trường sau chỉ khi `onHold` |
| `lines` | `items`, `totalQty` | tab Dòng hàng; `totalQty` là hàng chân bảng chỉ khi nhiều dòng |
| `totals` | `total`, `netTotal`, `totalTaxesAndCharges`, `taxesAndChargesAdded/Deducted` | "Tiền hàng" và hàng thuế gộp (chỉ khi khác tổng) |
| | `applyDiscountOn`, `additionalDiscountPercentage`, `discountAmount`, `additionalDiscountAccount`, `isCashOrNonTradeDiscount` | nhóm Tiền, hàng "Chiết khấu thêm" (soạn: hai ô nhỏ; xem: chỉ khi ≠ 0) |
| | `grandTotal`, `roundingAdjustment`, `roundedTotal`, `disableRoundedTotal` | dòng tổng đậm; làm tròn chỉ khi `!disableRoundedTotal` và khác 0; công tắc khi soạn |
| | `inWords` | dòng "Bằng chữ" |
| | `totalAdvance` | hàng "Đã trả trước" trong Thanh toán, khi > 0 |
| | `outstandingAmount` | dòng "Còn nợ" đậm (chỉ khi đã duyệt; khi 0 là thanh đầy và "Đủ") |
| `taxes` | `taxCategory`, `taxesAndCharges` | nhóm Thuế và phí (soạn) |
| | `taxes` | bảng dòng thuế khi soạn; khi xem là hàng thuế gộp mở được |
| | `otherChargesCalculation`, `itemWiseTaxDetails` | **phần mở ra của hàng thuế** (một nơi duy nhất) |
| `writeOff` (mua) | `writeOffAmount`, `writeOffAccount`, `writeOffCostCenter` | nhóm Xoá số lẻ đóng sẵn; hai trường sau khi số ≠ 0 |
| `terms` | `paymentTermsTemplate` | nhóm Điều khoản |
| | `paymentSchedule`, `advances` | tab Thanh toán |
| | `allocateAdvancesAutomatically`, `ignoreDefaultPaymentTermsTemplate`, `onlyIncludeAllocatedPayments` | nhóm Điều khoản (công tắc khi soạn; hai trường sau theo `depends_on`) |
| `status` | `status` | chip đầu trang |

### Phiếu kế toán

`voucherType` chip xám cạnh trạng thái; `userRemark` ("Diễn giải") là dòng mục đích; `postingDate`, `title`, `payTo` ("Trả cho / Nhận từ", chỉ khi có) dòng thông tin; các dòng bút toán tab đầu (Tài khoản, Nợ, Có; Đối tượng chỉ khi có dòng nào có; Đối ứng, tham chiếu, trung tâm chi phí, ghi chú dòng ở khung chi tiết dòng, một đến ba chữ thì thành dòng phụ); tổng và cân là nhóm Tiền: "Tổng 10.000.000 đ" đậm, chip nhỏ "Cân" xanh có dấu ✓; **lệch**: số lệch đỏ và hàng "Nợ nhiều hơn Có 500.000", nút phụ "Thêm dòng cân 500.000" ngay dưới (cùng chức năng cũ) — không tô cả khối. Đa tiền tệ, séc, tham chiếu (`multiCurrency`, `chequeNo`, `chequeDate`, `referenceNo`, ...) nhóm Kế toán. Khi xây lại phải sửa lỗi hiện trạng ở dòng phụ: in khoá thô `accounting.journalEntry.options.referenceType.asset` và UUID (vi phạm luật 26 cũ: chữ người dùng qua khoá locale, không bao giờ in mã thô).

### Chứng từ thanh toán và công nợ đầu kỳ

`paymentType` chip xám; `party`/`partyName`/`partyType` một ô "Đối tượng" ở dòng thông tin (`partyName` không lặp); `postingDate`, `modeOfPayment` ở dòng thông tin; `remarks` dòng mục đích. Nhóm Tiền: `paidAmount`/`receivedAmount` ("Số tiền thu") đậm, bằng chữ (`inWords`); tỉ giá khi khác tiền tệ. Nhóm Phân bổ: `totalAllocatedAmount` + thanh, `unallocatedAmount` ("Đủ" khi 0 thì màu xanh, đỏ nếu khác), `differenceAmount` chỉ khi ≠ 0. Nhóm Tài khoản: `paidFrom`, `paidTo`, tài khoản ngân hàng, `costCenter`, `chequeNo`/`chequeDate`, `bank`, `bankAccountNo`. `references` tab Phân bổ; `deductions` tab Khấu trừ; `taxes`, các mẫu thuế tab Thuế (ẩn khi xem và trống). Công nợ đầu kỳ (Công nợ đầu kỳ, `opening/page.tsx`) dùng cùng khung: dòng thông tin (đối tượng loại, ngày), bảng tạo, kết quả; chi tiết dòng ở cột phải như các chứng từ.

### Danh mục, người dùng, vai trò, đơn vị

Danh mục (31 loại theo `CATALOG_CONFIGS`): dòng thông tin chứa các trường ngắn chính của loại (mặt hàng: Loại, Nhóm hàng, Đơn vị tính; công tắc bật thành chip "Được bán", "Được mua", tắt không vẽ); khi soạn chính các ô đó là ô không khung/ô viền đứt trong dòng thông tin; bảng con (`LinesEditor`/`LinesReadingTable`) là tab có số ("Bảng giá 0"); trường dài hoặc nhiều (từ 6 trường còn lại) là danh sách "nhãn trái, giá trị phải" trong tab đầu chứ không đặt thành lưới lớn. Mặt hàng: `Có trong bảng giá 0` không còn là hàng cột phải mà là số của tab "Bảng giá" (một nơi); cột phải còn Người phụ trách, Được giao. **Người dùng**: dòng thông tin (Tên đăng nhập, Email, Email đã xác minh, Đăng nhập gần nhất); chip "Đang hoạt động" ở đầu; thẻ "Trạng thái tài khoản" thành hàng "Trạng thái" cùng lý do ("Đã dùng nên chỉ tắt được…") là chữ xám căn trái dưới nhãn; Mã tài khoản hàng nhỏ ở nhóm Khác; tab giữ số đếm đã có (Đơn vị 0, Phiên và đăng nhập 0). **Vai trò, đơn vị, thẻ tài sản, các màn chỉ xem** (danh sách ở mục 8): cùng khung; đơn vị có tab Tổng quan/Đơn vị con/Tiếp nhận... có số; vai trò có tab Quyền (lưới ma trận giữ nguyên, ngoài phạm vi thiết kế này).

## 7. Điện thoại 390 và máy tính bảng 768/1024

Dưới 64rem của ngăn (kể cả 1024 vì ngăn còn ~970): một cột. Đầu trang, dòng thông tin xếp lưới hai cột nhãn/giá trị (tên đối tác chiếm hai cột). Hai nhóm tóm tắt (Tiền, Thanh toán) **ở trên các tab**, thành mục "Tóm tắt"; dưới tab là nội dung tab; các nhóm còn lại của cột phải thành tab cuối **"Thông tin"** (tab cuộn ngang, có viền mờ ở mép). Không đặt cột phải xuống dưới nội dung vì người đọc chỉ lướt qua; không dựng tab riêng cho từng nhóm. `DocBar` dưới 64rem chỉ giữ nút (tổng đã nằm ở mục Tóm tắt, nên bar không in lại; dùng `id="doc-totals"` như `DocBalance` cũ). Bảng dòng dưới 700 px là thẻ mỗi dòng (nhãn nhỏ trên giá trị, hai cột khi có bốn số). Khung chi tiết dòng: tấm kéo (luật cũ giữ). Nút và ô 44 px; ô đã điền có nền `--muted` nhạt. 768: giữ một cột, nút chính nằm cùng hàng với tiêu đề (chỉ ≤ 639 px nút chiếm cả hàng).

## 8. Luật cũ bị thay (người điều phối đã duyệt) và luật giữ

**Thay bằng**, kèm lý do:

| Luật cũ | Thay bằng | Lý do |
| --- | --- | --- |
| `DocTotals` khối nền `--accent`, số 24 px (components.md, khung chứng từ, "Khối tổng") | dòng tổng đậm 16 px ở nhóm Tiền, không nền, không khung | mẫu; khối to là thẻ trong cột |
| `DocBalance` khối xanh "Cân", khối đỏ khi lệch (rule 21) | dòng tổng + chip "Cân" nhỏ; lệch: số đỏ và hàng "Nợ nhiều hơn Có" | cùng lý do; "cả khối đổi màu" (rule 7) hẹp lại còn dòng lệch |
| Cột phải là thẻ (`DocTotals`, "Trạng thái tài khoản", khối khung) | cột không thẻ, nhóm có tiêu đề nhỏ | luật record-layout 10 |
| Ô nhập to, cao không đều, tên có dòng phụ dưới ô chọn | ô khung mảnh 1 px, đồng chiều cao 32 px, căn giữa; tên đã chọn là chữ + chip | mẫu nhập liệu thứ ba của chủ dự án |
| Lưới trường ở đầu màn xem (`DocMeta` bốn cột, nhãn trên giá trị) | dòng thông tin nhãn xám + giá trị trên một dòng | mẫu |
| `DocFold` nhóm gập to có viền | nhóm cột phải có tiêu đề nhỏ; nhóm hiếm đóng bằng "▸ mở" | luật 9 |
| `RecordPage frame='document'`: không cột bên, tệp và bình luận ở cuối thân | có cột phải, Được giao ở cuối cột; bình luận là tab | thống nhất với danh mục |
| Tab "Chi tiết / Bút toán / Nhật ký" không số | tab nội dung có số | luật 5 |
| Hàng bảng 40 px, chữ ô 14, đệm 12 | 32 px, 13, 10 | đo mẫu, mục 3 |
| Chip "Quá hạn" chữ đỏ ở đầu | "quá N ngày" ở dòng Hạn thanh toán | mỗi sự thật một lần |
| Khung chi tiết dòng dưới khối tổng | khung thay thế các nhóm, giữ dòng tổng nhỏ ghim | cột phải dài |
| Màu `--foreground #1d1d1f`, `--primary #0066cc`, `--border` 8% | slate, `#1d4ed8`, `#e2e8f0` | đo mẫu, mục 2 |

**Giữ nguyên**: không dấu "·" và không dùng gạch ngang dài nối ý, không viền một bên (khung selected bốn cạnh), màu trạng thái tươi và mỗi trạng thái một màu, đường kẻ dọc giữa cột bảng, mỗi thông tin một lần, nút 44 px khi chạm, mọi chữ qua khoá locale (en-US, vi-VN, zh-CN), không in mã thô, một trạng thái một nhãn, một "⋯" mỗi trang, hành vi `DataTable`, `DocLines`, chi tiết dòng, lưu bằng `DocBar`, Ctrl S, Esc, không nút/luồng/trường ERPNext không có.

## 9. Đề xuất sửa luật `record-layout.md`

1. Luật 3 và 18 chưa nói công tắc loại (`isReturn`, `isDebitNote`, `isImport`, `isOpening`) khi soạn ở đâu: đề xuất ghi "khi soạn, công tắc loại là hàng công tắc nhỏ ở nhóm Kế toán; khi xem chỉ còn chip khi bật".
2. Luật 12 nói "thanh tiến độ đổi màu": cần thêm "màu xanh khi đủ hiện cùng chữ 'Đủ', đỏ khi quá hạn kể cả đang trả một phần" (đã áp ở bản phác: trả một phần quá hạn vẫn cam, hạn đỏ ở hàng riêng; nếu chủ dự án muốn thanh đỏ khi quá hạn thì đổi một dòng).
3. Luật 8 (chip lọc từ 6 dòng) cần dòng "chưa màn nào của erp2 đủ điều kiện nên chưa dựng component".
4. Luật 6 cần số đo: hàng 32 px, đệm 10, 13 px (mục 3 của tài liệu này).
5. Luật 10 thiếu "nhóm đóng chỉ là dòng tiêu đề + ▸ mở, mở khi có giá trị".
6. Cần thêm luật khung chi tiết dòng (mục 5) vì mâu thuẫn với "dưới khối tổng" của `line-details.md`.

## 10. Kế hoạch dựng

Nguyên tắc: mỗi đợt một phiên, các đợt cùng cấp chạy song song vì **không đụng tệp của nhau**; đợt sau chờ đợt trước xong và commit. Mỗi đợt có test trong `tests/` và kiểm trình duyệt ở 1780, 1440, 1024, 768, 390 (chạm ở 768 và 390), sáng và tối, dữ liệu thật dài (`[smoke]`, `[e2e]`).

Các màn một bản ghi hiện có (grep `RecordPage`, `DocumentFrame`, `doc-screen`):

- Chứng từ kế toán dựng riêng: hoá đơn bán, hoá đơn mua (`invoices/form.tsx`, `view.tsx`, `record-drawer.tsx`), phiếu kế toán (`journal/form.tsx`), chứng từ thanh toán (`payments/form.tsx`), công nợ đầu kỳ (`opening/page.tsx`).
- Chứng từ kế toán chung `doc-screen/record-screen.tsx` và `fields.tsx` của: phân bổ (allocation), thẻ tài sản, điều chuyển, ca khấu hao, điều chỉnh giá trị, sửa chữa, vốn hoá (assets), đối chiếu tự động (auto-reconcile), bảo lãnh ngân hàng, ngân sách (budget), khoá sổ (closing), xử lý ghi nhận hoãn (deferred), nhắc nợ (dunning), gộp sổ cái (ledger-merge), nhật ký bảo trì (maintenance), yêu cầu thanh toán, xử lý đăng ký định kỳ (recurring), đăng lại (repost), đánh giá lại tỉ giá (revaluation), bỏ đối trừ (unreconcile).
- Danh mục: `catalogs/record-drawer.tsx` cho 31 loại theo `CATALOG_CONFIGS` (mặt hàng, bảng giá, khách hàng, nhà cung cấp, điều khoản thanh toán, mẫu điều khoản, loại nhắc nợ, kỳ kế toán, dự án, chiều kế toán, bộ lọc chiều, quy tắc thuế, tài khoản, trung tâm chi phí, năm tài chính, số dư tài khoản ngân hàng, quy tắc giao dịch ngân hàng, tài khoản ngân hàng, mẫu thuế bán/mua, mẫu thuế mặt hàng, mẫu phiếu kế toán, đầu thư, điều khoản và điều kiện, loại tài sản, nhóm bảo trì, bảo trì tài sản, mẫu báo cáo tài chính, tự lặp, gói đăng ký, đăng ký) cùng `customer-summary.tsx`, `item-summary.tsx`.
- Người dùng (`settings/user-admin/profile.tsx`, tab Tài khoản, Quyền, Đơn vị, Phiên, Nhật ký), vai trò (`settings/permissions/`), đơn vị (`settings/organization/unit-detail.tsx`, Overview, Sub-units, Intake), `settings/accounting/*` (cài đặt, đã dùng `SettingsForm`), chi tiết chỉ xem: sự kiện nhật ký (`settings/audit/event-detail.tsx`), việc nền thất bại, hàng đợi nộp, bảng của Database Explorer, hộp thư (`inbox`), phê duyệt.
- Bảng chung: `DataTable` (`client/components/data-table/`), `DocLines` (`document-form/doc-lines.tsx`), `LinesEditor`/`LinesReadingTable` (`catalogs/`).

| Đợt | Việc | Tệp chính | Song song? |
| --- | --- | --- | --- |
| **0. Token chữ và màu** (làm đầu tiên) | đổi `--foreground`, `--muted-foreground`, `--muted`, `--border`, `--primary`, thêm `--table-head`, `--table-column-line`, `--bar-ok/partial/late`, thang cỡ chữ `--text-12…20`; tối cùng thang; chip có chấm trong `status-badge.tsx` và `tone-chip.tsx` | `client/theme/themes/default.css`, `compact.css`, `client/styles.css`, `status-badge.tsx`, `tone-chip.tsx`; test `tone-palette.test.ts`, `module-tones.test.ts` | không, một mình |
| **1. Bảng dùng chung** | hàng 32, đệm 10, chữ 13/12, màu, đường dọc mảnh, bo 8, ▸ trước tên, "Đủ"/số thiếu màu cho cột dẫn xuất; không đổi hành vi | `data-table/data-table.tsx`, `cells.tsx`, `column-header.tsx`, `document-form/doc-lines.tsx`, `catalogs/lines-editor.tsx`, `lines-reading-table.tsx`, `styles.css`; test các bảng hiện có (`doc-lines-*`, `data-table`) | sau đợt 0; trong đợt chia ba phiên: `DataTable`, `DocLines`, `catalogs` lines (không chung tệp) |
| **2. Thành phần khung bản ghi** | `RecordHead` (mã, chip có chấm, mục đích), `FactsLine`, `CountTabs` (tab số, mờ khi 0), `PropertyColumn` (nhóm, hàng, `PropertyRow` trái-phải, dòng tổng, `ProgressBar`, hạn đỏ, `LockedValue`, `InlineField` viền đứt/hover), nhóm đóng; thay `DocTotals`, `DocBalance`, `DocFold`, `DocMeta` bằng chúng; khung chi tiết dòng đặt trong `PropertyColumn` | `client/components/record-page/*`, `document-form/doc-totals.tsx`, `doc-balance.tsx`, `doc-fold.tsx`, `doc-view.tsx`, `document-form.tsx`, `doc-line-details.tsx`; test `record-page.test.tsx`, mới `record-head.test.tsx`, `property-column.test.tsx` | sau đợt 0; một mình (thay đổi tệp lõi) |
| **3. Hoá đơn bán và mua** | áp khung: dòng thông tin từ `places.ts`, hàng thuế gộp mở được, nhóm Điều khoản/Kế toán/Khác/In ấn, tab Thanh toán, bỏ trường `depends_on` không thoả; test mỗi thông tin một lần cho HDM-2026-00003 | `invoices/*` | song song với 4 và 5 |
| **4. Phiếu kế toán, thanh toán, đầu kỳ** | như trên cho `journal/*`, `payments/*`, `opening/*`; sửa in khoá thô ở dòng phụ phiếu kế toán | `journal/*`, `payments/*`, `opening/*` | song song |
| **5. Chứng từ kế toán chung** | `doc-screen/record-screen.tsx` và các `*-fields.tsx` của 20 màn | `accounting/doc-screen/*`, `assets/*`, `budget/*`, `closing/*`... | song song (chia theo thư mục) |
| **6. Danh mục, người dùng, vai trò, đơn vị, màn chỉ xem** | `catalogs/record-drawer.tsx`, `field-layout.ts`, `settings/user-admin/*`, `permissions/*`, `organization/*`, `audit/*` | các thư mục tương ứng | song song giữa catalogs, user-admin+permissions, organization+audit |
| **7. Kiểm tự động và khảo sát** | `each-fact-once.test.tsx`, `data-fact` trên các hàng, khảo sát trình duyệt nhiều bề rộng, cập nhật `components.md`, `table.md`, `line-details.md`, `record-side.md`, `accounting-ui.md` ("thay bằng") | `tests/client/*`, `.agents/rules/*`, `docs/design/*` | sau 3 đến 6 |

Test cho từng đợt: hành vi không đổi (các test hiện có vẫn xanh, chạy trên tệp bị ảnh hưởng với `--maxWorkers=2`, bọc `flock /tmp/erp2-heavy.lock`); mỗi màn có test "không in giá trị trùng" và "không vẽ trường `depends_on` sai"; mỗi thành phần mới có test riêng (hàng dài căn trái, thanh màu theo mức, hạn đỏ có số ngày, nhóm đóng mở theo giá trị). Kiểm trình duyệt: mở từng màn ở 1780 (ngăn mở rộng), 1440, 1024, 768, 390 sáng và tối, soạn và xem, đủ trạng thái (nháp, đã duyệt, trả một phần, quá hạn, lệch, trống), chỉ vào từng con số và nói chỗ duy nhất của nó.

## 10b. Danh mục giữ nguyên và cổng duyệt (2026-12-06)

Chủ dự án bắt được hai lần một tính năng đang có bị làm mất: bản phác danh sách bỏ nút cấu hình cột và cắt cột "Còn nợ" ở mép phải; bảng dòng khi soạn chưa bao giờ có kéo mép cột và cấu hình cột mà không ai nêu ra. Nguyên nhân chung là mỗi đợt chỉ kiểm cái mới, không đối chiếu cái đang có. Từ nay mỗi đợt, mỗi bản phác và mỗi lần duyệt đi qua danh mục dưới đây.

**Bảng danh sách và bảng báo cáo (`DataTable`, `ReportTable`), phải thấy và dùng được:** nút cấu hình cột ở góc phải tiêu đề (ẩn/hiện, thứ tự, độ rộng, về mặc định); tay nắm kéo mép cột bằng chuột, phím và chạm; mũi tên sắp xếp trên cột đang sắp; ô tìm, Lọc, Bộ lọc đã lưu, Xuất Excel; nút "Đã huỷ"; ô chọn dòng, chọn tất cả và thanh thao tác hàng loạt; phân trang hoặc tải thêm; tiêu đề dính khi cuộn; cây và nhóm nơi đang có; đo bề rộng theo nội dung; cột số không cắt chữ số; **bảng rộng hơn ngăn thì cuộn ngang trong khung, cột cuối không bao giờ bị cắt**.

**Bảng dòng khi soạn (`DocLines`, `LinesEditor`):** như trên phần cột (kéo mép cột, cấu hình cột lưu theo người, theo ERPNext `GridView`); cột tên ưu tiên phần rộng còn lại, không cắt; thêm dòng, Tab ở ô cuối thêm dòng, Ctrl Enter, Ctrl D, Alt Delete; ▸ trước tên mở chi tiết dòng; lỗi máy chủ chọn đúng dòng và mở khung; dòng tổng ở chân; ô nhập một chiều cao, không gì vượt đường kẻ cột.

**Hộp cấu hình cột và nút của nó (chủ dự án 2026-12-06, "dính mỗi cái cấu hình cột vào cuối bảng"):** hộp của `DataTable`, `DocLines` và `LinesEditor` là một hộp, có ô "Dính" cho từng cột (cột dính đứng yên khi bảng cuộn ngang, lưu theo người cùng độ rộng) và cùng câu chú thích; bảng dòng không còn câu riêng. Nút `Settings2` ở góc phải tiêu đề **luôn dính mép phải khung bảng** khi bảng cuộn ngang. Hộp không bao giờ mở ra mà đã báo lỗi: độ rộng đo tự động nhỏ hơn mức tối thiểu của hộp (64) hiện ở mức 64 và không bị lưu nếu không sửa. `LinesEditor` không cuộn ngang (cột co lại cho vừa), nên ô "Dính" của nó được lưu nhưng chưa có gì để dính.

**Màn một bản ghi:** nút việc tiếp theo ở đầu trang; In theo mẫu; tab Nhật ký riêng; tab Bình luận với ảnh, video, tệp trong câu; "Cập nhật" cho trường sửa sau duyệt; phím tắt lưu; hỏi trước khi rời khi còn ô chưa lưu; hai cột cuộn độc lập.

**Cổng duyệt, người điều phối làm, không giao lại:**

1. Bản giao việc của mỗi đợt kê các mục trên mà đợt đó đụng tới.
2. Bản phác phải vẽ đủ các mục đó; bản phác thiếu một mục thì không được dùng làm chuẩn để dựng.
3. Báo cáo của phiên con có bảng "trước / sau" cho từng mục đụng tới, kèm đường dẫn ảnh.
4. Người điều phối tự mở ảnh trước và sau ở 1780, 1440, 1024, 768, 390, cả lúc xem lẫn lúc soạn, với tên dài thật, và tích từng mục. Thiếu một mục là trả lại, không duyệt theo lời báo cáo.

**Thứ tự từ 2026-12-06:** ba phiên đang chạy làm xong trước (đợt 1a `DataTable`; rà bảng dòng khi soạn, nay gộp luôn đợt 1b và 1c cùng kéo cột và cấu hình cột; cuộn hai cột độc lập). Sau đó đợt 2 (thành phần khung) chạy một mình. **Rồi đợt soát toàn bộ, trước đợt 3 (thêm 2026-12-06):** mở mọi màn hiện có, khoảng 60 màn, ở 1780, 1440, 1024, 768, 390, cả xem lẫn soạn, với tên dài thật. Chấm từng màn theo luật 1–26 và danh mục giữ nguyên. Kết quả là danh sách lỗi theo từng màn, lưu tại `docs/design/record-layout-audit.md`. Mỗi đợt 3 đến 6 phải xoá sạch danh sách của nhóm mình mới được duyệt. Mục đích là tự tìm lỗi trước chủ dự án, không chờ chủ dự án bắt. Rồi đợt 3 đến 6, tối đa ba phiên cùng lúc, chia theo thư mục không chung tệp. Cuối cùng đợt 7, thêm test canh cho danh mục giữ nguyên: nút cấu hình cột và tay nắm kéo cột có mặt ở mọi bảng, cột cuối không bị cắt.

## 10c. Bảo đảm chất lượng: biến luật thành phép đo, duyệt có bằng chứng (chủ dự án 2026-12-06: "lên kế hoạch để đảm bảo đi")

Hai chỗ trước đây không bảo đảm được là "đẹp, gọn" và "phiên con có làm đúng luật không". Kế hoạch là đổi cả hai thành thứ đo được hoặc thứ nhìn thấy được, và không cái nào dựa vào lời báo cáo.

**1. Máy chấm luật (`scripts/ui-audit/`, dựng đầu tiên, trước đợt 2).** Đây là một script Playwright. Nó đăng nhập staging bằng tài khoản thử, mở danh sách màn ở `scripts/ui-audit/screens.ts` (mọi màn danh sách, màn bản ghi, xem và soạn), ở 1780 (ngăn mở rộng), 1440, 1024, 768 (chạm) và 390 (chạm), sáng và tối. Ở mỗi màn nó chạy các phép đo trong trình duyệt:

| Luật | Phép đo |
| --- | --- |
| Không cắt chữ (22) | phần tử có `text-overflow: ellipsis` hoặc `overflow: hidden` mà `scrollWidth > clientWidth` |
| Không gì vượt ô hoặc đường kẻ cột (bảng) | khung của phần tử con nằm ngoài khung ô quá 1px |
| Cột tên ưu tiên (bảng dòng) | bề rộng cột tên ≥ 13rem khi bảng rộng ≥ 48rem |
| Ô nhập một chiều cao (23) | các ô nhập trong một hàng lệch nhau quá 1px |
| Không có thẻ gập ở thân (24) | đếm `details`, `[data-slot=collapsible]` hay `DocFold` trong vùng thân |
| Trường bắt buộc không bị gập (24) | ô có `aria-required` hoặc dấu sao mà nằm trong vùng đang đóng |
| Bình luận là tab, không có thẻ Tệp đính kèm (25) | không có khối bình luận ngoài tab của nó; có thẻ, số đếm hay khối Tệp đính kèm là lỗi |
| Mỗi thông tin một lần (17) | cùng một con số tiền hay ngày (≥ 4 chữ số) hiện ≥ 2 lần ở chỗ không phải tiêu đề cột |
| Danh mục giữ nguyên (10b) | mỗi bảng có nút cấu hình cột (`Settings2`) và tay nắm kéo cột; cột cuối nằm trọn hoặc khung cuộn được; không có thanh cuộn ngang khi không tràn |
| Biểu tượng (26) | mọi `svg` trong nút là lucide (`class` có `lucide`); không có emoji hay ký tự ⚙ ⊘ ＋ ▸ trong nút |
| Cỡ chữ (20) | cỡ chữ tính ra nằm ngoài thang 11, 12, 13, 14, 15, 16, 20, 28 (11 chỉ cho nhãn nhỏ đã có luật) |
| Màu (21) | màu chữ, nền hay viền không thuộc giá trị token của theme |
| Vùng chạm (luật máy tính bảng) | phần tử bấm được nhỏ hơn 44px ở 768 và 390 |
| Hai cột cuộn độc lập | cuộn con lăn ở mỗi cột thì chỉ cột đó chạy, kể cả khi con trỏ nằm trên khung chi tiết dòng |
| Lỗi trang | lỗi console, phản hồi 5xx |

Kết quả gồm `storage/ui-workflow/ui-audit/<ngày>/report.md`, liệt kê lỗi theo màn, luật, độ rộng và ảnh chụp có khoanh vùng, cùng tệp `report.json`. Lần chạy đầu trên staging hiện tại **chính là đợt soát toàn bộ ở mục 10b**: máy tìm lỗi đo được, rồi người điều phối xem ảnh để tìm lỗi không đo được. Từ đó máy chấm là cổng: **một đợt chỉ được duyệt khi các màn của nó có 0 lỗi** (hoặc mỗi lỗi còn lại có lý do ghi trong báo cáo và được người điều phối chấp nhận). Mỗi khi chủ dự án chê một lỗi mới đo được, phép đo cho lỗi đó được thêm vào máy chấm trong cùng đợt sửa.

**2. Bảng so sánh với mẫu cho cái không đo được.** Mỗi đợt có giao diện xuất một trang ghép `storage/ui-workflow/<đợt>/compare.html`. Mỗi màn chính đặt ba ảnh cạnh nhau ở 1440 và 390, gồm ảnh mẫu của chủ dự án, ảnh trước và ảnh sau. Người điều phối chấm theo một danh sách cố định:
- nhìn có bao quát như mẫu không;
- có khoảng trắng chết không;
- có khối nào thừa không;
- thứ bậc chữ có rõ không;
- màn soạn có giống màn xem không.

Chấm xong thì ghi nhận xét vào cuối trang. Trang này cũng là thứ gửi chủ dự án khi báo cáo đợt.

**3. Phiên con phải chứng minh đã đọc trước khi làm.** Bước đầu của mọi phiên con là nộp "bản đọc lại" (khoảng 15 dòng) cho người điều phối:
- luật nào áp cho phạm vi của nó, theo số;
- mục nào của danh mục giữ nguyên nó đụng tới;
- nó sẽ đối chiếu với ảnh mẫu nào.

Phiên con chờ người điều phối trả "đúng" rồi mới sửa mã. Bản đọc lại sai hoặc thiếu thì người điều phối sửa ngay lúc đó, rẻ hơn sửa sau khi đã dựng. Bản giao việc nào cũng viết từ mẫu `scratchpad/brief-template.md`, gồm danh sách bắt buộc đọc, phạm vi tệp, danh mục giữ nguyên bị đụng, phép đo của máy chấm phải đạt, và mục báo cáo "Luật đã áp".

**4. Khoá trạng thái đã duyệt.** Màn nào đã qua cổng thì có ảnh chuẩn: một test `tests/playwright/<nhóm>-baseline.test.ts` dùng Playwright `toHaveScreenshot`, ảnh nằm ở thư mục snapshot cạnh test (`<tên test>-snapshots/`), mẫu là `invoice-baseline.test.ts`; lệch cho phép tối đa 2% điểm ảnh khi màn có bộ đếm ngày. Một đợt sau làm lệch ảnh chuẩn thì test đỏ. Nếu thay đổi là cố ý, phiên con phải đưa ảnh khác biệt vào báo cáo và được duyệt lại. Nhờ vậy cái đã đẹp không âm thầm xấu đi.

**5. Bảng theo dõi góp ý.** Mọi góp ý của chủ dự án nằm ở `docs/design/owner-feedback.md`, mỗi dòng gồm góp ý, luật hay phép đo chặn nó, đợt làm, trạng thái và bằng chứng. Bằng chứng là đường dẫn ảnh staging cộng kết quả máy chấm. **Không dòng nào được ghi "xong" khi chưa có bằng chứng trên staging.** Báo cáo cho chủ dự án luôn đi kèm bảng này đã cập nhật.

**Thứ tự.** Máy chấm và bảng theo dõi làm ngay khi có chỗ trống. Hai việc này không đụng tệp của ba phiên đang chạy, và máy chấm dựng bởi một phiên riêng. Lần chạy đầu của máy chấm là đợt soát toàn bộ. Ba phiên đang chạy chỉ được duyệt khi máy chấm báo 0 lỗi trên các màn của chúng. Đợt 2 bắt đầu bằng bản đọc lại và bản phác, sau đó dựng, chạy máy chấm, làm trang so sánh và khoá ảnh chuẩn. Đợt 3 đến 6 làm theo cùng chu trình, và mỗi đợt phải xoá sạch lỗi của nhóm mình trong báo cáo soát toàn bộ.

## 11. Chưa kiểm hay giả định

- Số đếm tab "Bút toán 3" của HDM-2026-00003 đọc từ tab thật (3 dòng sổ cái); "Nhật ký 2" đo trên màn thật; các số khác trong bản phác (Bút toán của HDB-00003, Nhật ký 5 của PT-2026-00002) lấy xấp xỉ, kiểm lại khi dựng.
- Màu tối của slate suy ra, không đo.
- Tỉ lệ ảnh 1,27 ước lượng; cỡ chữ ±1 px.
- Chưa dựng bản phác riêng cho người dùng/vai trò/đơn vị (mô tả ở mục 6).
