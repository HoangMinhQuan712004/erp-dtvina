# Giao diện kế toán giai đoạn 1

Tài liệu này là bước U0 của [kế hoạch kế toán](accounting-plan.md). Nó thiết kế mọi màn hình kế toán giai đoạn 1 để
các bước build U1 trở đi làm theo. Nghiệp vụ lấy từ [thiết kế kế toán](accounting.md), ô của từng màn lấy từ ba bảng
trường giai đoạn 1: [khai báo](accounting-fields/khai-bao.md), [hoá đơn](accounting-fields/hoa-don.md),
[sổ và thanh toán](accounting-fields/so-va-thanh-toan.md). Tài liệu chỉ ghi cách các ô ấy xếp lên màn hình, ô nào chỉ
đọc, ô nào tự điền, và trình duyệt phải làm gì khi người dùng sửa. Danh sách ô đầy đủ, nguồn và luật phía server vẫn
nằm ở bảng trường; chỗ nào tài liệu này nói "đủ ô" là đủ ô giai đoạn 1 của bảng ấy.

Tên ô viết theo tên trường ERPNext trong bảng trường (`posting_date`). Mã của erp2 dùng camelCase (`postingDate`),
bước build tự đổi. Bảng trường gọi `cost_center` là "Bộ phận"; app đã đặt tên danh mục là "Trung tâm chi phí", nên
màn hình dùng "Trung tâm chi phí" (đơn vị chịu chi phí).

Giao diện dựa trên thành phần đã có, không vẽ lại: `DataTable`, `RouteDrawer`, `RecordPage`, `SaveBar`, `FormDialog`,
`CatalogPicker`, `MoneyInput`, `TouchSwitch`, `DatePicker`, `StatusBadge`, `ToneChip`, `EmptyState`, `ScrollTabs`,
`FoldingFilterBar`, `StatStrip`. Luật dùng chúng nằm ở [.agents/rules/components.md](../../.agents/rules/components.md)
và [record-page.md](record-page.md); tài liệu này không chép lại.

## Làm lại (2026-11-28): trang Cài đặt hệ thống › Kế toán

**Đã build 2026-11-28**: phiên A+B `2e61c8f`, D `670dd22`, C `dee6ba0`; luồng 1–5 chạy ở
`tests/playwright/accounting-settings-flows.test.ts` (1440 chuột, 390 chạm, sáng và tối). Tab Công ty có 23 ô (bảng nhóm
dưới đây đếm đúng 23; con số 26 ở tiêu đề mục là đếm nhầm).

Chủ dự án xem trang Cài đặt kế toán và nói "mấy cái ui/ux chỗ kế toán này khá tệ, tôi cần làm lại không chắp vá"; sau
đó giới hạn việc làm lại vào đúng trang này: **Cài đặt hệ thống › Kế toán, bốn tab Công ty, Thiết lập, Sơ đồ tài khoản,
Khoá sổ**, cùng các component dùng chung mà trang dựa vào (ô chọn liên kết và ô tài khoản, thanh lưu, hàng tab, khung
trang cài đặt). Chủ dự án cũng dặn: không chờ duyệt thiết kế; bố cục, cách tương tác, mật độ và màu chọn theo mẫu đẹp
nhất trong các tham khảo đã mở, **không lấy giao diện ERPNext làm chuẩn**; ERPNext chỉ còn là nguồn trường dữ liệu và
luật nghiệp vụ (đủ trường, đúng bắt buộc, đúng điều kiện hiện).

Mục này **thay mục 3 "Cài đặt kế toán"** của U0 (bố cục, bốn tab, trạng thái) và **thay phần "Tài khoản trong ô chọn"**
của "Quy ước chung" cho mọi ô chọn liên kết. Phần "Cần từ phía server" của mục 3 vẫn giữ. Các mục khác của U0 (cây tài
khoản, trình sửa dòng, khung chứng từ, hoá đơn, thanh toán, báo cáo, trang chủ phân hệ) **không thuộc lần làm lại này**;
đã có việc riêng. Ghi chú về chúng ở cuối mục, chỉ để phiên sau dùng.

Mockup: [settings.html](mockups/accounting-redo/settings.html) (một tệp tự đủ, bốn tab, nút chuyển nền sáng/tối và các
trạng thái ở góc phải dưới; tham số `?tab=company|settings|chart|closing`, `&theme=dark`, và các trạng thái `&dirty`
(đang sửa), `&picker` (ô tài khoản đang mở), `&search` (đang tìm cài đặt), `&found` (tới dòng vừa tìm, dùng với
`tab=settings`), `&explain` (một dòng đang mở Giải thích), `&saved` (vừa lưu, có Hoàn tác), `&locked` (sơ đồ đã có bút
toán), `&lockmore` và `&reopen` (tab Khoá sổ khi khoá thêm và khi mở lại kỳ). Ảnh chụp mockup nằm ở
`storage/ui-workflow/accounting-redo/mock/`, ảnh hiện trạng ở `audit/`, ảnh tham khảo ở `refs/` cùng thư mục (không được
track, không vào commit).

### Hiện trạng đã chụp

Đã chụp bốn tab ở 1440, 1024, 768 và 390 (cảm ứng dưới 1440), nền sáng và nền tối, cùng các trạng thái: ô tài khoản đang
mở, đang có thay đổi (thanh lưu hiện), sơ đồ đã có bút toán, và hai trang cài đặt khác để so (Tổng quan, Thông báo).
Ảnh ở `storage/ui-workflow/accounting-redo/audit/`; ảnh các màn Kế toán khác chụp trước khi thu hẹp phạm vi nằm ở
`audit/other/`, chỉ để tham khảo.

### Nguyên nhân gốc

Gom theo nguyên nhân, không theo màn. Mỗi nguyên nhân ghi nó nằm ở tầng chung hay riêng trang này.

1. **Không có khung bố cục cho một trang cài đặt dạng form.** `FormFrame` (riêng trang) bó nội dung trong `max-w-3xl`
   (48rem) dồn trái, `Section` chia đôi 48rem thành hai cột khoảng 23rem bằng `lg:grid-cols-2`. Kết quả: ở 1440 nửa phải
   trống, ở 1850 trống hơn 1.000px; ô tài khoản chỉ còn 340px nên "511 Doanh thu bán hàng và cung cấp dịch vụ" phải xuống
   dòng; ở 768 hai cột thành một cột nhưng ô có × và ô không có × rộng khác nhau. Mỗi tab tự đặt tiêu đề trang bằng tên
   tab (`title={t('accounting.company.title')}`) nên đầu trang ghi "Công ty" ngay trên tab "Công ty". `SettingsModulePage`
   (chung) không có chế độ nào cho trang form, nên mỗi module tự chế độ rộng của mình.
2. **Ô liên kết được vẽ như một nút có chữ, không như một giá trị.** `CatalogPicker` (chung) đặt nút × **ngoài** ô, nên
   cột ô không thẳng và nút trông như nút xoá cả dòng. Số hiệu và tên nằm trong `flex items-center`: tên dài xuống dòng
   thì số hiệu trôi xuống giữa hai dòng, không còn thẳng với dòng đầu của tên. Số hiệu màu mờ như chú thích, trong khi kế
   toán đọc số trước tên. Danh sách thả xuống cắt tên bằng `truncate` và để cột số rộng cố định `w-14`, tạo khoảng hở lớn
   giữa "131" và tên.
3. **Nhóm ô không có nhịp và không có ranh giới.** Mỗi nhóm chỉ là một tiêu đề 16px và một lưới ô; khoảng giữa hai ô
   (16px) gần bằng khoảng giữa hai nhóm (32px), nhãn ô 14px đậm cùng cỡ với giá trị, gợi ý nằm dưới ô ở chỗ này và không có
   ở chỗ khác. Công tắc lại nằm trong một khung viền riêng (`SwitchRow` có `border`), còn ô chọn thì không: một tab có hai
   ngôn ngữ hình ảnh. Nhãn dùng `Label` của shadcn (`leading-none`), nên nhãn dài xuống hai dòng thì hai dòng dính
   vào nhau (ảnh 390, nền tối, tab Thiết lập). Không nhóm nào nói nó dùng để làm gì.
4. **Màu không mang nghĩa nào.** Cả trang chỉ có ô biểu tượng đầu trang màu xanh lá; nhóm, loại tài khoản, tình trạng
   (đã có bút toán, kỳ đã khoá, ô chưa đặt) đều là chữ đen hoặc xám. Người xem không nhận ra nhóm nào khi cuộn, không thấy
   tài khoản phải thu (gốc Tài sản) khác tài khoản phải trả (gốc Nợ phải trả). Đây là lời chê "một màu nhàm chán" cũ, ở
   tầng trang chứ không ở token: token nhận diện `--tone-*` đã có mà trang không dùng.
5. **Trang không nói tình trạng của chính nó.** Tab Sơ đồ khi đã có bút toán chỉ còn hai câu và một nút trên nền trống;
   tab Khoá sổ chỉ là một ô ngày, không thấy kỳ nào đang khoá; ô "Tài khoản làm tròn cho bút toán đầu kỳ" trống mà không
   nói vì sao (hệ thống chưa có tài khoản nào đúng loại, nên mở ra cũng không chọn được gì). Nhật ký thay đổi ghi giờ kiểu
   "03:52 28 thg 11, 2026", khác định dạng ngày cả app.
6. **Thanh lưu che nội dung và không nói đổi gì.** `SaveBar` dính đáy nhưng trang không chừa đệm dưới, nên ở 390 và 768
   nó che dòng cuối (ảnh: che nửa câu gợi ý của công tắc trả trước). Nó chỉ ghi "Có thay đổi chưa lưu": không biết đổi
   mấy ô, ở nhóm nào, giá trị cũ là gì.

### Tham khảo đã mở

Đã mở bằng trình duyệt và chụp lại (`storage/ui-workflow/accounting-redo/refs/`, tên ảnh trong ngoặc). Chỉ ghi trang đã
thực sự mở; trang tài liệu được ghi là trang tài liệu, không coi là giao diện của sản phẩm.

- **Linear Docs, Preferences** (`linear-prefs`, cùng ảnh chụp màn Preferences trong trang ấy, `linear-img-settings`): mỗi
  nhóm là một khung bo góc, mỗi dòng có nhãn và một câu mô tả bên trái, điều khiển bên phải, công tắc cùng dòng. **Lấy**:
  dòng nhãn trái ô phải, công tắc cùng dòng, câu mô tả dưới nhãn. **Không lấy**: tên nhóm đặt ngoài khung (ở đây đầu nhóm
  nằm trong thẻ, có ô màu, để khi cuộn vẫn biết đang ở nhóm nào).
- **shadcn/ui v3, Forms example** (`shadcn-forms-v3`, `shadcn-forms-notif`): tên trang và một câu, mục lục trái, nhóm chọn
  một bằng nút tròn có câu giải thích cho từng lựa chọn. **Lấy**: mục lục nhóm bên trái, dòng "chọn một trong ba" có câu
  giải thích (nguồn thuế). **Không lấy**: cột nội dung chỉ khoảng 42rem, quá hẹp cho tên tài khoản dài.
- **Zoho Books Help, Accountant Preferences** (`zoho-accountant-prefs`, ảnh hộp thoại `zoho-img-default-accounts`) và
  **Chart of Accounts** (`zoho-coa`): mỗi tài khoản mặc định có một câu nói nó dùng để làm gì ("Accounts Receivable: track
  amounts customers owe your business"); trước thao tác không đảo ngược được, hộp thoại cho một bảng ví dụ trước và sau và
  nói rõ không hoàn tác được. **Lấy**: "Giải thích" cho từng ô bằng lời thường; câu nói trước kết quả và câu "không hoàn tác
  được" ở bước Nạp sơ đồ. Trang tài liệu có ô tìm phím `/` và mục lục "On this page" bên phải: củng cố ô tìm cài đặt và mục
  lục nhóm.
- **Chargebee Docs, Understanding Lock Dates in Xero** (`xero-lockdates-chargebee`): ngày khoá đi cùng vai trò được miễn.
  **Lấy**: tab Khoá sổ mở đầu bằng một câu nói ngày khoá và vai trò được miễn. Giao diện của chính Xero không mở được (cần
  đăng nhập), nên không lấy gì về hình.
- **Stripe Docs, Customize invoices** (`stripe-invoice-settings`) và **GitHub Docs, Managing your theme settings**
  (`github-settings-docs`): đây là trang tài liệu, không phải màn cài đặt. **Lấy**: phím `/` để tìm (cả hai), ô số thứ tự
  của từng bước (GitHub), dùng cho ba bước nạp sơ đồ. Màn cài đặt của Stripe Dashboard và GitHub không mở (cần đăng nhập).
- **Odoo 19 Docs, Accounting Get started** (`odoo-getstarted`): bảng việc cần làm theo thứ tự (sơ đồ tài khoản trước, rồi
  thuế, điều khoản…). **Lấy**: thứ tự ấy xác nhận tab Sơ đồ phải nói nó điền sẵn các tài khoản mặc định ở tab Công ty.
  Không lấy gì về bố cục.
- **Dribbble, tìm "accounting settings" và "settings page"** (`dribbble-accounting-settings`, `dribbble-settings`): chỉ
  thấy ảnh thu nhỏ. **Lấy** một nhận xét chung: các mẫu đẹp đều có ô biểu tượng màu cho từng nhóm và mục lục trái. Ảnh quá
  nhỏ để lấy gì cụ thể hơn.

Không mở được: `ui.shadcn.com/examples/forms` (404, đã thay bằng bản v3 ở trên); trang trợ giúp QuickBooks về Advanced
settings (quá 30 giây không tải xong); Mobbin (chỉ hiện trang giới thiệu, cần đăng nhập).

### Thiết kế

#### Khung trang (chung: `SettingsModulePage` thêm `layout="form"`)

- **Một khung căn giữa, rộng tối đa 70rem (1120px), chứa cả đầu trang, hàng tab và nội dung.** Ở 1440 khung gần đầy vùng
  làm việc (vùng làm việc khoảng 1.100px); ở 1850 khung đứng giữa, hai bên còn khoảng 200px mỗi bên thay vì một khoảng
  trống 1.000px bên phải. Đầu trang và tab thẳng mép với nội dung ở mọi bề rộng. Lý do chọn căn giữa chứ không kéo giãn:
  dòng nhãn và ô kéo tới 1.500px thì mắt phải đi quá xa từ nhãn sang ô (trang Preferences của Linear và mẫu Settings của
shadcn đều đặt cài đặt trong một khung giới hạn bề rộng).
- **Đầu trang là tên module, không phải tên tab**: ô biểu tượng xanh lá 40px, "Kế toán", một câu "Công ty, cách hạch toán,
  hệ thống tài khoản và khoá sổ." Bên phải một nút phụ có chữ "Hệ thống tài khoản" (mở danh mục tài khoản), ẩn ở điện
  thoại. Bỏ `title`, `description` riêng của từng tab.
- **Hàng tab** giữ bốn tab là bốn route như hiện nay. Tab được phép mang một chữ phụ nhỏ màu phụ sau tên khi chữ ấy là
  tình trạng đáng biết: "Khoá sổ  đến 31/10". Không có số đếm hay chấm đỏ trên tab.
- `layout="form"` là tuỳ chọn; module nào không truyền thì giữ như cũ, nên các trang cài đặt khác không đổi. Các trang
  cài đặt dạng form khác (Nhập và xuất Excel › Cài đặt, Nhật ký › Lưu giữ, Thông báo › Kênh) **nên** chuyển sang sau;
  không làm trong lần này.

#### Bố cục trong một tab: mục lục nhóm và các nhóm

- Khi khung rộng từ 960px (container query trên khung, không theo bề rộng màn hình): hai ngăn. Trái là **mục lục nhóm**
  208px, dính khi cuộn; phải là các nhóm. Mỗi mục lục có ô màu của nhóm, tên ngắn, và một chữ phụ bên phải: "4/4" (số ô
  đã đặt trên số ô), "thiếu 1" (màu hổ phách) khi có ô nên đặt mà chưa đặt, "đã sửa 2" (màu `--accent-foreground`) khi
  nhóm có thay đổi chưa lưu. Bấm thì cuộn tới nhóm; nhóm đang xem được tô nền `--muted`. Dưới mục lục một câu nói tab
  này có bao nhiêu ô và ô nào nằm ở tab khác.
- Hẹp hơn 960px: một cột, không mục lục (các nhóm đã có đầu nhóm rõ).
- **Nhóm là một thẻ** viền mảnh đủ bốn cạnh, bo 12px (không viền một bên). Đầu thẻ: ô màu 32px của nhóm, tên nhóm 15px
  đậm, một câu 13px màu phụ nói nhóm dùng để làm gì. Giữa hai thẻ 20px.
- **Dòng là đơn vị của nhịp.** Mỗi ô là một dòng kẻ mảnh ở trên: trái là nhãn (14px, đậm vừa) và một câu gợi ý (12,5px,
  màu phụ) nói điều kiện hoặc tác dụng ("Tài khoản chi tiết loại Phải thu, gốc Tài sản."); phải là ô ở **một cột rộng cố
  định 26rem**. Cột cố định làm mọi số hiệu tài khoản trên tab đứng thẳng một cột, đọc dọc như một bảng "mục đích, tài
  khoản" mà không phải vẽ bảng. Khung từ 640px trở lên mới chia hai cột; hẹp hơn thì nhãn và gợi ý ở trên, ô ở dưới, rộng
  hết thẻ.
- **Công tắc dùng cùng dòng**, không khung riêng: nhãn và gợi ý bên trái, công tắc và chữ Có/Không ở mép phải dòng.
- **Ô hiện theo ô khác** (ERPNext `depends_on`) nằm trong một dải nền `--muted` nhạt ngay dưới ô điều khiển nó, có chữ
  nhỏ "Hiện vì đang bật ô trên". Tắt thì dải ẩn, giá trị giữ (như hiện nay).
- Không có chữ "không bắt buộc" cạnh nhãn: trang cài đặt không có ô bắt buộc theo kiểu form; ô nào thiếu thì nói ở dòng
  của nó (xem "Ô trống có lý do").

Vì sao chọn dòng nhãn trái, ô phải trong thẻ nhóm (đã cân với lưới hai cột nhãn trên ô như hiện nay): với 17 ô tài khoản,
việc người xem cần làm là dò "mục đích nào đang trỏ tài khoản nào". Dòng có nhãn trái và một cột ô thẳng cho phép dò dọc
một lượt; lưới hai cột bắt mắt đi chữ Z và làm ô hẹp lại. Linear Preferences dùng đúng cách này (dòng nhãn và mô tả bên
trái, điều khiển bên phải, nhóm trong khung bo góc).

#### Ô chọn liên kết và ô tài khoản (chung: `CatalogPicker`)

```text
┌──────────────────────────────────────────────┐
│ 511   Doanh thu bán hàng và cung cấp       × ⌄│   số hiệu đậm, màu theo loại gốc
│       dịch vụ                                │   dòng hai thẳng dưới tên, không dưới số
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ Chính                                      × ⌄│   không có số hiệu: tên bắt đầu ở mép trái
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ Chọn tài khoản…                              ⌄│   trống
└──────────────────────────────────────────────┘
⚠ Hệ thống chưa có tài khoản loại Làm tròn đầu kỳ, nên ô này chưa chọn được. Mở Hệ thống tài khoản …
```

- Bố cục trong ô là lưới bốn cột: số hiệu (rộng theo nội dung, tối thiểu 4,2 ký tự số), tên (co giãn, xuống dòng khi
  dài), ×, mũi tên. Căn **đầu dòng**, không căn giữa: số hiệu luôn thẳng với dòng đầu của tên. Tên không bao giờ bị cắt.
- **Số hiệu đậm 600, chữ số đều, màu theo loại gốc** của tài khoản (lớp nhận diện `--tone-*`, không phải màu trạng thái):
  Tài sản xanh dương, Nợ phải trả cam, Vốn chủ sở hữu tím, Doanh thu xanh lá, Chi phí hồng. Người xem thấy ngay "131" xanh
  và "331" cam là đúng gốc. Ô của danh mục không có loại gốc (trung tâm chi phí có số) giữ màu chữ thường. Năm token mới
  `--root-asset` … `--root-expense` là bí danh của `--tone-*`, khai ở cả hai preset, sáng và tối.
- **× nằm trong ô**, trước mũi tên, 22px (28px dưới ngón tay, trong ô 44px), `aria-label` "Bỏ chọn {noun}". Chỉ có khi ô
  có giá trị, không bắt buộc và sửa được. Ô có và không có giá trị rộng như nhau.
- **Danh sách thả xuống**: mở dưới ô, rộng bằng ô (tối thiểu 20rem); có ô tìm "Gõ số hiệu hoặc tên"; dòng đầu là một câu
  nói danh sách đang lọc gì ("Doanh thu, chỉ tài khoản chi tiết"); mỗi dòng là lưới số hiệu (5 ký tự, đậm, màu theo gốc),
  tên **xuống dòng, không cắt**, dấu ✓ ở dòng đang chọn; khi tìm, dòng phụ nhỏ "thuộc 511 Doanh thu bán hàng và cung cấp
  dịch vụ" nếu API trả tài khoản cha (giai đoạn này chưa trả thì bỏ dòng phụ). Chân danh sách: "5 tài khoản khớp. Tài khoản
  nhóm không chọn được." Điện thoại giữ tấm từ đáy như hiện nay, cùng cách vẽ dòng.
- **Ô trống có lý do**: khi bộ lọc của ô không có lựa chọn nào trong hệ thống, dưới ô là một câu màu hổ phách nói vì sao
  và việc làm được, kèm liên kết ("Hệ thống chưa có tài khoản loại Làm tròn đầu kỳ … Mở Hệ thống tài khoản"). Khi có lựa
  chọn mà chưa đặt thì không có câu nào; mục lục ghi "thiếu 1" chỉ cho các ô ghi sổ cần (làm tròn, trung tâm chi phí làm
  tròn).
- **Chỉ đọc** (người xem chỉ có `read`): cùng lưới số hiệu và tên, không khung ô, không × và mũi tên.
- Chữ thừa hưởng của U3 ("Thừa hưởng từ nhóm X: 5111 …") dùng cùng lưới, số và tên màu phụ, không đậm; dòng hai là nguồn
  thừa hưởng. Trang cài đặt không có thừa hưởng.

Màn khác bị ảnh hưởng (chỉ nêu, không thiết kế lại): mọi form danh mục có ô liên kết (khách hàng, nhóm khách, nhà cung
cấp, mặt hàng, nhóm hàng, bảng giá, tài khoản ngân hàng, mẫu thuế, mẫu điều khoản, tài khoản, trung tâm chi phí), ô liên
kết trong bảng dòng (`LinesEditor` dùng `bare`), ô lọc theo liên kết của danh sách (`list-controls.tsx`), form phiếu kế
toán. Ở các màn ấy thay đổi nhìn thấy là: × vào trong ô, số hiệu đậm có màu gốc, tên trong danh sách không còn bị cắt. Cột
liên kết của bảng (U3 luật 6, "112 Tiền gửi ngân hàng") không dùng `CatalogPicker` nên không đổi.

#### Dòng đã sửa và thanh lưu (chung: `SaveBar`; riêng: `FormFrame`)

- Dòng có giá trị khác bản đã lưu được tô nền `--accent` nhạt, sau nhãn có chữ "Đã sửa" màu `--accent-foreground`, dưới ô
  có "Trước khi sửa: ~~511 Doanh thu bán hàng và cung cấp dịch vụ~~". Mục lục nhóm ghi "đã sửa N".
- Thanh lưu là `SaveBar` hiện có, đặt **trong khung 70rem** (thẳng mép với các thẻ), dính đáy cách 16px, có bóng nổi.
  Chữ chính "Đã sửa 3 ô"; chữ phụ là tên các nhóm có thay đổi, cộng "1 ô cần sửa trước khi lưu" khi trình duyệt đã thấy
  lỗi. Phải: "Bỏ thay đổi" (phụ) và "Lưu" (chính) có phím tắt Ctrl S ghi trong nút. Điện thoại: cố định đáy, hai nút chia
  đôi một hàng.
- **Trang chừa đệm dưới** bằng chiều cao thanh cộng 16px khi thanh hiện, để dòng cuối không bao giờ bị che.
- **Lưu bị từ chối**: mọi lỗi server trả về (không chỉ lỗi đầu như hiện nay) gắn vào dòng của ô; trang cuộn tới dòng lỗi
  đầu tiên và đặt con trỏ vào ô ấy; mục lục ghi "lỗi N" màu đỏ; chữ phụ của thanh lưu "1 ô cần sửa trước khi lưu" là một
  nút chữ, bấm thì tới lỗi kế tiếp. Lỗi không thuộc ô nào hiện trong thanh lưu. Giá trị đang sửa giữ nguyên.
- **Rời trang khi chưa lưu**: hộp hỏi có ba nút thay vì hai: "Lưu rồi đi" (chính), "Bỏ thay đổi", "Ở lại" (mặc định có
  focus). Câu hỏi nói số ô và tên nhóm: "Còn 3 ô chưa lưu ở Doanh thu và chi phí, Trả trước và đối trừ". "Lưu rồi đi" lưu;
  lưu bị từ chối thì ở lại trang, đóng hộp và hiện lỗi như trên. Đóng tab trình duyệt vẫn dùng hộp của trình duyệt như
  hiện nay. Đổi giữa bốn tab cũng là rời trang (mỗi tab một form).

`SaveBar` không đổi API; thay đổi nằm ở chỗ đặt (`FormFrame`) và chữ truyền vào. Màn khác dùng `SaveBar` (ma trận quyền,
hồ sơ người dùng) không bị ảnh hưởng. Hộp rời trang dùng chung (`usePageLeave` trong `client/routing/route-leave-boundary.tsx`)
nhận thêm một tuỳ chọn `save`; chỉ chỗ nào truyền nó mới có nút thứ ba, nên các màn khác không đổi.

#### Sau khi lưu: báo ngay và Hoàn tác (riêng trang)

- Lưu xong, thanh lưu biến mất và một thông báo nổi ở góc phải dưới (điện thoại: ngang đáy) trong 10 giây: "Đã lưu 2 ô của
  tab Công ty", một câu nói hệ quả bằng lời thường ("Hoá đơn lập từ giờ dùng 5111 Doanh thu bán hàng hoá. Chứng từ đã ghi sổ
  giữ nguyên."), nút "Hoàn tác" và liên kết chữ "Xem Nhật ký".
- "Hoàn tác" gửi lại đúng các giá trị trước khi lưu, trong một lần lưu (cũng đi qua kiểm tra của server, cũng vào Nhật ký).
  Xong thì thông báo "Đã hoàn tác 2 ô". Server từ chối (ví dụ tài khoản cũ đã ngừng dùng) thì nói lý do và giữ trang ở giá trị
  mới. Hết 10 giây vẫn còn đường lui: dòng "Trước khi sửa" không còn, nhưng Nhật ký có giá trị cũ.
- Thông báo dùng toaster của app, thêm nút; câu hệ quả lấy từ khoá `accounting.explain.<ô>.change` của ô đầu tiên đã đổi
  (nhiều ô thì câu chung "Chứng từ lập từ giờ dùng giá trị mới; chứng từ đã ghi sổ giữ nguyên").

#### Tìm cài đặt (riêng trang, cộng một nhóm trong bảng lệnh Ctrl K)

- Đầu trang, bên phải tên module, một ô "Tìm cài đặt" rộng 300px có phím tắt `/` ghi trong ô (ẩn phím trên màn cảm ứng).
  Điện thoại: ô nằm dưới tên module, rộng hết; chạm vào thì mở một tấm toàn màn hình có ô tìm ở trên, bàn phím bật lên.
- Tìm trong cả **bốn tab cùng lúc**, theo: nhãn, câu gợi ý, câu Giải thích, tên nhóm, và **giá trị đang đặt** (gõ "131"
  ra "Tài khoản phải thu khách hàng"; gõ "811" ra cả "Tài khoản xoá nợ" và "Tài khoản làm tròn"). Không phân biệt dấu ("lam
  tron" khớp "làm tròn"). Mỗi ô có thêm vài từ khoá đồng nghĩa trong locale ("công nợ" cho phải thu, phải trả; "khoá kỳ" cho
  Khoá sổ; "VAT" cho Thuế).
- Kết quả gom theo tab ("Tab Công ty", "Tab Thiết lập"…), mỗi dòng: ô màu của nhóm, nhãn có phần khớp tô nền hổ phách nhạt,
  dòng phụ "Công ty, nhóm Làm tròn", bên phải giá trị đang đặt (số hiệu màu theo gốc; "Chưa đặt" màu hổ phách). Chân: số
  khớp và phím (Enter, ↑ ↓, Esc). Không khớp gì: "Không có cài đặt nào khớp “…”. Thử số hiệu tài khoản hoặc một từ khác." và
  liên kết "Tìm trong toàn app (Ctrl K)".
- Chọn một kết quả: chuyển tab nếu cần (đang có thay đổi chưa lưu thì hộp rời trang hỏi trước), cuộn dòng ấy vào giữa màn,
  viền `--primary` 2px và chữ nhỏ "Kết quả tìm “làm tròn”" trên nhãn trong 4 giây, rồi **đặt con trỏ vào ô** của dòng (ô liên
  kết: focus, chưa mở danh sách; Enter hoặc Alt ↓ để mở). Địa chỉ trang thêm `#<id-ô>` để gửi được đường dẫn cho người
  khác; mở địa chỉ có `#` cũng cuộn và tô như vậy.
- **Bảng lệnh Ctrl K của app** (`client/components/command-palette.tsx`) thêm nhóm "Cài đặt" dùng **cùng danh mục** các ô
  (`client/pages/settings/accounting/search-index.ts`: id, nhãn, từ khoá, tab, nhóm); nhóm chỉ hiện với người đọc được cài
  đặt kế toán và khi đã gõ từ 2 ký tự. Chọn thì tới đúng dòng như trên. Đây là chỗ chung duy nhất của tính năng này; các
  module khác sau này đăng ký danh mục của mình theo cùng cách.

#### Giải thích bằng lời thường (riêng trang)

- Mỗi dòng (trừ Tên công ty, Mã số thuế, Tiền tệ) có nút chữ "Giải thích ⌄" dưới câu gợi ý. Bấm thì mở ngay dưới dòng một ô
  nền `--muted` có ba phần, viết cho người không làm kế toán:
  - **Dùng để làm gì**: một hai câu, không thuật ngữ. "Ghi số tiền khách còn nợ sau mỗi hoá đơn bán. Báo cáo công nợ phải thu
    đọc từ tài khoản này."
  - **Đổi thì sao**: đổi ảnh hưởng tới đâu, cái gì giữ nguyên. Với ô tài khoản mặc định luôn nói: chỉ chứng từ lập sau khi lưu
    dùng giá trị mới; chứng từ đã ghi sổ và số dư cũ giữ ở chỗ cũ; khách, nhóm hàng… có cài đặt riêng thì không bị ảnh hưởng.
  - **Ví dụ**: một nghiệp vụ có số tiền. "Bán hàng 11.000.000 cho Công ty An Phát, chưa thu tiền: Nợ 131, Có 511 và 3331."
- Mở một dòng không đóng dòng khác; trạng thái mở không lưu. Ô tìm cài đặt tìm cả trong ba phần này.
- Chữ nằm ở locale `accounting.explain.<ô>.{use,change,example}`, đủ ba ngôn ngữ. Nội dung theo luật nghiệp vụ trong
  `docs/design/accounting-fields/khai-bao.md` (mô tả và điều kiện của từng trường); câu "Đổi thì sao" của các công tắc nói
  rõ chứng từ nào bị ảnh hưởng (ví dụ "Sổ bất biến: bật rồi thì huỷ chứng từ không xoá bút toán cũ mà thêm bút toán đảo vào
  ngày huỷ; tắt lại không đổi các bút toán đã ghi").

#### Màu, chữ, khoảng cách (cả hai nền)

- **Màu nhóm** (lớp nhận diện `--tone-*`, ô 32px ở đầu thẻ và 24px ở mục lục): Thông tin chung xanh dương, Công nợ cam,
  Doanh thu và chi phí xanh lá, Tiền xanh lơ, Làm tròn xám đá, Trả trước và đối trừ tím; Hoá đơn và thanh toán xanh dương,
  Thuế hồng, Hạn mức và nợ quá hạn hổ phách, Sổ và báo cáo tím; Sơ đồ xanh lá; Khoá sổ tím. Màu nhóm chỉ ở ô biểu tượng,
  không tô nền thẻ, không tô chữ.
- **Màu loại gốc** ở số hiệu tài khoản (như trên). **Màu tình trạng**: chip "Chưa có" xanh lá và "Đã có" hổ phách ở ô bút
  toán; "2 lỗi" hồng; tháng đã khoá nền tím nhạt. Nút và liên kết vẫn chỉ `--primary`.
- **Chữ**: tên module 24px/600 (điện thoại 20px); tên nhóm 15px/600; nhãn dòng 14px/500; gợi ý và mô tả 12,5–13px màu
  `--muted-foreground`; số tiền và số hiệu `tabular-nums`. Không chữ nghiêng.
- **Khoảng cách**: đệm dòng 14px trên dưới, 20px hai bên (điện thoại 16px); đầu thẻ 16px; giữa hai thẻ 20px; giữa nhãn và ô
  28px. Ô cao 34px với chuột, 44px dưới ngón tay.
- **Nền tối**: thẻ `--card` #1d1d1f trên nền #161617, viền trắng 9%; nền ô màu nhóm pha 22% (token `--tone-mix` tối đã có);
  dải ô phụ thuộc `--muted` 45%; dòng đã sửa `--accent` #1f2a38. Đã chụp và xem lại cả bốn tab ở nền tối.

#### Tab Công ty (26 ô)

Sáu nhóm, đủ 24 ô giai đoạn 1 của Company trừ bốn ô nằm ở tab khác (`create_chart_of_accounts_based_on`,
`chart_of_accounts` ở Sơ đồ tài khoản; `accounts_frozen_till_date`, `role_allowed_for_frozen_entries` ở Khoá sổ), cộng tên
công ty và mã số thuế của erp2. Bộ lọc của từng ô tài khoản giữ như `FILTERS` trong `company.tsx` (theo `setup_queries`
của ERPNext); câu gợi ý của dòng nói đúng bộ lọc ấy.

| Nhóm (màu) | Ô |
| --- | --- |
| Thông tin chung (xanh dương) | Tên công ty; Mã số thuế; Tiền tệ hạch toán (chỉ đọc: chip "VND" và "Đồng Việt Nam", biểu tượng khoá, gợi ý "Giai đoạn 1 chỉ dùng một tiền tệ."); Trung tâm chi phí mặc định |
| Công nợ (cam) | Tài khoản phải thu khách hàng; Tài khoản phải trả người bán; Hạn mức công nợ mặc định (ô tiền, đơn vị VND trong ô); Mẫu điều khoản thanh toán |
| Doanh thu và chi phí (xanh lá) | Tài khoản doanh thu; giá vốn hàng bán; chiết khấu thanh toán; xoá nợ; phí ngân hàng |
| Tiền (xanh lơ) | Tài khoản tiền mặt; tiền gửi ngân hàng |
| Làm tròn (xám đá) | Tài khoản làm tròn; Trung tâm chi phí cho dòng làm tròn; Tài khoản làm tròn cho bút toán đầu kỳ |
| Trả trước và đối trừ (tím) | Công tắc ghi tiền trả trước vào tài khoản riêng; khi bật, dải phụ: tài khoản người mua trả tiền trước, tài khoản trả trước cho người bán, công tắc đối trừ theo ngày trả trước; luôn hiện: ngày hiệu lực của đối trừ (ô chọn ba giá trị) |

Nhãn bỏ chữ "mặc định" lặp lại ở mọi ô (đầu nhóm đã nói "dùng khi … không có cài đặt riêng"); `aria-label` và chữ trong
nhật ký vẫn dùng tên đầy đủ có "mặc định".

#### Tab Thiết lập (19 ô)

Bốn nhóm, đủ 19 ô giai đoạn 1 của Accounts Settings (kể cả `enable_immutable_ledger` đã có):

- **Hoá đơn và thanh toán** (xanh dương): năm công tắc như hiện nay. "Chế độ xem trước (kiểm khi lưu, chưa ghi)" đổi nhãn
  thành "Kiểm bút toán ngay khi lưu nháp" vì nhãn cũ đọc như một chế độ xem.
- **Thuế** (hồng): hai ô `add_taxes_from_item_tax_template` và `add_taxes_from_taxes_and_charges_template` vẽ thành **một
  dòng chọn một trong ba** "Tự thêm thuế vào chứng từ": Theo mẫu thuế của mặt hàng / Theo mẫu thuế bán, mua / Không tự
  thêm; mỗi lựa chọn có một câu giải thích. Lưu vẫn là hai cờ (lựa chọn một bật cờ một, tắt cờ hai; "Không tự thêm" tắt
  cả hai). Lý do: hai công tắc tự tắt lẫn nhau làm người dùng bật cái này thì cái kia nhảy, mà không thấy luật; một nhóm
  chọn nói thẳng là chỉ được một. Ba lựa chọn dài hơn 28 ký tự nên không dùng nút ghép (luật U2 mục 2), dùng nút tròn
  chọn một dọc. Hai công tắc còn lại giữ.
- **Hạn mức và nợ quá hạn** (hổ phách): vai trò được vượt hạn mức (ô chọn vai trò); công tắc chặn hoá đơn bán khi khách nợ
  quá hạn; khi bật, dải phụ "Vai trò được bỏ qua chặn nợ quá hạn".
- **Sổ và báo cáo** (tím): bốn công tắc; **khoảng tuổi nợ** vẽ thành các ô số nhỏ (30, 60, 90, 120) cộng nút "+ Mốc", dưới
  là các chip xem trước khoảng "0 đến 30", "31 đến 60", … "trên 120 ngày" màu từ xanh lá tới hồng (bảng màu biểu đồ, theo
  tuổi); lưu vẫn là chuỗi "30, 60, 90, 120"; ô để trống hay không phải số nguyên thì viền đỏ và có câu lỗi dưới dòng; thứ tự mốc không bị kiểm (ERPNext không kiểm, `accounts_receivable.py:65`). Hai ô độ dài ghi chú
  là ô số hẹp có đơn vị "ký tự" trong ô, gợi ý "0 là không giới hạn".

#### Tab Sơ đồ tài khoản

- **Thẻ "Hệ thống tài khoản đang dùng"** luôn có: bốn ô số trên một hàng (điện thoại xếp dọc): Tài khoản 196; Trung tâm chi
  phí 12; Dựng từ sơ đồ "Việt Nam, Thông tư 99/2025"; Bút toán đã ghi là chip "Chưa có" (xanh lá) hoặc "Đã có" (hổ phách).
  Góc phải "Mở hệ thống tài khoản".
- **Đã có bút toán**: thẻ thứ hai có ô khoá hổ phách, tên "Nạp lại hệ thống tài khoản", câu "Không nạp lại được vì sổ đã có
  bút toán. Nạp lại sẽ xoá các tài khoản mà bút toán đang dùng." và việc làm được (sửa từng tài khoản) với nút viền "Mở hệ
  thống tài khoản". Không còn trang trống.
- **Chưa có bút toán**: thẻ "Nạp lại hệ thống tài khoản" là **ba bước đánh số** dọc: (1) Chọn nguồn: hai thẻ chọn cạnh
  nhau (điện thoại xếp dọc), "Mẫu có sẵn" với ô chọn mẫu ghi cả số tài khoản, "Từ tệp CSV hoặc Excel" với vùng thả tệp, tên
  tệp đã chọn, số dòng, "Chọn tệp khác" và "Tải tệp mẫu (8 cột)"; (2) Xem trước: **tự chạy ngay khi chọn mẫu hoặc chọn
  tệp** (kể cả kéo thả tệp vào vùng thả), không cần bấm; nút "Xem trước lại" chỉ để chạy lại cùng nguồn; đang chạy thì bước 2
  là dòng xương và chữ "Đang đọc 190 dòng…"; một hàng chip tóm tắt "190 tài khoản", "5 gốc", "2 lỗi" (hồng), "Điền 14 tài khoản mặc định" (xanh lá), danh sách
  lỗi viền đỏ nhạt (Dòng, câu lỗi theo luật mục 3 của "UI fixes after U5", "Xem trong cây" cuộn cây tới dòng ấy), rồi cây
  xem trước chỉ đọc cao tối đa 360px, số hiệu màu theo gốc, dòng lỗi nền đỏ nhạt; (3) Nạp: một câu nói sẽ xoá bao nhiêu,
  tạo bao nhiêu, điền những gì. Chân thẻ: lý do khoá nút ("Sửa 2 lỗi trong tệp rồi chọn lại tệp để nạp.") bên trái, nút
  chính "Nạp hệ thống tài khoản" bên phải; còn lỗi thì nút xám (nút tắt kiểu chung của app). Bấm nút thì hộp xác nhận như
  hiện nay (mặc định là Huỷ), có thêm câu "Không hoàn tác được. Khi sổ chưa có bút toán, nạp lại lần nữa vẫn được."
- **Chọn lại tệp sau khi sửa**: bản xem trước mới so với bản trước và nói ngay ở hàng chip: "Đã hết 2 lỗi" (xanh lá) hoặc
  "Còn 1 lỗi, mới thêm 1" (hồng); lỗi còn lại vẫn có dòng và "Xem trong cây".
- **Đang nạp**: nút thành "Đang nạp…", ba bước mờ đi không sửa được; rời trang lúc này hỏi lại. **Nạp xong**: thẻ ba bước
  thu lại thành một dòng xanh lá "Đã nạp 190 tài khoản và 3 trung tâm chi phí. Đã điền 14 tài khoản mặc định ở tab Công ty."
  với nút chữ "Xem tab Công ty"; thẻ tình trạng cập nhật số; ở tab Công ty các dòng vừa được điền có chữ "Vừa điền" thay cho
  "Đã sửa" tới lần tải trang sau. **Nạp lỗi** (server từ chối): giữ nguyên ba bước, lỗi hiện ở chân thẻ bằng câu của server,
  không xoá gì (server làm trong một transaction).

#### Tab Khoá sổ

- **Thẻ tình trạng** ở đầu: ô khoá tím, câu lớn "Sổ đã khoá đến hết ngày 31/10/2026" (ngày màu tím), câu phụ nói hệ quả và
  vai trò được miễn. Dưới là **dải 12 tháng** của năm tài chính chứa hôm nay (đọc từ danh mục Năm tài chính): tháng đã khoá
  nền tím nhạt, tháng hiện tại viền `--primary`, tháng còn mở viền mảnh; chú thích ba loại. Điện thoại: hai hàng sáu tháng.
  Chưa khoá thì câu lớn là "Sổ chưa khoá" và dải không tô tháng nào. Năm tài chính không chia tháng tròn (năm ngắn) thì dải
  chia theo tháng dương lịch trong khoảng của năm. Chưa có năm tài chính nào chứa hôm nay: không vẽ dải, thay bằng một câu
  "Chưa có năm tài chính cho năm 2026" và liên kết tới danh mục Năm tài chính.
- **Mỗi ô tháng là một nút** (chữ T1…T12, `aria-label` "Khoá đến hết tháng 9/2026"): bấm thì điền ngày cuối tháng ấy vào ô
  ngày, như ba nút nhanh. Ô ngày, nút nhanh và ô tháng đều chỉ sửa bản nháp; chưa lưu thì dải **xem trước**: tháng sẽ khoá
  thêm sọc tím viền đứt, tháng sẽ mở lại sọc hổ phách viền đứt, chú thích thêm "Sẽ khoá khi lưu" hoặc "Sẽ mở lại khi lưu".
  Thanh lưu nói bằng lời thường: "Khoá thêm tháng 11/2026. Từ khi lưu, chứng từ ngày 01/11 đến 30/11/2026 không ghi, sửa,
  huỷ được, trừ vai trò Kế toán trưởng." hoặc "Mở lại tháng 10/2026…". Câu lớn ở đầu thẻ vẫn nói tình trạng **đã lưu**.
- **Mở lại** (ngày mới sớm hơn ngày đang khoá, hoặc xoá ngày): bấm Lưu thì hộp xác nhận "Mở lại tháng 10/2026?" nói khoảng
  ngày được mở, ai sửa được, cách khoá lại; hai nút "Giữ khoá" (mặc định có focus) và "Mở lại tháng 10" (màu `--destructive`).
  Khoá thêm không hỏi. Lưu xong có "Hoàn tác" như mọi tab (hoàn tác một lần mở lại là khoá lại, không hỏi).
- **Thẻ "Đổi ngày khoá sổ"**: dòng "Khoá sổ đến hết ngày" (ô ngày có × trong ô, ba nút nhanh "Hết tháng trước", "Hết quý
  trước", "Hết năm 2025" điền ngày), dòng "Vai trò được ghi vào kỳ đã khoá". Lùi ngày về trước ngày đang khoá thì hỏi xác
  nhận như hiện nay.
- **Thẻ "Thay đổi gần đây"**: ba dòng mới nhất từ nhật ký: ảnh đại diện, "Super Admin đổi ngày khoá sổ", giá trị cũ gạch
  ngang → giá trị mới, giờ "28/11/2026 lúc 03:52" theo định dạng ngày của app. "Xem Nhật ký" ở đầu thẻ.

#### Trạng thái chung của bốn tab

- **Đang tải**: xương đúng bố cục: đầu thẻ và ba dòng mỗi thẻ, mục lục xương; không xoay giữa trang.
- **Lỗi tải**: một dòng lỗi trong khung, nút "Thử lại" (như `SettingsError` hiện nay).
- **Lỗi lưu**: lỗi gắn ở dòng của ô (chữ đỏ dưới ô, viền ô đỏ), trang cuộn tới dòng lỗi đầu tiên, mục lục nhóm ghi "lỗi 1"
  màu đỏ; lỗi không thuộc ô nào hiện trong thanh lưu.
- **Chỉ đọc** (`read` không có `update`): ô thành chữ (xem ô liên kết chỉ đọc), công tắc thành chữ Có/Không, không có thanh
  lưu, các nút nạp và nút nhanh ẩn. Mục lục vẫn có.

### Luồng thao tác

Năm luồng chính, đếm từ lúc đã ở trang Cài đặt hệ thống › Kế toán (trừ khi ghi khác). "Bấm" là một lần bấm chuột hoặc chạm;
gõ chữ không tính. "Hiện nay" là cách app đang chạy (đã chụp trong `audit/`).

| Luồng | Hiện nay | Sau khi làm lại | Lỗi tránh được |
| --- | --- | --- | --- |
| 1. Đổi một tài khoản mặc định | 3 bấm, cộng cuộn tìm ô (390: khoảng 3 màn) | 3 bấm; hoặc 0 bấm bằng phím (`/`, gõ, Enter, Enter, gõ, Enter, Ctrl S) | chọn nhầm gốc, không biết đổi ảnh hưởng gì, lưu nhầm không lùi được |
| 2. Tìm một cài đặt không biết ở tab nào | tới 4 bấm tab, cộng cuộn qua 45 dòng | 1 bấm (hoặc phím `/`) và 1 bấm kết quả; từ trang khác: Ctrl K, gõ, Enter | bỏ sót vì cài đặt nằm tab khác |
| 3. Lưu gặp lỗi rồi rời trang | lưu, tự tìm ô lỗi (không cuộn tới), sửa, rời trang: hộp chỉ có Bỏ hoặc Tiếp tục sửa, muốn giữ thì Tiếp tục sửa, Lưu, rồi bấm tab lại | lưu, trang tới thẳng ô lỗi, sửa, bấm tab, "Lưu rồi đi"; bớt 2 bấm | mất thay đổi khi rời trang, không thấy lỗi nằm ở ô mình không sửa |
| 4. Nạp sơ đồ từ tệp có lỗi rồi sửa | chọn nguồn, chọn tệp, Xem trước, sửa tệp, chọn tệp, Xem trước, Nạp, xác nhận: 8 bấm | chọn tệp (tự xem trước), sửa tệp, Chọn tệp khác (tự xem trước, nói "Đã hết 2 lỗi"), Nạp, xác nhận: 5 bấm | không biết lỗi nằm đâu trong cây, nạp bản cũ chưa xem lại |
| 5. Khoá sổ hết tháng trước, rồi mở lại một tháng | khoá: mở lịch, lùi tháng, chọn ngày, Lưu: 4 bấm; mở lại: 5 bấm (thêm xác nhận) | khoá: bấm ô tháng (hoặc nút nhanh), Lưu: 2 bấm; mở lại: bấm ô tháng, Lưu, xác nhận: 3 bấm | khoá nhầm ngày, không thấy kỳ nào sẽ mở |

#### Luồng 1: đặt hoặc đổi một tài khoản mặc định

Ví dụ: đổi tài khoản doanh thu từ 511 sang 5111.

1. Tab Công ty. Ở 1440, mục lục bên trái bấm "Doanh thu và chi phí" thì cuộn tới nhóm (không tính vào số bấm vì có thể cuộn
   tay). Dòng "Tài khoản doanh thu" có câu gợi ý "Gốc Doanh thu."; chưa chắc ô này để làm gì thì bấm "Giải thích" (đọc, không
   đổi gì).
2. Bấm ô (1). Danh sách mở ngay dưới ô, con trỏ ở ô tìm, dòng đầu nói danh sách lọc gì ("Doanh thu, chỉ tài khoản chi
   tiết"), dòng đang chọn có ✓. Gõ "5111": danh sách lọc theo từng phím (chờ 150ms rồi gọi server; đang gọi thì dòng xương
   trong danh sách, không xoá kết quả cũ).
3. Bấm "5111 Doanh thu bán hàng hoá" (2). Ô đóng, hiện "5111" xanh lá (gốc Doanh thu) và tên. Dòng tô nền `--accent`, sau
   nhãn có "Đã sửa", dưới ô có "Trước khi sửa: ~~511 Doanh thu bán hàng và cung cấp dịch vụ~~"; mục lục ghi "đã sửa 1"; thanh
   lưu hiện ở đáy "Đã sửa 1 ô, Doanh thu và chi phí".
4. Bấm Lưu hoặc Ctrl S (3). Nút thành "Đang lưu…"; xong thì thanh lưu đi, dòng hết tô, thông báo "Đã lưu 1 ô của tab Công
   ty. Hoá đơn lập từ giờ dùng 5111 Doanh thu bán hàng hoá. Chứng từ đã ghi sổ giữ nguyên." với "Hoàn tác".

- **Lối lui**: trước khi lưu, × trong ô thì ô trống (không phải trả về giá trị cũ); muốn trả về giá trị cũ thì chọn lại nó
  (dòng hết "Đã sửa" vì giá trị bằng bản đã lưu) hoặc "Bỏ thay đổi" cho cả tab. Sau khi lưu: "Hoàn tác" trong 10 giây; sau
  đó Nhật ký có giá trị cũ.
- **Trống**: chưa đặt thì ô ghi "Chọn tài khoản…". Hệ thống không có tài khoản nào hợp bộ lọc thì câu hổ phách "Hệ thống chưa
  có tài khoản loại …" và liên kết mở Hệ thống tài khoản; danh sách mở ra thì ghi cùng câu ấy thay cho danh sách trống. Gõ
  không khớp: "Không có tài khoản nào khớp “5119” trong Doanh thu, chỉ tài khoản chi tiết."
- **Đang tải trang**: xương đúng bố cục, không xoay giữa trang. **Lỗi tải danh sách**: dòng "Không tải được danh sách. Thử
  lại" trong danh sách, ô giữ giá trị. **Lỗi lưu**: xem luồng 3.
- **Phím**: Tab tới ô; Enter, Space hoặc Alt ↓ mở danh sách; gõ để lọc; ↑ ↓ chọn; Enter nhận; Esc đóng không đổi; Delete khi
  ô đang focus và có × thì bỏ chọn; Ctrl S (⌘S) lưu.
- **Chạm ở 390**: ô cao 44px, × và mũi tên 28px trong ô cách nhau 4px; chạm ô thì danh sách mở thành tấm từ đáy, ô tìm ở trên
  tấm, bàn phím bật; mỗi dòng cao tối thiểu 44px, tên dài xuống dòng. Thanh lưu cố định đáy, hai nút chia đôi hàng, trang có
  đệm dưới để dòng cuối không bị che.
- **Người không làm kế toán**: số hiệu màu theo loại gốc (131 xanh dương Tài sản, 331 cam Nợ phải trả…) cho biết chọn đúng
  loại hay không mà không cần nhớ hệ thống tài khoản; "Giải thích" nói ô dùng để làm gì, đổi thì cái gì đổi, có ví dụ.
- **So với hiện nay**: số bấm như cũ. Bớt được: cuộn tìm ô (mục lục, hoặc ô tìm); đoán ô này để làm gì; nhớ giá trị cũ để
  lùi lại; số hiệu trôi giữa hai dòng khi tên dài; × ngoài ô bị tưởng là xoá dòng.

#### Luồng 2: tìm một cài đặt khi không biết nó ở tab nào

Ví dụ: "làm tròn" (có ở tab Công ty và tab Thiết lập).

1. Bấm ô "Tìm cài đặt" ở đầu trang (1), hoặc gõ `/` ở bất cứ đâu trên trang khi con trỏ không nằm trong một ô nhập.
2. Gõ "lam tron". Kết quả hiện theo từng phím, không gọi server (danh mục ô có sẵn ở trình duyệt; giá trị đang đặt lấy từ dữ
   liệu các tab đã tải; tab chưa tải thì giá trị để trống, không chờ). Bốn kết quả gom theo tab, kết quả đầu tô sẵn.
3. Bấm "Làm tròn thuế theo từng dòng" (2), hoặc ↓ rồi Enter. Trang chuyển sang tab Thiết lập, cuộn dòng ấy vào giữa, viền
   xanh và chữ "Kết quả tìm “làm tròn”" trong 4 giây, con trỏ ở công tắc (Space để bật).

- **Từ trang khác của app**: Ctrl K, gõ "làm tròn", nhóm "Cài đặt" có cùng bốn kết quả, Enter: mở trang Kế toán đúng tab, đúng
  dòng.
- **Không khớp**: "Không có cài đặt nào khớp “…”. Thử số hiệu tài khoản hoặc một từ khác." và "Tìm trong toàn app (Ctrl K)".
- **Lối lui**: Esc đóng danh sách và giữ chữ đã gõ; Esc lần hai xoá chữ. Nút Back của trình duyệt về tab trước (đổi tab là đổi
  route). Tab đang có thay đổi chưa lưu thì trước khi chuyển hộp rời trang hỏi (luồng 3).
- **Chạm ở 390**: ô tìm rộng hết dưới tên module; chạm thì tấm toàn màn hình, ô tìm trên cùng, bàn phím bật, kết quả hai
  dòng cao tối thiểu 44px (giá trị đang đặt xuống dòng dưới); chạm kết quả thì tấm đóng và trang cuộn tới dòng.
- **So với hiện nay**: hiện không có tìm; phải mở lần lượt tới 4 tab và đọc 26 + 19 dòng cùng hai trang Sơ đồ, Khoá sổ. Giờ 2
  bấm từ trang này, hoặc chỉ phím từ bất cứ đâu.

#### Luồng 3: lưu, lưu bị lỗi, rời trang khi chưa lưu

Ví dụ: đã đổi tài khoản doanh thu và bật "Ghi tiền trả trước vào tài khoản riêng". Trong lúc đang sửa, một người khác tắt mẫu
điều khoản thanh toán mà công ty đang dùng. Server từ chối lưu khi một ô trỏ tới mẫu đã tắt, **kể cả ô mình không sửa**
(`server/accounting/company.ts`, `ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID`). Sau đó định sang tab Khoá sổ.

1. Bấm Lưu (1). Server từ chối: thanh lưu vẫn còn, chữ phụ có nút chữ đỏ "1 ô cần sửa trước khi lưu"; trang cuộn tới dòng
   "Mẫu điều khoản thanh toán" ở nhóm Công nợ (dù nó không có chữ "Đã sửa"), viền ô đỏ, dưới ô "Mẫu này vừa bị tắt ở danh
   mục Mẫu điều khoản thanh toán, nên chưa lưu được. Chọn mẫu khác hoặc bỏ chọn."; con trỏ ở ô; mục lục "lỗi 1" ở Công nợ.
   Các giá trị đang sửa giữ nguyên.
2. Bấm ô, chọn mẫu khác (2), hoặc bấm × trong ô (1). Lỗi của ô biến mất ngay khi giá trị đổi.
3. Bấm tab "Khoá sổ" (1). Hộp hỏi "Còn 4 ô chưa lưu ở Công nợ, Doanh thu và chi phí, Trả trước và đối trừ" với "Lưu rồi đi",
   "Bỏ thay đổi", "Ở lại". Bấm "Lưu rồi đi" (1): lưu, sang tab Khoá sổ, thông báo "Đã lưu 4 ô của tab Công ty" có "Hoàn tác"
   (thông báo đi theo sang tab mới, Hoàn tác vẫn dùng được). Lưu bị từ chối thì hộp đóng, ở lại, lỗi hiện như bước 1.

- **Lỗi trình duyệt thấy trước**: những gì trình duyệt tự biết (ví dụ một mốc tuổi nợ không phải số nguyên) báo ngay ở dòng
  khi rời ô, và nút Lưu vẫn bấm được: bấm thì cuộn tới lỗi như bước 1 thay vì gửi đi. Không có nút Lưu xám không lý do.
- **Lối lui**: "Bỏ thay đổi" ở thanh lưu (không hỏi, vì giá trị đã lưu không đổi và Nhật ký vẫn còn); "Ở lại" trong hộp;
  "Hoàn tác" sau khi lưu.
- **Đang lưu**: nút Lưu "Đang lưu…" và khoá; các ô vẫn đọc được nhưng không sửa được tới khi có kết quả. Mạng hỏng: "Không
  gửi được. Kiểm tra mạng rồi bấm Lưu lại." trong thanh lưu, không mất gì.
- **Phím**: Ctrl S lưu ở mọi chỗ trong trang, kể cả khi con trỏ trong ô; Esc không đóng thanh lưu; trong hộp rời trang, Enter
  là "Ở lại" (nút có focus).
- **Chạm ở 390**: lỗi cuộn tới giữa màn, không nằm dưới thanh lưu (trang có đệm dưới); hộp rời trang ba nút xếp dọc, rộng hết.
- **Người không làm kế toán**: câu lỗi nói chuyện gì đã xảy ra và việc làm được, gọi đúng tên danh mục, không dùng mã lỗi.
- **So với hiện nay**: hiện lỗi chỉ gắn vào ô mà không cuộn tới, nên lỗi ở một ô không sửa nằm ngoài màn thì người dùng chỉ
  thấy lưu không được; hộp rời trang chỉ có "Bỏ thay đổi" và "Tiếp tục sửa", nên muốn giữ thay đổi phải Ở lại, Lưu, rồi bấm
  tab lần nữa. Bớt 2 bấm và bỏ được lần mất thay đổi vì bấm nhầm "Bỏ".

#### Luồng 4: nạp sơ đồ tài khoản từ tệp có lỗi rồi sửa

Chỉ làm được khi sổ chưa có bút toán. Ví dụ: tệp `he-thong-tk-2026.xlsx` 190 dòng, dòng 52 ghi tài khoản cha không có, dòng
117 thiếu loại gốc.

1. Tab Sơ đồ tài khoản. Thẻ trên cùng nói hệ thống đang có gì (196 tài khoản, 12 trung tâm chi phí, dựng từ mẫu nào, bút toán
   "Chưa có"). Bước 1 chọn sẵn "Mẫu có sẵn".
2. Bấm vùng thả của "Từ tệp CSV hoặc Excel" (1) và chọn tệp trong hộp của hệ điều hành (1), hoặc kéo thả tệp vào vùng (0 bấm).
   Nguồn tự chuyển sang tệp. Bước 2 tự chạy: "Đang đọc 190 dòng…" rồi chip "190 tài khoản", "5 gốc", "2 lỗi", danh sách lỗi
   có số dòng và câu theo đúng tên trong tệp, cây xem trước tô đỏ dòng lỗi. Chân thẻ: "Sửa 2 lỗi trong tệp rồi chọn lại tệp để
   nạp."; nút Nạp xám.
3. Bấm "Xem trong cây" ở lỗi dòng 52 (không bắt buộc): cây cuộn tới "3388", mở các nhánh cha, dòng đỏ nhấp một lần.
4. Sửa tệp trong Excel. Bấm "Chọn tệp khác" (1) và chọn tệp đã sửa (1). Xem trước tự chạy lại; hàng chip nói "Đã hết 2 lỗi"
   (xanh lá) và "Điền 14 tài khoản mặc định"; bước 3 nói sẽ xoá 196, tạo 190, điền 14. Nút Nạp sáng.
5. Bấm "Nạp hệ thống tài khoản" (1). Hộp xác nhận nói lại con số và "Không hoàn tác được. Khi sổ chưa có bút toán, nạp lại lần
   nữa vẫn được."; nút có focus là Huỷ. Bấm "Nạp" (1). "Đang nạp…"; xong: dòng xanh "Đã nạp 190 tài khoản và 3 trung tâm chi
   phí. Đã điền 14 tài khoản mặc định ở tab Công ty." và "Xem tab Công ty".

- **Lối lui**: trước khi nạp, mọi bước chỉ là xem trước, không ghi gì; chọn lại "Mẫu có sẵn" là bỏ tệp. Sau khi nạp: không hoàn
  tác (nói trước ở hộp xác nhận), nhưng nạp lại được khi chưa có bút toán. Nạp hỏng giữa chừng thì không có gì thay đổi
  (server nạp trong một transaction).
- **Trống, lỗi**: tệp không đọc được (sai định dạng, thiếu cột) là một lỗi duy nhất ở bước 2: "Tệp thiếu cột Loại gốc. Tải tệp
  mẫu (8 cột) để xem đúng cột." Lỗi xem trước do server (mạng): "Không đọc được tệp. Thử lại" với nút Thử lại.
- **Phím**: vùng thả là một nút (Enter, Space mở hộp chọn tệp); danh sách lỗi đi bằng Tab; "Xem trong cây" chuyển focus vào
  dòng của cây.
- **Chạm ở 390**: hai thẻ nguồn xếp dọc; danh sách lỗi một cột (số dòng trên, câu dưới, nút "Xem trong cây" cao 44px); cây cao
  tối đa 360px cuộn riêng; nút Nạp rộng hết. Không có kéo thả trên điện thoại; chạm vùng thả mở hộp chọn tệp.
- **Người không làm kế toán**: đầu thẻ nói "Xoá 196 tài khoản hiện có rồi dựng lại… Chỉ làm được khi sổ chưa có bút toán";
  câu lỗi gọi tài khoản bằng số hiệu và tên trong tệp, không bằng mã nội bộ.
- **So với hiện nay**: bớt 3 bấm (không còn bấm Xem trước sau mỗi lần chọn nguồn, không phải bấm chọn kiểu nguồn trước khi
  chọn tệp); biết ngay lần chọn lại đã hết lỗi chưa; tìm được dòng lỗi trong cây.
- **Đã có bút toán**: không có ba bước; thẻ khoá nói vì sao và việc làm được (sửa từng tài khoản), nút "Mở hệ thống tài
  khoản". Không có nút xám không giải thích.

#### Luồng 5: khoá sổ rồi mở lại một kỳ

Ví dụ: đang khoá đến 31/10/2026; hôm nay 28/11/2026.

1. Tab Khoá sổ. Câu lớn "Sổ đã khoá đến hết ngày 31/10/2026", dải 12 tháng: T1 đến T10 tím, T11 viền xanh (tháng hiện tại).
2. Khoá thêm tháng 11 vì đã chốt xong số tháng 11: bấm ô "T11" trên dải (1). (Ba nút nhanh dùng cho trường hợp thường gặp
   là khoá hết tháng, quý, năm vừa qua; nút nào cho đúng ngày đang có trong ô thì mờ và có chữ phụ "đang chọn", như "Hết
   tháng trước" ở ví dụ này.) Ô ngày thành 30/11/2026, dòng "Đã
   sửa", T11 sọc tím viền đứt, chú thích "Sẽ khoá khi lưu"; thanh lưu "Khoá thêm tháng 11/2026. Từ khi lưu, chứng từ ngày 01/11
   đến 30/11/2026 không ghi, sửa, huỷ được, trừ vai trò Kế toán trưởng."
3. Bấm Lưu (1). Không hỏi (khoá thêm). Câu lớn đổi thành "đến hết ngày 30/11/2026", T11 tím, tab ghi "Khoá sổ đến 30/11";
   thông báo có "Hoàn tác". Nhật ký trong thẻ "Thay đổi gần đây" có dòng mới ở đầu.
4. Cần sửa một hoá đơn ngày 20/11: bấm ô "T10" (1) (khoá đến hết tháng 10). T11 sọc hổ phách viền đứt, "Sẽ mở lại khi lưu";
   thanh lưu "Mở lại tháng 11/2026. Chứng từ ngày 01/11 đến 30/11/2026 sẽ ghi, sửa, huỷ được trở lại." Bấm Lưu (1). Hộp "Mở lại
   tháng 11/2026?" nói khoảng ngày, ai sửa được, cách khoá lại; focus ở "Giữ khoá". Bấm "Mở lại tháng 11" (1). Mockup
   `&reopen` vẽ cùng tình huống một tháng sớm hơn (từ 31/10 về 30/09).

- **Lối lui**: trước khi lưu: bấm lại ô tháng cũ hoặc "Bỏ thay đổi"; trong hộp: "Giữ khoá" hoặc Esc. Sau khi lưu: "Hoàn tác"
  trong 10 giây (khoá lại ngày cũ, không hỏi); sau đó đặt lại ngày cũ bằng ô tháng.
- **Trống**: chưa khoá bao giờ: "Sổ chưa khoá", dải không tô, nút nhanh đều dùng được. Không có năm tài chính chứa hôm nay:
  không có dải, có câu và liên kết tới danh mục Năm tài chính; ô ngày và nút nhanh vẫn dùng được.
- **Lỗi**: server từ chối (ví dụ không có quyền) thì lỗi ở dòng ngày, dải trở về trạng thái đã lưu sau khi bấm "Bỏ thay đổi".
- **Phím**: dải tháng là một nhóm nút; Tab vào nhóm, ← → đi giữa tháng, Enter chọn; ô ngày gõ được "30/11/2026"; Ctrl S lưu.
- **Chạm ở 390**: dải hai hàng sáu tháng, mỗi ô cao 40px rộng khoảng 54px (đủ chạm); nút nhanh xuống hàng dưới ô ngày, cao
  44px; hộp xác nhận hai nút chia đôi hàng.
- **Người không làm kế toán**: câu lớn và thanh lưu nói bằng ngày và việc ("không ghi, sửa, huỷ được chứng từ ngày…"), không
  dùng chữ "đóng băng" hay tên trường.
- **So với hiện nay**: khoá bớt 2 bấm (không phải mở lịch và lùi tháng), mở lại bớt 2 bấm; thấy trước tháng nào sẽ khoá hay mở
  thay vì tự suy từ một ngày; hộp mở lại nói khoảng ngày cụ thể.

#### Phím tắt của trang

| Phím | Ở đâu | Làm gì |
| --- | --- | --- |
| `/` | cả trang, khi không gõ trong ô | đặt con trỏ vào ô Tìm cài đặt |
| Ctrl K (⌘K) | cả app | bảng lệnh, có nhóm Cài đặt |
| Ctrl S (⌘S) | trang có thay đổi | lưu |
| Enter, Space, Alt ↓ | ô liên kết | mở danh sách |
| ↑ ↓, Enter, Esc | danh sách, kết quả tìm | chọn, nhận, đóng |
| Delete | ô liên kết có × | bỏ chọn |
| ← → | dải tháng | đi giữa tháng |

Phím chỉ ghi trên giao diện ở máy có chuột (`<kbd>` ẩn khi `pointer: coarse`).

### Ghi chú ngoài phạm vi (từ ảnh đã chụp trước khi thu hẹp, để phiên sau dùng)

- Cây tài khoản: số hiệu ở cột riêng trống (đang có phiên vá), "Mở hết, Gập hết" icon không chữ; cột Trạng thái "Đang
  dùng" ở mọi dòng là nhiễu: trạng thái bình thường không cần nhãn.
- Ngăn bản ghi tài khoản: tiêu đề chỉ "Tiền mặt" không có "111"; chữ "không bắt buộc" cạnh nhiều nhãn; × ngoài ô (sẽ hết
  khi `CatalogPicker` đổi).
- Ngăn phiếu kế toán: nhiều dòng "Chưa đặt" cho ô trống; cột Nợ/Có của bảng dòng có số không thẳng với tiêu đề căn phải.
- Trang chủ phân hệ: ba ô số đếm danh mục (196 tài khoản…) không giúp việc gì; mọi ô biểu tượng cùng màu xanh lá.

**Việc B đã dựng (2026-11-29, trong phiên R2-B).** Đã làm: đầu báo cáo 40px với `?` (mô tả và các thuật ngữ nằm trong hộp đó), phân trang bằng số cho Sổ cái, Sổ công nợ, Tuổi nợ và Bảng kê thuế (`usePagedReport`, `page` và `pageSize` trên URL, 50/100/200), cắt trang ở server không cắt ngang nhóm (nhóm quá lớn lặp đầu nhóm kèm "(tiếp)"), `age-bar.tsx` thành tab khoảng tuổi (cắt theo `slice` ở server), dải bốn số, Sổ cái một dòng mỗi hàng với ba kiểu theo bề rộng chỗ (Diễn giải và Đối tượng co giãn, có `title` khi bị cắt, kéo đổi độ rộng), Bảng cân đối không cuộn ngang ở 1024, hết "Tải thêm" trong Kế toán, test trang sâu trên PostgreSQL (100 000 dòng: p95 160 ms, 204 ms và 32 ms cho ba ca sâu, không Seq Scan). **Khác thiết kế:** (1) `filter-bar.tsx` CHƯA gỡ: hàng tham số vẫn là `ReportFilterBar`, chỉ đổi nút Lọc thành nút phụ; thay bằng `ListToolbar` (kèm "Về mặc định" và "Lưu bộ lọc" cho báo cáo) còn là việc dở. (2) Dải bốn số ở dưới 640px xếp hai hàng hai ô, vì bốn ô một hàng ở 390 cắt chữ. (3) Không có bộ nhớ đệm 60 giây cho Tuổi nợ: mỗi trang tính lại kết quả (trần 50 000 dòng). (4) Bảng kê thuế không có chip "Đã huỷ" vì chỉ lấy hoá đơn đã duyệt. (5) Bảng cân đối bỏ phân trang theo đề bài.

**Việc B2 đã dựng (2026-11-29, trong phiên R2-B2).** Làm nốt năm điểm "khác thiết kế" của đoạn trên và các mục của đề B2: (1) hàng tham số mọi báo cáo (Sổ cái, Sổ chi tiết công nợ, Bảng cân đối, Tuổi nợ, Bảng kê thuế) là `ReportToolbar`: một hàng điều khiển trước số liệu (ở 390 chỉ có ngày, Lọc, ⋯; điều kiện, tuỳ chọn và công tắc nằm trong Lọc), đang áp dụng hiện bằng chip, kèm "Về mặc định" và "Lưu bộ lọc" (bộ lọc đã lưu theo người, id `accounting.reports.<báo cáo>.views`); `filter-bar.tsx` còn lại cho trang đối chiếu (việc C); (2) nút đồng bộ bốn bậc, hết nút viền xanh; (3) Bảng kê thuế có chip "Đã huỷ" (dòng huỷ gạch số, không cộng vào tổng); (4) Tuổi nợ có cache 60 giây mỗi tiến trình (`result-cache.ts`, ghi sổ trong cùng tiến trình xoá ngay, xuất Excel không đọc, ghi ở architecture.md mục 7); (5) Sổ cái gộp trang 3: p95 792 ms xuống 212 ms trên PostgreSQL 100 000 dòng (tổng theo nhóm tính một lần mỗi yêu cầu), ca đo nay tên `deep:` nên ngưỡng 300 ms áp cho nó; (6) Playwright hai bộ báo cáo chạy đủ, trừ luồng 7 ở 390 mà thiết kế bỏ qua (điện thoại vẽ thẻ, không có đầu cột); (7) chữ bị cắt ở Sổ cái: `CutText` có tooltip khi rê chuột và khi chạm giữ 450 ms, kéo độ rộng cột thật sự rộng ra (cột người dùng đã kéo không bị ẩn tự động), ở 1440 có thanh bên bố cục hai dòng khi chỗ dưới 1200px: ô bị cắt trên trang 50 dòng từ 84 trên 337 (25 %) xuống 44 trên 300 (15 %); (8) phân trang bằng số trang, một trang thì không vẽ; (9) dải số của Sổ cái bỏ hai ô số dư khi chưa chọn tài khoản; (10) danh sách hoá đơn ở 390: chip điều kiện một dòng cuộn ngang cạnh "Về mặc định", gợi ý tìm kiếm không bị cắt, hàng tab có vệt mờ ở mép. Lỗi cảnh báo Base UI "expected a native button" của `ToolbarOverlay` (trigger không phải nút) đã sửa bằng `nativeButton`. Chưa kiểm: trạng thái lỗi và tải ở mọi bề rộng bằng tay (chỉ có trong test), Sổ cái gộp theo đối tượng trên PostgreSQL ở trang sâu, hộp ngày ở 390 ẩn biểu tượng lịch để chữ không bị cắt.

### Kế hoạch build

**Trạng thái (2026-11-29): việc A đã build** (commit ghi ở `git log`, tiêu đề "Accounting R2-A"). Có: `client/components/list-toolbar/` (tab nhanh tắt được, chip bật tắt, thêm điều kiện, bộ lọc đã lưu, về mặc định), `DataTable` nhận `quickTabs`, `toggles`, `savedViews`; ba danh sách chứng từ (hoá đơn bán và mua, chứng từ thanh toán, phiếu kế toán) dùng nó; server `includeCancelled`; bánh răng cột đè lên đầu ô cuối thay cho cột 40px riêng. Khác thiết kế: ô biểu tượng của đầu trang gọn là 32px (IconTile không có cỡ 36); nút cuộn cột nằm cuối hàng tìm kiếm khi có tab; dưới 640px chip công tắc rơi xuống dưới hàng tab. Cách tắt tab nhanh và luật: `.agents/rules/components.md`, mục "The list toolbar". B, C, D chưa làm.

Chia bốn phiên build, mỗi phiên một ngữ cảnh mới (Sonnet, mức vừa). Phiên A và B chạy song song; C và D chạy sau khi A
và B đã commit. Mỗi phiên: chỉ `git add` tệp của mình, commit tiếng Anh, không push; `tsc`, eslint, vitest và Playwright
chạy lần lượt trong `flock /tmp/erp2-heavy.lock`, eslint chỉ trên tệp vừa sửa.

**Kiểm trên trình duyệt (mọi phiên có giao diện)**: đăng nhập tài khoản kiểm (`/root/.config/erp2-e2e.env`, không in ra),
mở `/main/settings/accounting/company`, `/settings`, `/chart`, `/closing` ở 1440, 1024, 768 (cảm ứng), 390 (cảm ứng),
mỗi bề rộng cả nền sáng và nền tối (Playwright `colorScheme`), và một lần ở 1850. So từng ảnh với ảnh mockup cùng tab
cùng bề rộng (`storage/ui-workflow/accounting-redo/mock/`). Trạng thái phải mở: ô tài khoản đang mở danh sách; một ô có
tên dài ("511 Doanh thu bán hàng và cung cấp dịch vụ") ở 390; sửa hai ô rồi xem thanh lưu và dòng "Đã sửa" (rồi "Bỏ thay
đổi", không lưu); bật công tắc trả trước để thấy dải phụ (rồi bỏ); tab Sơ đồ khi đã có bút toán; tab Khoá sổ. Không lưu dữ
liệu thật; nếu buộc phải lưu để kiểm thì trả lại giá trị cũ ngay sau đó và ghi vào báo cáo.

| Phiên | Việc | Tệp | Tầng |
| --- | --- | --- | --- |
| A | Ô liên kết mới | `client/components/catalog-picker.tsx`; `client/theme/themes/compact.css`, `default.css` (token `--root-*`); tuyến và dịch vụ trả lựa chọn liên kết (`server/routes/documents.ts`, chỗ dựng `{id, name, number, active}`) thêm `rootType` cho đích `account`; `tests/client/catalog-picker.test.tsx`; test server của tuyến options | chung |
| B | Khung trang form, bộ dòng cài đặt, tìm cài đặt, lưu và rời trang | `client/pages/settings/settings-module-page.tsx` (`layout`, `tabHints`, chỗ đặt ô tìm `headerEnd`); thư mục mới `client/components/settings-form/` (`SettingsGroup`, `SettingRow` có `explain`, `SwitchSettingRow`, `ChoiceSettingRow`, `RevealRows`, `GroupIndex`, `ReadOnlyValue`, `SettingsSkeleton`, `SettingsSearch`, `useSettingTarget` đọc `#<id>` để cuộn, tô, focus); `client/routing/route-leave-boundary.tsx` (`usePageLeave` nhận `save` tuỳ chọn, nút "Lưu rồi đi"); `client/pages/settings/accounting/form-frame.tsx`, `use-form.ts` (ô đã sửa, giá trị cũ, mọi lỗi, đệm dưới, Hoàn tác); test mới `tests/client/settings-form.test.tsx`, `tests/client/settings-search.test.tsx` | chung, B4 riêng |
| C | Tab Công ty và Thiết lập, danh mục tìm, Giải thích | `client/pages/settings/accounting/company.tsx`, `settings.tsx`, `form.tsx` (bỏ `Section`, `Field`, `SwitchRow` cũ khi không còn ai dùng), `words.ts`; mới `client/pages/settings/accounting/search-index.ts`; `client/components/command-palette.tsx` (nhóm "Cài đặt" từ danh mục đã đăng ký); ba tệp `client/locales/*.ts` (khoá `accounting.company.groups.*`, `accounting.company.hints.*`, `accounting.settings.taxSource.*`, `accounting.explain.*`, `accounting.search.*`); test mới `tests/client/accounting-settings-page.test.tsx` (từ `page-harness`) | riêng, một chỗ chung (bảng lệnh) |
| D | Tab Sơ đồ và Khoá sổ | `chart.tsx`, `chart-preview-tree.tsx`, `closing.tsx`; `server/routes/accounting.ts` (`charts/status` trả thêm `costCenters`); locale; test server của `charts/status`, test client của hai tab | riêng, một chỗ server |

**Phiên A, ô liên kết** (mục "Ô chọn liên kết và ô tài khoản"):

1. Khung ô là một `div` có viền của ô (`border-input`, `rounded-(--radius-control)`, nền `--card`) chứa nút mở (chiếm hết,
   `pr` chừa chỗ cho × và mũi tên) và nút × là **anh em** của nút mở, đặt tuyệt đối trong khung (không lồng nút trong nút).
   Bỏ `{clear}` ngoài khung và `flex items-center gap-1` của gốc. Ô `bare` (trong bảng dòng) giữ không viền, × vẫn trong.
2. `shown` thành lưới `grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2`; số hiệu `font-semibold tabular-nums
   min-w-[4.2ch]`, màu `text-(--root-<gốc>)` khi lựa chọn có `rootType`, không thì màu chữ thường; tên `break-words`.
3. Dòng danh sách: cùng lưới, cột số `min-w-[5ch]` (bỏ `w-14`), tên bỏ `truncate`; dòng đầu danh sách là câu bộ lọc nếu
   ô truyền `filterNote`; chân danh sách đếm số khớp. Lựa chọn có `parentLabel` thì dòng phụ "thuộc …" (chỉ khi API có).
4. Token: trong khối sáng của mỗi preset `--root-asset: var(--tone-blue)` … `--root-expense: var(--tone-rose)` và
   `-fg` trỏ `--tone-*-foreground`; nền tối tự đúng vì `--tone-*-foreground` đã đổi ở khối tối. Thêm dòng ánh xạ vào bảng
   "Application Theme Mapping" của `DESIGN.md`.
5. Test: × nằm trong hộp của khung (bounding box), ô có và không có giá trị rộng bằng nhau, không còn lớp `truncate` ở tên,
   số hiệu có lớp màu gốc khi có `rootType`, `aria-label` "Bỏ chọn …". Kiểm trình duyệt thêm một form danh mục có ô liên kết
   (khách hàng) và một bảng dòng (mẫu thuế bán) ở 1440 và 390 để thấy thay đổi chung không làm vỡ chỗ khác.

**Phiên B, khung và bộ dòng**:

1. `SettingsModulePage` nhận `layout?: 'full' | 'form'` (mặc định `full`, không đổi gì). `form`: đầu trang, hàng tab và nội
   dung nằm trong `mx-auto w-full max-w-[70rem] @container/settings`. Nhận `tabHints?: Readonly<Record<string, string>>`
   theo tên route, vẽ sau tên tab bằng chữ 12px màu phụ.
2. `client/components/settings-form/`: `SettingsGroup {id, tone, icon, title, description, children, footer?}` (thẻ viền đủ
   bốn cạnh, `scroll-mt-4`); `SettingRow {label, hint?, control, changed?, previous?, error?, note?}` lưới
   `@[640px]/settings:grid-cols-[minmax(12rem,1fr)_minmax(0,26rem)]`; `SwitchSettingRow` (công tắc ở mép phải, Có/Không
   tối thiểu 44px); `ChoiceSettingRow` (nút tròn chọn một, dọc, mỗi lựa chọn một câu); `RevealRows {caption, open,
   children}`; `GroupIndex {groups: {id, tone, icon, title, count?, tone?}[] , footer}` hiện từ `@[960px]/settings`, dính,
   nhóm đang xem theo `IntersectionObserver`; `ReadOnlyValue` (chữ thay ô khi chỉ đọc); `SettingsSkeleton`.
3. `FormFrame`: bỏ `max-w-3xl`; nhận `groups` để đếm ô đã sửa theo nhóm; `SaveBar` nằm trong khung, `title` "Đã sửa {n} ô",
   `status` là tên nhóm và số lỗi; nút Lưu có `<kbd>` Ctrl S (⌘S trên Mac); khi thanh hiện, nội dung thêm `pb` bằng chiều cao
   thanh cộng 16px (đo bằng `ResizeObserver`). `use-form.ts` trả `changed(name)` và `previous(name)`.
4. Lỗi lưu: `use-form.ts` giữ **mọi** vi phạm server trả (`errorDetails(error).violations`), không chỉ cái đầu; `FormFrame`
   cuộn tới dòng lỗi đầu (`scrollIntoView({block:'center'})`), focus ô, chữ phụ thanh lưu là nút "N ô cần sửa trước khi
   lưu" đi tới lỗi kế tiếp. Rời trang: `usePageLeave(dirty, saving, discard, { save, summary })`; có `save` thì hộp có ba nút
   ("Lưu rồi đi" chính, "Bỏ thay đổi", "Ở lại" có focus), câu hỏi dùng `summary`. Không truyền `save` thì hộp như cũ.
5. Hoàn tác: sau khi lưu, `use-form.ts` giữ bản trước khi lưu; `FormFrame` gọi `useToaster().show` của
   `@nocobase/app-client` (đã có `description`, `duration`, một `action`) với `duration: 10000`, `action` "Hoàn tác",
   `description` là câu hệ quả cộng liên kết chữ "Xem Nhật ký". "Hoàn tác" gọi cùng API lưu với bản trước (một operation key
   mới), xong thì toaster "Đã hoàn tác N ô"; bị từ chối thì toaster lỗi có câu của server. Không sửa gói toaster.
6. `SettingsSearch {index, values, onPick}`: ô 300px, phím `/` (bỏ qua khi `document.activeElement` là ô nhập hoặc
   `contenteditable`), `cmdk` như bảng lệnh, so khớp bỏ dấu (`normalize('NFD')` bỏ dấu, `đ`→`d`), tìm trong nhãn, từ khoá,
   gợi ý, giải thích, tên nhóm và chữ của giá trị đang đặt; gom theo tab; tô phần khớp bằng `SearchHighlight` có sẵn. Dưới
   768px: tấm toàn màn hình (Sheet của shadcn, `side="bottom"`, cao 100%). `onPick` đổi route sang tab với `#<id>`;
   `useSettingTarget` trên mỗi tab đọc hash sau khi dữ liệu tải xong, cuộn, thêm lớp tô 4 giây, focus control của dòng.
7. Test `tests/client/settings-form.test.tsx`: `layout='form'` có lớp giới hạn bề rộng; `full` không; dòng đã sửa có chữ
   "Đã sửa" và giá trị cũ; mục lục đếm đúng; thanh lưu hiện khi bẩn và nói số ô; hai lỗi server gắn đúng hai dòng; hộp rời
   trang có ba nút khi có `save`, hai nút khi không; Hoàn tác gửi đúng bản trước. `tests/client/settings-search.test.tsx`:
   `/` focus ô tìm, không cướp phím khi đang gõ trong ô khác; "lam tron" khớp "làm tròn"; "131" khớp theo giá trị; chọn kết
   quả đổi route kèm hash. Chạy lại `tests/client/settings*.test.ts*` vì đụng `SettingsModulePage`, và các test có
   `usePageLeave` (`grep -rl usePageLeave tests`).

**Phiên C, Công ty và Thiết lập**: dựng đúng bảng nhóm và ô của mục "Tab Công ty", "Tab Thiết lập" bằng bộ dòng của B và ô
của A; bỏ `title`/`description` riêng tab (xoá khoá locale không còn dùng); `layout='form'`. Ô trống có lý do: hook
`useHasChoices(endpoint, filter)` gọi danh sách lựa chọn với `limit=1` một lần cho các ô tài khoản đang trống; không có lựa
chọn thì hiện câu hổ phách và liên kết tới danh mục tài khoản. "thiếu" ở mục lục chỉ tính ba ô của nhóm Làm tròn. Dòng thuế:
một `ChoiceSettingRow` ánh xạ hai cờ như mục "Tab Thiết lập". Khoảng tuổi nợ: các ô số, "+ Mốc", nút × trên mỗi mốc khi có
hơn một mốc, chip xem trước; lưu chuỗi cũ. Danh mục tìm `search-index.ts`: một mục cho mỗi ô của bốn tab (26 + 19 + ô
mẫu sơ đồ + hai ô khoá sổ), mỗi mục `{id, tab, group, labelKey, keywordsKey}`; id trùng `name` của ô để dùng làm hash.
Giải thích: ba khoá `use`, `change`, `example` cho mọi ô có nút (theo mục "Giải thích bằng lời thường"); câu "Đổi thì sao"
của ô tài khoản mặc định theo một khuôn chung. Bảng lệnh: thêm cách đăng ký danh mục cài đặt (`registerSettingsIndex`), nhóm
"Cài đặt" chỉ khi người dùng có quyền đọc trang. Test: đủ 26 và 19 ô có nhãn (đếm theo `FILTERS` và danh sách ô), mọi ô
trong danh mục tìm có trong form và ngược lại, mọi ô có nút Giải thích có đủ ba khoá ở ba ngôn ngữ, ánh xạ hai cờ thuế (ba
lựa chọn → hai cờ), chuỗi tuổi nợ sai thì lỗi tại dòng, chỉ đọc thì không còn ô nhập và không có thanh lưu.

**Phiên D, Sơ đồ và Khoá sổ**: `charts/status` trả thêm `costCenters` (đếm, có test server: có và không có quyền);
thẻ tình trạng, ba bước, chân thẻ có lý do khoá nút; thẻ khoá khi đã có bút toán; xem trước tự chạy khi chọn nguồn hoặc
tệp (kể cả kéo thả), giữ bản xem trước trước đó để nói "Đã hết N lỗi" / "Còn N lỗi, mới thêm M" (so theo số dòng và câu
lỗi); nạp xong thu ba bước thành dòng kết quả và đánh dấu "Vừa điền" ở tab Công ty (truyền qua state của route, không lưu).
Khoá sổ: thẻ tình trạng, dải tháng từ năm tài chính chứa hôm nay (`documents/fiscalYear`, lọc theo ngày), **ô tháng là
nút** điền ngày cuối tháng, dải xem trước bản nháp (khoá thêm sọc tím, mở lại sọc hổ phách), câu thanh lưu theo khoảng ngày,
hộp mở lại "Giữ khoá" có focus; ba nút nhanh tính ngày ở trình duyệt, nút cho đúng giá trị đang có thì mờ; nhật ký định dạng
ngày giờ của app. Test client: dải tháng tô đúng với ngày khoá giữa năm, đầu năm, trống; bấm ô tháng điền đúng ngày cuối
tháng (tháng 2 năm nhuận); xem trước tô đúng tháng sẽ khoá và sẽ mở; mở lại thì có hộp, khoá thêm thì không; nút nhanh điền
đúng ngày cuối tháng và quý trước; tab Sơ đồ hai trạng thái; chọn tệp gọi xem trước không cần bấm; so lỗi hai lần xem trước.

**Kiểm từng luồng trên trình duyệt** (phiên C sau khi C xong cho luồng 1 đến 3, phiên D cho luồng 4 và 5; viết thành
`tests/playwright/accounting-settings-flows.test.ts` theo khuôn `tests/playwright/user-profile.test.ts`: chạy trên app đang
chạy với `APP_URL`, `E2E_EMAIL`, `E2E_PASSWORD`, mỗi bước chụp vào `SHOTS_DIR`). Chạy ở 1440 với chuột và 390 với cảm ứng,
nền sáng và tối. Mọi lần lưu trong test đều được trả lại ngay bằng "Hoàn tác" và test kiểm giá trị đã về như cũ; nếu Hoàn
tác hỏng thì test đặt lại giá trị cũ qua API rồi mới báo lỗi. Không nạp sơ đồ trên database dev.

1. **Luồng 1.** Mở `/main/settings/accounting/company`. Bấm "Giải thích" ở dòng "Tài khoản phải thu khách hàng": thấy ba phần
   "Dùng để làm gì", "Đổi thì sao", "Ví dụ"; bấm lại thì đóng. Bấm ô "Tài khoản doanh thu": danh sách mở, dòng đầu "Doanh thu,
   chỉ tài khoản chi tiết", có ✓ ở giá trị hiện tại, không dòng nào có lớp `truncate`. Gõ "5111": còn các dòng bắt đầu 5111.
   Bấm dòng đầu: ô hiện số hiệu có màu gốc Doanh thu; dòng có "Đã sửa" và "Trước khi sửa: …" đúng giá trị cũ; mục lục "đã sửa
   1"; thanh lưu "Đã sửa 1 ô". Ở 390: đo thanh lưu không đè lên ô vừa sửa sau khi cuộn hết trang. Nhấn Ctrl S (1440) hoặc
   chạm Lưu (390): thông báo "Đã lưu 1 ô…" có nút "Hoàn tác"; bấm "Hoàn tác": thông báo "Đã hoàn tác 1 ô", ô trở về giá trị cũ
   (tải lại trang để chắc). Bằng phím: Tab tới ô, Alt ↓ mở, gõ, Enter, Esc: ô không đổi.
2. **Luồng 2.** Ở tab Công ty, nhấn `/`: con trỏ vào ô tìm. Gõ "lam tron": có nhóm "Tab Công ty" ba kết quả và "Tab Thiết lập"
   một kết quả, "Làm tròn" được tô. Nhấn ↓ ba lần rồi Enter: địa chỉ là `/settings#round_row_wise_tax` (id thật theo danh mục),
   dòng "Làm tròn thuế theo từng dòng" nằm trong màn và có viền tô, focus ở công tắc. Gõ "131": kết quả "Tài khoản phải thu
   khách hàng". Gõ "zzz": câu không khớp và liên kết Ctrl K. Đứng ở `/main` (trang chủ), Ctrl K, gõ "khoá sổ", Enter: tới tab
   Khoá sổ, dòng ngày được tô. Ở 390: chạm ô tìm thì tấm toàn màn hình, chạm kết quả thì tấm đóng và trang tới dòng. Đang gõ
   trong ô "Tên công ty" mà nhấn `/` thì chữ "/" vào ô, ô tìm không cướp.
3. **Luồng 3.** Trên app đang chạy: đổi "Hạn mức công nợ mặc định" (ô vô hại). Bấm tab "Khoá sổ": hộp có "Lưu rồi đi",
   "Bỏ thay đổi", "Ở lại", nút có focus là "Ở lại", câu hỏi nói "Còn 1 ô chưa lưu ở Công nợ"; nhấn Enter: vẫn ở tab Công ty,
   giá trị còn. Bấm tab lần nữa, "Bỏ thay đổi": sang Khoá sổ; quay lại thấy hạn mức như cũ. Đổi lại hạn mức, bấm tab, "Lưu rồi
   đi": sang Khoá sổ, thông báo "Đã lưu 1 ô của tab Công ty"; bấm "Hoàn tác" trong thông báo ngay ở tab Khoá sổ: "Đã hoàn tác
   1 ô"; quay lại tab Công ty thấy giá trị cũ. Ngắt mạng (`context.setOffline(true)`), sửa một ô, Lưu: "Không gửi được…" trong
   thanh lưu, giá trị giữ; bật mạng, "Bỏ thay đổi". Ở 390 làm lại phần hộp rời trang: ba nút xếp dọc, rộng hết. Phần từ chối
   của server (mẫu điều khoản bị tắt) kiểm bằng test client với page-harness, phản hồi giả `ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID`
   cho `paymentTerms`: dòng ấy có viền đỏ và câu lỗi, `scrollIntoView` được gọi cho dòng ấy, focus ở ô, mục lục "lỗi 1", nút
   chữ "1 ô cần sửa trước khi lưu" có trong thanh lưu.
4. **Luồng 4.** Trên database dev đã có bút toán: tab Sơ đồ chỉ có thẻ tình trạng ("Bút toán đã ghi: Đã có") và thẻ khoá với
   lý do và nút "Mở hệ thống tài khoản"; không có nút Nạp xám nào. Ba bước kiểm bằng test client (page-harness, phản hồi giả
   của `charts/status`, `charts/preview`): chọn tệp có hai lỗi thì xem trước tự gọi một lần, có chip "2 lỗi", hai dòng lỗi
   có "Dòng 52", "Dòng 117", nút Nạp tắt và câu lý do; "Xem trong cây" làm dòng 3388 nằm trong vùng cuộn của cây; chọn tệp
   thứ hai không lỗi thì chip "Đã hết 2 lỗi", nút Nạp sáng; bấm Nạp thì hộp có Huỷ được focus và câu "Không hoàn tác được";
   phản hồi nạp thành công thì dòng kết quả và "Xem tab Công ty". Nếu có một database cách ly chưa có bút toán (như test
   `authorization-assignment-safety`), chạy thêm luồng thật trên đó ở 1440.
5. **Luồng 5.** Mở `/main/settings/accounting/closing`. Câu lớn khớp ngày đang khoá; số ô tháng tím đúng bằng số tháng tới
   ngày khoá. Bấm ô tháng sau tháng đang khoá: ô ngày thành ngày cuối tháng ấy, ô tháng có sọc tím, chú thích "Sẽ khoá khi
   lưu", thanh lưu nói khoảng ngày. Bấm "Bỏ thay đổi": dải về như cũ. Bấm ô tháng trước tháng đang khoá: sọc hổ phách, "Sẽ
   mở lại khi lưu"; Lưu: hộp "Mở lại tháng …?" với "Giữ khoá" có focus; nhấn Esc: không lưu, bản nháp còn. Bấm "Bỏ thay đổi".
   Nút nhanh cho đúng ngày đang có thì mờ. Ở 390: dải hai hàng sáu ô, không cuộn ngang, ô tháng cao ít nhất 40px. Không lưu
   ngày khoá trên dev; lưu và Hoàn tác của tab này kiểm bằng test client.

**Cuối cùng (phiên điều phối)**: cập nhật `.agents/rules/components.md` mục "Accounting settings forms (U4)" thành luật mới
(khung `layout='form'`, dòng nhãn trái ô phải ở cột 26rem, nhóm là thẻ có màu nhận diện, ô trống có lý do, thanh lưu nói
đổi gì và không che dòng cuối), thêm vào "UI fixes after U5" mục 1 rằng × nằm trong ô và số hiệu thẳng dòng đầu của tên;
chạy kiểm trình duyệt đủ bốn bề rộng hai nền và 1850; đánh dấu mục này "đã build".

**Phần đã build bị bỏ**: `max-w-3xl` và lưới hai cột `Section` của `FormFrame`/`form.tsx`; `SwitchRow` có khung viền riêng;
tiêu đề và mô tả riêng từng tab (khoá locale `accounting.company.title`, `.description` và ba tab còn lại); nút × ngoài ô
của `CatalogPicker`; cột số `w-14` và `truncate` của danh sách; bản vá "cho chữ xuống dòng" của ô chọn tài khoản được giữ ý
nhưng thay bằng lưới (số hiệu căn dòng đầu). Ba khung số và danh sách thay đổi của tab Khoá sổ giữ dữ liệu, đổi cách vẽ.

## Làm lại 2 (2026-11-28): màn chứng từ

> **Thay ngày 2026-12-05:** phần "sửa một dòng bằng dải mở rộng tại chỗ" ở mục này (và các chỗ nhắc "mở rộng tại chỗ", "dải `--muted`" của dòng bên dưới) đã được thay bằng dòng phụ, khung chi tiết cạnh bảng và tấm kéo. Xem [`docs/design/line-details.md`](line-details.md) và [`.agents/rules/line-details.md`](../../.agents/rules/line-details.md).

Chủ dự án xem các màn chứng từ kế toán và nói "khá nhiều ui/ux của kế toán tôi thấy chưa được lắm, kiểu bị tệ lắm ý", rồi bổ
sung: "nhiều cái nhỏ nhỏ cũng khó chịu như nút bấm, popup, rồi có khi bị trùng lặp thông tin, rồi cái lọc nó cứ kiểu gì ấy".
Lần làm lại này theo đúng cách của trang Cài đặt kế toán: làm lại từ đầu, không chắp vá; không chờ duyệt thiết kế; bố cục,
mật độ và tương tác chọn theo mẫu đẹp nhất trong các tham khảo đã mở, **giao diện ERPNext không phải chuẩn**, ERPNext chỉ
là nguồn trường và luật nghiệp vụ.

Phạm vi: **hoá đơn bán và hoá đơn mua** (form lập và sửa, ngăn xem ba tab Chi tiết, Bút toán, Nhật ký, dòng hàng, hộp Ghi
nhận thanh toán), **chứng từ thanh toán** (thu, chi, chuyển nội bộ: form, ngăn xem, hộp Lấy chứng từ còn nợ), **phiếu kế
toán** (form, Nhập nhanh, các loại phiếu, Lấy tài khoản bảng cân đối, Lấy hoá đơn còn nợ, ngăn xem) và **khung chung** của
mọi chứng từ (đầu form, nhóm ô, bảng dòng sửa được, khối tổng, thanh lưu, trạng thái, nút theo vòng đời). Ngoài phạm vi, phiên
khác làm: báo cáo, đối trừ, công nợ đầu kỳ, trang chủ phân hệ, thanh bên, danh sách và bộ lọc của danh sách (phiên R2).

Mục này **thay phần bố cục** của mục 4 "Khung chứng từ kế toán" (ngăn chứng từ, tab Bút toán chỉ giữ ý), mục 5 "Tab và nhóm
ô" và "Bố cục điện thoại", mục 6 "Nhóm ô" và hộp "Lấy chứng từ còn nợ", mục 7.1 "Nhóm ô". **Giữ nguyên** các phần hành vi phía
trình duyệt (tính tiền, điền tự động, bộ lọc ô chọn), luật chuyển trạng thái, Hạn mức công nợ, danh sách của U0, vì chúng nói
việc trình duyệt làm chứ không nói cách xếp lên màn.

Mockup: [documents.html](mockups/accounting-redo/documents.html), một tệp tự đủ, dùng đúng token của `compact.css`, nút
**Sáng, tối** ở góc trái dưới. Tham số chọn màn `?screen=invoice-form|invoice-view|payment|journal`; tham số trạng thái
`&state=empty` (trống), `editing` (đang sửa), `error` (lỗi khi lưu), `unbalanced` (lệch Nợ Có, chỉ phiếu kế toán), `approved`
(đã duyệt), `cancelled` (đã huỷ); `&theme=dark`; `&expand` (một dòng đang mở rộng); `&tab=ledger|log` (ngăn xem hoá đơn);
`&dialog=pay|fetch|quick` (hộp Ghi nhận thanh toán, Lấy chứng từ còn nợ, Nhập nhanh). Với `payment` và `journal`, trạng thái
`approved` và `cancelled` vẽ ngăn xem, các trạng thái khác vẽ form. Ảnh chụp mockup ở
`storage/ui-workflow/accounting-redo/mockup-docs/`, ảnh hiện trạng ở `/tmp/erp2-h2/shots/`, ảnh tham khảo ở
`storage/ui-workflow/accounting-redo/refs/` tiền tố `doc-` (thư mục `storage/` bị ignore, không vào commit).

### Hiện trạng đã chụp

Điều phối đã chụp `02-hoa-don-ban-*`, `02-hoa-don-mua-*`, `03-chung-tu-thanh-toan-*`, `03-phieu-thu-*`, `04-phieu-ke-toan-*`
(form, ngăn xem, hộp, mỗi ảnh đủ 1440, 1024, 768, 390, sáng và tối); phiên này xem lại ảnh 1440 và 390 của từng màn và đọc mã
`client/pages/accounting/{invoices,payments,journal}` cùng `client/pages/catalogs/{fields,lines-editor}.tsx`.

**Các chỗ trùng thông tin đang có** (chủ dự án nêu "trùng lặp"; đếm từ ảnh, mỗi dòng là một thông tin hiện từ hai lần trở lên
trên cùng màn):

1. Ngăn xem hoá đơn: tên khách ở ô Khách hàng và lại ở dòng "Công ty … MST …" ngay dưới (hai lần); ở 390 còn lặp một lần nữa
   trong khối "Tóm tắt" đầu thân ngăn.
2. "Dòng hàng" rồi "Mặt hàng 2" rồi tiêu đề cột "Mặt hàng": ba cấp tên cho một bảng.
3. "Thuế và phí" ba lần: đầu nhóm, nhãn ô "Mẫu thuế và phí", tên bảng "Thuế và phí 1".
4. Tổng tiền hai chỗ: cột phụ bên phải và dòng "Tổng" của bảng dòng hàng (con số khác nhau: 26.350.000 chưa thuế và 28.985.000
   có thuế, không dòng nào giải thích), cộng hai chữ "Tổng thanh toán" và "Còn nợ" lại có ở nhãn trạng thái đầu ngăn.
5. Nhãn trạng thái hoá đơn có hai nhãn cạnh nhau, "Đã duyệt" và "Trả một phần", cùng nói về một chứng từ.
6. Hộp xem một dòng hàng: "Mặt hàng" và "Tên mặt hàng" cùng giá trị; "Đơn giá" và "Đơn giá thuần" bằng nhau; "Thành tiền" và
   "Thành tiền thuần" bằng nhau; "Mô tả –" trống; toàn bộ hộp lặp lại điều bảng ngay sau lưng đã có.
7. Ngăn xem phiếu thu: "Loại thanh toán Thu tiền" ở thân, "Thu tiền" ở đầu ngăn, nhóm "Thu của ai"; "Số tiền" ở cột phụ và
   "Số tiền thu 2.000.000 VND" ở thân; bảy ô "Chưa đặt" ở chế độ xem.
8. Ngăn xem phiếu kế toán: dòng "Tổng cộng", khối "Tổng Nợ, Tổng Có, Chênh lệch", và "Tổng số tiền" ở cột phụ: ba chỗ cho một
   số; "Là bút toán đầu kỳ Không", "Diễn giải tự nhập Không" là hai dòng nói điều không có.
9. Form: tiêu đề "Lập hoá đơn bán" rồi "Hoá đơn bán mới"; "Dòng hàng" rồi "Mặt hàng 0" rồi "Chưa có dòng hàng"; thanh lưu ghi
   "Chưa có thay đổi" khi chưa có gì để lưu.

### Nguyên nhân gốc

Gom theo nguyên nhân, mỗi nguyên nhân ghi nó nằm ở component nào và vì sao.

1. **Form chứng từ là form danh mục xếp dọc, không phải một khung chứng từ.** `CatalogFields` (`client/pages/catalogs/fields.tsx`,
   dòng khoảng 495 đến 520) vẽ mọi nhóm bằng `FormSection` với ô một cột, hai cột từ `@[30rem]/overlay` và mỗi ô một nhãn trên
   cùng hàng cao; không có khái niệm "ô rộng bao nhiêu phần hàng". Hoá đơn bán gọi nó năm lần (đầu, thuế, chiết khấu, điều
   khoản, kế toán), mỗi lần là một khối dọc có câu dẫn (`Group` ở `invoices/form.tsx`, `hint`). Vì vậy Khách hàng chiếm nửa hàng,
   công tắc `set_posting_time` chiếm cả một hàng (`YesNoField` là một ô, không phải thứ đi kèm ô ngày), "không bắt buộc" in ở mọi
   ô (cách đánh dấu mặc định là chú thích ô tuỳ chọn thay vì đánh dấu ô bắt buộc).
2. **Thứ quan trọng nhất nằm dưới mép màn hình.** Ba nguyên nhân cộng lại. (a) Thứ tự nhóm trong `invoices/form.tsx` là đầu,
   mặt hàng, chiết khấu, thuế, tổng, trả ngay, thanh toán: tổng đứng gần cuối. (b) `InvoiceTotals` là một khối cuộn cùng nội dung,
   không dính. (c) `LinesEditor` (`catalogs/lines-editor.tsx`) khi trống vẽ `EmptyState` cao khoảng 180px và, mỗi lần thêm dòng,
   dòng mới nằm dưới nút. `SaveBar` thì chỉ ghi "Chưa có thay đổi", không mang con số nào.
3. **`LinesEditor` dùng chung với danh mục nên không tối ưu cho chứng từ.** Một tệp 1.720 dòng phục vụ cả bảng giá, mẫu thuế
   và chứng từ: cột do `LinesSpec` suy ra theo bề rộng, hộp "xem một dòng" là dialog tự động cho mọi dòng (nên chứng từ nhận nó),
   chế độ xem (`readingTable`) là bảng cuộn ngang trong `overflow-hidden` với cột Thành tiền bị cắt ở ngăn hẹp (ảnh: "Thành tiền
   (VN" bị cắt, phải bấm mũi tên). Bảng cuộn ngang vì cột mặc định rộng theo nội dung `whitespace-nowrap`, trong khi cột phụ bên
   phải của `RecordPage` chiếm 20rem làm thân chỉ còn khoảng 780px ở 1440.
4. **`RecordPage` giữ tổng và trạng thái ở cột phụ, không ở thân.** Cột phụ (`record-side.tsx`, "Tóm tắt") chỉ có `Tổng thanh
   toán`, `Còn nợ`, `Người phụ trách`; thân (phần chính) không có khối tổng dưới bảng dòng nên chứng từ xem không giống một chứng
   từ thật. Dưới 60rem cột phụ rơi xuống dưới và còn hiện lại "Tóm tắt" ở đầu thân (ảnh 390).
5. **Nút: tầng theme làm mọi nút có nhãn thành viền xanh.** `client/theme/themes/compact.css` (khoảng dòng 566 đến 600) chủ dự án
   đặt 2026-11-21: mọi `Button variant='outline'` có nhãn là "ghost xanh" (viền và chữ `--primary`). Vì mọi nút phụ của chứng từ
   (Ghi nhận thanh toán, Lấy chứng từ còn nợ, Lọc, Thêm dòng hàng, Thêm dòng, nút trong `FoldingFilterBar`) đều dùng `outline`, tất cả
   cùng một dáng với nút chính khi nó là chữ xanh, và khó phân biệt với chip lọc (cũng viền). Ở đây không có tầng "nút phụ" thật sự.
   (Đây là quyết định cũ của chủ dự án; mục "Luật đề xuất" ghi cách giải quyết mà không đảo quyết định ấy.)
6. **Hộp là cơ chế mặc định cho mọi thứ nhỏ.** `LinesEditor` mở `Dialog` cho một dòng; `FormDialog` cho Nhập nhanh và Lấy chứng từ
   còn nợ; xác nhận huỷ, xác nhận ghi sổ, đổi ngày đều là hộp. Bề rộng, tiêu đề, vị trí nút của mỗi hộp do từng nơi tự đặt (hộp dòng
   hàng cao hơn màn, hộp Lấy chứng từ có hai nút Lọc và Lấy). Hộp mở trên ngăn mở trên trang: ba lớp phủ.
7. **Ô bị khoá vẽ như hộp xám chết.** `DatePicker` ở chế độ chỉ đọc dùng nền `--muted` và chữ `--muted-foreground`; không nói vì
   sao khoá và cách mở (công tắc `set_posting_time` ở hàng riêng bên dưới là câu trả lời, nhưng cách xa).
8. **Phiếu kế toán: số cân Nợ Có là một hộp nhạt.** `journal/form.tsx` vẽ ba số trong một thẻ `bg-muted/30`; lệch hay không đều
   cùng màu (chỉ chữ "Chênh lệch" đổi màu khi khác 0). Bảng dòng trống dùng cùng `EmptyState` 180px.

### Tham khảo đã mở

Đã mở bằng trình duyệt không giao diện (Playwright), chụp lại vào `storage/ui-workflow/accounting-redo/refs/` (tên ảnh trong
ngoặc). Chỉ ghi trang đã thực sự mở. Phần lớn trang sản phẩm công khai không cho xem trình soạn hoá đơn thật mà chỉ có ảnh
minh hoạ; ghi rõ từng trang cho được gì.

- **Odoo 19, trang sản phẩm Invoicing** (`doc-odoo-app-invoicing-full`): ảnh sản phẩm thật của form hoá đơn. Thanh trạng thái
  Draft rồi Posted ở góc phải đầu form; hàng nút thao tác ngay dưới đầu (Print and Send, Pay, Preview, Credit Note, Reset to
  Draft) là các nút xám cùng cỡ, chỉ một nút tô đậm; số hoá đơn lớn rồi khách hàng; bảng dòng có cột Disc.% và Taxes; dưới bảng
  là hàng "Add a line, Add a section, Add a note"; **khối tổng Untaxed, Tax, Total nằm ngay dưới bảng, căn phải**, như một hoá
  đơn giấy. Có bản điện thoại: dòng thành thẻ. **Lấy**: khối tổng căn phải dưới bảng, hàng "thêm dòng" nằm trong bảng, tiêu
  đề số chứng từ lớn, dòng thành thẻ ở điện thoại. **Không lấy**: hàng nút thao tác xám cùng cỡ phía trên (đúng chỗ chủ dự án
  chê), thanh trạng thái hình mũi tên.
- **Midday, trang Invoicing** (`doc-midday-invoicing`, ảnh thêm `doc-midday-invoicing-page-img*`): hình xem trước trình soạn
  hoá đơn ở dạng tờ giấy: Invoice, các dòng nhỏ nhãn và giá trị (Invoice NO, Issue date, Due date), hai cột From và To, bảng
  Item, Quantity, Price, Total với "Add +" ngay dưới bảng. Bên trái là danh sách có ô số "Open, Overdue, Paid" lớn. **Lấy**:
  các dòng meta nhỏ nhãn trên giá trị dưới thay cho ô nhập khi xem, "Add" là một dòng của bảng, ba ô số tổng quan đầu trang
  danh sách. **Không lấy**: tiêu đề chữ có chân serif lớn, nền xám cho cả trang.
- **Stripe Docs, Use the Dashboard** (`doc-stripe-docs-create`, ảnh sản phẩm `doc-stripe-docs-dashboard-img1`): trang tài liệu,
  trong đó có ảnh thật của danh sách hoá đơn Stripe: **một** nút tô đậm "Create invoice" kèm phím tắt `N` ghi trong nút, hai nút
  Filter và Export viền trung tính ở cạnh, tab All, Draft, Outstanding, Past due, Paid, nhãn trạng thái màu theo trạng thái, và
  menu "…" của dòng có nhóm ACTIONS (Download PDF, Duplicate, Delete draft chữ đỏ) và nhóm CONNECTIONS. **Lấy**: thứ bậc nút
  (một chính, còn lại trung tính), phím tắt ghi trong nút chính, menu ba chấm chia nhóm và để thao tác xoá ở cuối chữ đỏ.
  Video tạo hoá đơn trong trang không phát được nên không thấy trình soạn.
- **Stripe, trang Invoicing** (`doc-stripe-invoicing`): ảnh minh hoạ hoá đơn Stripe gửi cho khách: số tiền lớn nhất, "Due March
  15" bên dưới, rồi To, From, Memo là các dòng nhãn nhỏ và giá trị. **Lấy**: thứ tự đọc "số tiền, hạn, đối tượng" cho đầu ngăn
  xem và khối tổng. **Không lấy**: nút thanh toán của khách (không thuộc chứng từ nội bộ).
- **Linear Docs, Display options** (`doc-linear-docs-views`): bảng nhỏ có dòng nhãn trái, điều khiển phải; mỗi lựa chọn bật tắt
  vẽ bằng một ô chữ nhỏ có nền, khác hẳn nút có viền. **Lấy**: chip bật tắt (nền nhạt, không viền, chữ đậm khi bật) là một ngôn ngữ,
  nút thao tác là ngôn ngữ khác, nên không thể nhầm. **Không lấy**: nền tối tím của ảnh minh hoạ.
- **Dribbble, tìm "invoice editor" và "invoice form"** (`doc-dribbble-invoice-editor`, `doc-dribbble-invoice-form`): chỉ thấy ảnh
  thu nhỏ của tác giả. **Lấy** một nhận xét chung: các mẫu trình soạn hoá đơn đẹp hầu hết là form bên trái, một dải tóm tắt tổng
  tiền và nút chính bên phải (ba mẫu đầu lưới: Denys Sergushkin, Remote Office, Halal Lab). Ảnh quá nhỏ để lấy chi tiết hơn.
- **Odoo 19 Docs, Customer invoices** (`doc-odoo-invoices-docs`) và **Odoo Docs, Payment terms**: trang tài liệu chữ, không có ảnh
  giao diện. Chỉ củng cố luật nghiệp vụ: xác nhận hoá đơn là ghi sổ, điều khoản thanh toán và chiết khấu trả sớm. Không lấy gì về hình.
- **Xero, trang Invoicing** (`doc-xero-invoicing`) và **Qonto, trang Invoicing** (`doc-qonto-invoicing`): chỉ là trang quảng
  cáo (Xero: khuyến mãi và hình nút "Send invoice"; Qonto: hộp cookie che màn và ảnh điện thoại). Không có giao diện trình soạn
  nên **không lấy gì**; ghi lại để không ai mở lại.

Không mở được hoặc không dùng được: Zoho Books (cả ba đường dẫn trả về 404), Pennylane (404), FreshBooks (404), QuickBooks
(quá 30 giây không tải xong, hai lần), Xero Central (chuyển sang trang đăng nhập), demo của Invoice Ninja (trang trống, 0 ảnh),
Zoho Invoice (chỉ có biểu mẫu đăng ký và ảnh điện thoại), Mobbin (cần đăng nhập, đã ghi ở lần trước). Vì thế bộ tham khảo
có **ba nguồn có ảnh sản phẩm thật** (Odoo, Stripe, Midday) và hai nguồn chỉ cho một nhận xét hình thức (Linear, Dribbble): đủ
sáu mẫu mở được nhưng thiếu một trình soạn có phím tắt trong bảng dòng; phần phím tắt dưới đây dựa trên cách các bảng tính và
trình soạn Odoo làm quen thuộc, không dựa trên ảnh đã mở, và ghi vậy.

### Thiết kế

#### Luật chung: mỗi thông tin chỉ hiện một lần trên một màn

Chín chỗ trùng ở "Hiện trạng" gỡ như sau, và thành luật cho mọi chứng từ:

1. **Một tên cho một thứ.** Bảng dòng hàng có đúng một tên: đầu phần "Mặt hàng 2" (tên và số dòng); không có "Dòng hàng" ở trên,
   không có "Mặt hàng" ở tiêu đề cột nếu đã là đầu phần. Bảng thuế: đầu phần "Thuế và phí", mẫu thuế là ô trong thân của phần, không
   có nhãn thứ hai.
2. **Đối tượng một lần.** Tên khách ở ô Khách hàng (form) hoặc ở dòng đầu thân (xem); mã số thuế và địa chỉ là dòng phụ nhỏ dưới
   tên, không có dòng "Công ty … MST …" riêng. Tên lấy từ `customer_name` chính là tên trong ô, không có ô thứ hai.
3. **Tổng một lần.** Khối tổng là nơi duy nhất có số tiền tổng. Bảng dòng không có dòng "Tổng" (chỉ có số lượng, nếu cần, ở chân
   đầu phần); cột phụ không lặp. Số liệu xuất hiện ở đầu ngăn (nhãn trạng thái) không kèm số tiền.
4. **Một trạng thái một nhãn.** Hoá đơn đã duyệt hiện **nhãn trạng thái thanh toán thay chữ "Đã duyệt"** (Chưa trả, Trả một phần,
   Đã trả, Trả hàng); "Quá hạn" là nhãn thứ hai chỉ khi quá hạn. Ở ô Hạn thanh toán chỉ tô màu ngày, không lặp chữ "Quá hạn".
5. **Giá trị suy ra bằng nhau thì không hiện.** "Đơn giá thuần" chỉ hiện khi khác "Đơn giá"; "Thành tiền thuần" khi khác "Thành tiền";
   "Tên mặt hàng" là tên trong ô mặt hàng nên không có ô riêng; "Số tiền thu" và "Số tiền phân bổ" lặp nhau không có (xem khối tổng
   của phiếu thu).
6. **Ô trống không hiện ở chế độ xem.** Không có "Chưa đặt", "–" cho ô không có giá trị; ô không áp dụng cho loại chứng từ cũng
   không hiện. Công tắc tắt không hiện chữ "Không" (chỉ hiện chữ khi bật: "Bút toán đầu kỳ").
7. **Không câu dẫn dưới tiêu đề phần.** Tiêu đề phần là một dòng. Giải nghĩa thuật ngữ đặt vào dấu `i` của nhãn (rê hoặc chạm) và
   chữ phụ của ô khi thật sự cần quyết định.
8. **Thanh lưu không nói "không có gì".** Khi chưa sửa gì, thanh ghi tổng tiền (hoá đơn), số chưa phân bổ (phiếu thu) hoặc Nợ và Có
   (phiếu kế toán), thứ người dùng cần nhìn. Chữ "Đã sửa N ô, chưa lưu" chỉ hiện khi có sửa.
9. **Tiêu đề đầu ngăn một lần.** Đầu form: chữ nhỏ loại chứng từ, dưới nó "Mới" và nhãn trạng thái; không có "Lập hoá đơn bán" rồi
   "Hoá đơn bán mới".

#### Khung chứng từ (`DocumentFrame`, thành phần chung mới)

Một khung dùng cho cả ba loại và cho cả form lẫn xem; một mô tả phần tử, hai cách vẽ.

```text
1440, form (ngăn rộng 72rem; cột phải xuất hiện từ ngăn rộng 64rem)
┌ [tile] Hoá đơn bán                                                         [⤢] [×] ┐
│        Mới  (Nháp)                                                                  │
├──────────────────────────────────────────────────────────────┬──────────────────────┤
│ [Bán | Trả hàng | Điều chỉnh tăng]                           │ Tổng phải trả        │
│ Khách hàng* ..............  Ngày hạch toán*   Hạn thanh toán │      29.876.000      │
│ MST 0112953177. 12 Nguyễn Trãi                               │ Tổng tiền hàng       │
│                                                              │ Thuế GTGT 10%        │
│ Mặt hàng 3                                          [Phím tắt]│ Chiết khấu thêm …    │
│ # Mặt hàng        Số lượng   Đơn giá   CK %   Thành tiền    │ Bằng chữ …           │
│ 1 Máy tính …      1 Cái   16.900.000        16.900.000  ⌄ 🗑│ [Hạn mức công nợ …]  │
│ + Thêm mặt hàng                                              │ (cột dính khi cuộn)  │
│ ▸ Thuế và phí      ▸ Điều khoản và trả trước                 │                      │
│ ▸ Kế toán          ▸ Thông tin thêm                          │                      │
├──────────────────────────────────────────────────────────────┴──────────────────────┤
│ Đã sửa 9 ô, chưa lưu                        [Bỏ thay đổi Esc] [Lưu nháp Ctrl S | ⌄] │
└─────────────────────────────────────────────────────────────────────────────────────┘

1024 và 768, form (ngăn dưới 64rem: không có cột phải)
  Đầu, lưới ô, bảng dòng (rộng hết thân), khối tổng căn phải dưới bảng, các phần gập, thanh lưu có tổng.
  Thanh lưu dính đáy: "Tổng phải trả 29.876.000" bên trái, nút chính bên phải.

390, form
  Đầu gọn, chọn loại, ô (hai cột cho ngày; khách hàng và tài khoản một hàng), bảng dòng thành thẻ, tổng, thanh lưu dính đáy
  một hàng: tổng bên trái, "Lưu nháp" và mũi tên bên phải (Bỏ thay đổi ở nút × đầu ngăn, có hỏi).
```

**Đầu ngăn** (dính khi cuộn). Hàng một: ô biểu tượng 40px màu theo loại (hoá đơn cam, thanh toán xanh ngọc, phiếu tím: lớp nhận
diện `--tone-*`), chữ nhỏ loại chứng từ, số chứng từ cỡ 20px không xuống dòng (ở 390 giảm 18px), nhãn trạng thái ngay sau số, rồi
nhóm nút bên phải. Xem: nút chính, ⋯, ngăn cách, trước, sau, mở rộng, đóng. Form: chỉ mở rộng và đóng (không có nút chính ở
đầu vì nút chính nằm ở thanh lưu). Từ 640px trở xuống, nút chính của ngăn xem chuyển xuống thanh dưới (xem "Nút"), đầu chỉ còn số,
nhãn, ⋯ và đóng, để số chứng từ không xuống dòng (hiện nay ở 390 số "HDB-2026-00003" bị cắt làm ba dòng).

**Lưới ô của phần đầu.** Mỗi ô nói rõ rộng mấy phần của hàng bốn phần (container query của ngăn, không theo màn hình): từ 40rem
bốn phần, dưới đó hai phần. Khách hàng hai phần, ngày hạch toán một, hạn thanh toán một: **một hàng**. Các hàng còn lại theo
loại chứng từ ở các mục dưới. Chọn loại (Bán, Trả hàng, Điều chỉnh tăng; Thu, Chi, Chuyển nội bộ) là một điều khiển phân đoạn
tự rộng bằng nội dung, đặt đầu thân, không phải ô chọn kéo hết hàng.

**Ô và nhãn** (xử lý ba lời chê: "không bắt buộc" khắp nơi, công tắc chiếm hàng, ô khoá chết).

- **Bắt buộc đánh dấu bằng một dấu sao nhỏ màu `--destructive` sau nhãn** (tooltip "Bắt buộc"); ô tuỳ chọn không ghi gì. Hết
  "không bắt buộc". Màu dấu sao không là thông tin duy nhất: lỗi vẫn có chữ.
- **Công tắc nằm trong một ô lưới** (cao bằng ô nhập, chữ ngay cạnh), không chiếm hàng; công tắc liên quan trực tiếp một ô thì đi vào
  ô ấy: `set_posting_time` không còn là công tắc.
- **Ô ngày hạch toán khoá**: khung nét đứt `--input` trên nền trang, chữ thường (không xám), ở cuối ô một nút khoá 26px (44px
  khi chạm) có `aria-label` "Sửa ngày giờ hạch toán". Bấm: ô thành ô ngày thường kèm ô Giờ hạch toán cạnh nó, focus vào ngày
  (đặt `set_posting_time` bật). Bấm lại khoá: về hôm nay. Không có hàng công tắc riêng.
- Ô chỉ đọc có giá trị (tên đối tượng, MST): dòng phụ nhỏ dưới ô liên quan, không phải ô.
- Ô liên kết dùng `CatalogPicker` của lần làm lại trước (số hiệu đậm màu theo gốc, × trong ô).

**Phần và nhóm gập.** Phần là một dòng tiêu đề 14px đậm kèm số đếm (không câu dẫn, không viền trên). Nhóm ít dùng là một thẻ gập
(viền đủ bốn cạnh, bo 12px) có tiêu đề bên trái và **một dòng tóm tắt nội dung bên phải khi gập** ("Phải thu 131, Trung tâm chi
phí Chính"). Nhóm mở sẵn khi có giá trị, hoặc có ô bắt buộc đang trống hay có lỗi. Ở chế độ xem **không có nhóm gập**: nhóm không
có nội dung thì không hiện, nhóm có nội dung thì mở sẵn không nút gập (sửa lời chê "Chiết khấu cả hoá đơn vẫn là nút gập
dù đang xem").

**Bảng dòng sửa tại chỗ** (`DocLines`, thành phần chung mới; **không sửa `LinesEditor` dùng chung với danh mục**, xem kế hoạch):

- Lưới CSS cố định: cột số (`#`), cột tên co giãn xuống dòng, cột số lượng cộng đơn vị 128px, đơn giá 112px, chiết khấu 64px,
  thành tiền 132px, hai nút 64px. Cột số căn phải, `tabular-nums`, không bao giờ cắt (cột rộng đủ cho 15 chữ số). Đường kẻ cột
  mảnh `--column-line` giữa mọi cột (luật bảng của chủ dự án).
- **Dòng trống không cao 180px**: bảng luôn có đầu bảng và một hàng "Thêm mặt hàng" cao 40px; hoá đơn mới có thể tự mở ô chọn mặt
  hàng đầu tiên khi đã có khách. Chưa chọn khách: hàng ghi "Chọn khách hàng trước".
- **Hàng thêm dòng nằm trong bảng**, ngay dưới dòng cuối, kèm gợi ý "Tab ở ô cuối cũng thêm dòng" (Odoo, Midday đều đặt "Add"
  trong bảng).
- **Sửa một dòng không dùng hộp: mở rộng tại chỗ.** Mũi tên ⌄ cuối dòng (hoặc `Ctrl Enter` khi focus ở dòng) mở một dải ngay
  dưới dòng, nền `--muted`, lưới hai đến bốn cột chứa các ô ít dùng của dòng (bảng "Ô của từng dòng" dưới đây); ô chỉ đọc suy ra
  chỉ hiện khi khác giá trị gốc ("Đơn giá thuần 15.210.000 sau chiết khấu 10%"). Một lúc chỉ một dải mở. Chân dải có "Nhân dòng"
  và "Thu gọn". Không có lớp phủ. Ở xem: cùng dải, chỉ có cặp nhãn và giá trị cho ô có giá trị (không "Mô tả –").
- **Phím tắt** (ghi ở nút "Phím tắt" đầu phần, và ở `title` của từng nút): `Tab` ô tiếp, `Shift Tab` ô trước; `Tab` ở ô cuối của dòng
  cuối thêm dòng mới và đưa con trỏ vào ô mặt hàng; `Enter` trong ô mặt hàng mở danh sách (gõ để lọc, `Enter` nhận, `Esc` đóng
  không đổi), trong ô số lượng và đơn giá thì sang ô kế (như bảng tính); `Ctrl Enter` mở rộng hoặc thu gọn dòng; `Ctrl D` nhân dòng;
  `Alt Delete` xoá dòng (có hoàn tác 8 giây trong thông báo, không hộp hỏi); `Ctrl S` lưu. Các phím này dựa trên thói quen của bảng tính và
  trình soạn Odoo, không dựa trên ảnh đã mở (xem phần Tham khảo).
- **Điện thoại (dưới 48rem cho bảng sửa, 40rem cho bảng xem)**: mỗi dòng là một thẻ: số thứ tự, tên (xuống dòng), ⌄; ba ô số lượng,
  đơn giá, chiết khấu một hàng; thành tiền ở chân thẻ; ⌄ mở rộng tại chỗ trong thẻ. Nút "Thêm mặt hàng" rộng hết thân, cao 44px.
  Bàn phím số: ô số lượng, đơn giá, chiết khấu, tiền dùng `inputMode='decimal'` (đơn giá và tiền `inputMode='numeric'`); ô mặt hàng dùng
  bàn phím chữ và mở danh sách tấm từ đáy có ô tìm.

**Khối tổng** (`DocTotals`, chung). Một thẻ viền đủ bốn cạnh, hai tầng. Tầng trên nền `--accent`, chữ `--accent-foreground`: nhãn
("Tổng phải trả" khi lập, "Tổng thanh toán" khi xem) và con số cỡ 24px đậm. Tầng dưới là các dòng nhãn và số: Tổng tiền hàng,
Chiết khấu thêm (chỉ khi khác 0), từng loại thuế (mỗi dòng thuế một dòng), Chênh lệch làm tròn (chỉ khi có), khi xem: Đã thanh
toán, thanh tiến độ, **Còn nợ** đậm cỡ 15px; "Bằng chữ" ở chân thẻ. Ở form, ô nhập Chiết khấu thêm (% và tiền, mỗi ô có đơn vị ở
nhãn ô) nằm trong thẻ ở tầng giữa và chỉ hiện "Tính trên" và "Là chiết khấu thanh toán" khi đã nhập (thay cho nhóm gập "Chiết khấu
cả hoá đơn"). Chỗ đặt: **cột phải dính khi ngăn rộng từ 64rem**, và **dưới bảng, căn phải, rộng tối đa 24rem khi ngăn hẹp hơn**;
cùng một nội dung, chỉ vẽ ở một chỗ (container query). Ở thanh lưu dính đáy khi không có cột phải: nhãn nhỏ và con số tổng cỡ
18px, chạm vào thì cuộn tới khối tổng.

**Thanh lưu dưới** (`DocBar`, chung; `SaveBar` của màn khác giữ nguyên). Dính đáy ngăn. Trái: tình trạng (tổng, chưa phân bổ,
Nợ và Có; chữ "Đã sửa N ô, chưa lưu"; khi có lỗi "N chỗ cần sửa trước khi lưu" màu `--destructive`, bấm tới lỗi kế). Phải: nút phụ
"Bỏ thay đổi" (ghost, có `Esc` ghi trong nút, ẩn dưới 640px) và **nút chính tách đôi**: "Lưu nháp" và mũi tên mở menu "Lưu và
duyệt" (`Ctrl Shift S`), "Lưu và tạo mới". Phím tắt ghi trong nút trên màn không cảm ứng, ẩn trên cảm ứng.

**Trạng thái lỗi khi lưu**: một dải đầu thân viền `--destructive`, nền đỏ nhạt, ghi "Chưa lưu được, N chỗ cần sửa" và mỗi lỗi là một liên kết
chữ (cuộn tới ô, đặt con trỏ); ô lỗi viền `--destructive` và có câu lỗi dưới ô; hàng lỗi nền đỏ rất nhạt, câu lỗi ngay dưới ô lỗi; nhóm gập chứa ô lỗi tự mở. Lỗi nghiệp vụ `ACCOUNTING_*`
vẫn hiện trong hộp như quy ước chung (vì cần chữ dài và việc làm được).

#### Ngăn xem (`DocumentView`)

Trông như một chứng từ thật, theo thứ tự đọc của hoá đơn giấy (Odoo, Midday): đầu (số, trạng thái, nút), meta, dòng hàng, **khối tổng
ngay dưới bảng**, thuế, lịch thanh toán, rồi phần phụ.

- **Meta**: lưới `dl` bốn cột (nhãn nhỏ trên, giá trị dưới) chỉ cho ô có giá trị. Khách hàng hai phần, đậm, tên **không xuống dòng khi còn
  chỗ** (ngăn từ 1024: tên dài vẫn một dòng; xuống dòng ở 390), MST và địa chỉ là dòng phụ nhỏ ngay dưới tên.
- **Bảng dòng hàng không cuộn ngang ở 1024 trở lên**: cột Số lượng gộp đơn vị ("5 Cái"), cột Chiết khấu chỉ có khi có dòng chiết khấu, cột
  Thuế suất chỉ có khi có mẫu thuế theo mặt hàng; chỉ còn năm cột (#, Mặt hàng, Số lượng, Đơn giá, Thành tiền), mặt hàng co giãn.
  Ngăn 968px (1024) dành cho bảng 920px, đủ chỗ cho cột số rộng 132px. Dưới 40rem thành thẻ.
- **Khối tổng dưới bảng, căn phải**, rộng tối đa 24rem (từ ngăn rộng 64rem thì khối chuyển lên cột phải, dính khi cuộn và có thêm "Các lần
  thanh toán"). Hoá đơn đã duyệt: Đã thanh toán, thanh tiến độ, Còn nợ; mỗi lần thanh toán là một dòng liên kết mở ngăn chứng từ thanh toán.
- Thuế và phí: một bảng, tên phần một lần. Lịch thanh toán, tiền trả trước đã cấn: phần riêng chỉ khi có dòng. Cột phải có Tệp đính kèm và Bình luận là hai thẻ gập một dòng ("Chưa có"), không còn khối to chiếm chỗ.
- **Bút toán** là tab riêng: bảng tài khoản (số hiệu đậm màu gốc), đối tượng, Nợ, Có, dòng "Tổng cộng, cân" một lần; dưới 40rem ẩn cột Đối tượng.
  **Nhật ký** là tab riêng (luật chung của app); trong Chi tiết không có "ba thay đổi gần nhất" vì hoá đơn chưa có Tổng quan.
- Đã huỷ: một dải xám đỏ đầu thân ("Hoá đơn đã huỷ ngày …, bút toán gốc và đảo xem ở tab Bút toán, Nhân bản để lập lại"), số tiền giữ nguyên, nhãn Đã huỷ.

#### Nút: thứ bậc, biến thể, cỡ, chú thích

Bốn tầng, mỗi tầng một dáng, không tầng nào giống tầng khác:

| Tầng | Dáng | Biến thể `Button` | Cỡ | Ở đâu |
| --- | --- | --- | --- | --- |
| Chính (đúng một nút mỗi chỗ) | nền `--primary`, chữ `--primary-foreground`, có biểu tượng khi là hành động nghiệp vụ | `default` | `default` (32px) cảm ứng 44px | đầu ngăn xem, thanh lưu dưới, chân hộp thoại |
| Phụ | nền `--secondary` không viền, chữ `--secondary-foreground` | `secondary` | `sm` (28px), cảm ứng 44px | đầu phần ("Lấy chứng từ còn nợ", "Nhập nhanh"), chân dải mở rộng |
| Nhẹ | không nền không viền, chữ thường; chữ xanh khi là liên kết hành động ("Xoá sổ phần chênh", "Thêm tệp") | `ghost` và `link` | `sm`, `icon` | "Bỏ thay đổi", "Huỷ" ở chân hộp, "Phím tắt", thao tác trong dải |
| Biểu tượng | `ghost` vuông 32px (28px trong bảng), cảm ứng 44px, luôn có `aria-label` | `ghost` | `icon`, `icon-sm` | đầu ngăn (⋯, trước, sau, mở rộng, đóng), cuối dòng bảng |

- **Chip lọc và nhãn trạng thái không phải nút**: chip bật tắt là ô chữ có nền `--muted`, không viền, bật lên thì nền `--accent` chữ
  `--accent-foreground` (mẫu Linear); nhãn trạng thái là viên tròn có chấm màu (đây là chỗ duy nhất dùng viên, vì là nhãn không bấm được).
  Nút thì không bao giờ là viên: bo `--radius-control`.
- **Tooltip cho nút biểu tượng**: rê chuột hiện sau 400ms; chạm giữ 500ms hiện (cảm ứng); luôn kèm `aria-label`; phím tắt ghi ở cuối chú thích
  ("Đóng (Esc)"). Nút có chữ thì không cần.
- **Một nút chính duy nhất theo trạng thái** (bảng "Vòng đời" dưới đây); thao tác còn lại vào ⋯, nhóm theo Stripe: nhóm thao tác ở trên,
  nhóm "Liên quan" ở giữa, thao tác nguy hiểm (Huỷ, Xoá nháp) cuối cùng, chữ `--destructive`, có đường kẻ ngăn.
- **Cỡ chạm**: mọi nút, ô nhập, nút trong bảng ≥ 44px khi `pointer: coarse` (mockup đo ở 390: nút chính 44px, ô nhập 44px, nút biểu
  tượng 44px, nút trong thẻ 44px); khoảng giữa hai nút ≥ 8px.
- **Thanh dưới của ngăn xem ở 390** (chỉ khi có nút chính): trái "Còn nợ 23.985.000", phải nút chính; đầu ngăn không còn nút chính.

#### Vòng đời: trạng thái và nút

Màu mỗi trạng thái tươi và riêng (token `--status-*` của app; không thêm màu mới):

| Trạng thái | Nhãn, màu | Nút chính | Vào ⋯ |
| --- | --- | --- | --- |
| Nháp (mới hoặc đã lưu) | Nháp, `--status-draft` xanh da trời | trong form: **Lưu nháp** (nút đơn; không còn Lưu và duyệt); trong xem nháp: **Duyệt** (ghi sổ) hoặc **Gửi duyệt** nếu loại có luồng | Sửa, Nhân bản, Xoá nháp |
| Chờ duyệt (loại có luồng) | Đang duyệt, `--status-review` vàng | người duyệt: **Duyệt**; người lập: không có (nút "Thu hồi" vào ⋯) | Trả lại (người duyệt), Thu hồi, Nhân bản |
| Bị trả lại | Bị trả lại, `--status-returned` cam | **Sửa rồi gửi lại** | Nhân bản, Xoá nháp |
| Đã duyệt, hoá đơn chưa trả | Chưa trả, `--status-pay-unpaid` xanh dương; thêm Quá hạn đỏ hồng khi quá hạn | **Ghi nhận thanh toán** (hoá đơn trả hàng: **Hoàn tiền**) | Tạo hoá đơn trả hàng, Tạo điều chỉnh tăng (bán), Tạm giữ (mua), Gỡ đối trừ, Nhân bản, Sửa (huỷ rồi nhân bản), Huỷ |
| Trả một phần | Trả một phần, `--status-pay-partly` xanh lơ | **Ghi nhận thanh toán** | như trên |
| Đã trả | Đã trả, `--status-pay-paid` xanh chanh | không có (không nút chính) | Tạo hoá đơn trả hàng, Gỡ đối trừ, Nhân bản, Huỷ |
| Trả hàng | Trả hàng, `--status-pay-return` tím hồng | **Hoàn tiền** nếu còn | như trên |
| Đã duyệt, chứng từ thanh toán và phiếu | Đã duyệt, `--status-approved` chàm | phiếu thu còn chưa phân bổ: **Phân bổ phần dư** (mở đối trừ); còn lại không có | Đảo bút toán (phiếu), Nhân bản, Sửa, Huỷ |
| Đã huỷ | Đã huỷ, `--status-cancelled` đỏ | không có | Nhân bản |

Quy tắc: một ngăn xem nháp không có hai nút đậm; "Ghi nhận thanh toán" là nút chính **chỉ khi** nó đúng là việc kế tiếp (đã duyệt, còn nợ),
nên hết cảnh nhiều nút xanh giống nhau. Nút chính không bao giờ xám đi vì thiếu điều kiện: bấm vào khi chưa đủ thì cuộn tới và nói lý do (ví dụ phiếu
lệch: tới khối cân, chữ "Lệch 1.250.000, Nợ nhiều hơn Có"), không có nút chết.

#### Hộp thoại và lớp phủ: chuẩn chung

Luật cũ của chủ dự án (không hộp trên hộp, ưu tiên ngăn) được giữ và chặt hơn.

- **Ba cỡ**: `sm` 24rem (xác nhận, một đến hai ô), `md` 32rem (một biểu mẫu đến sáu ô, lưới hai cột), `lg` 44rem (chọn nhiều chứng từ: lọc cộng bảng).
  Điện thoại (dưới 640px): tấm từ đáy, rộng hết, cao tối đa 92% màn, cuộn trong thân, chân dính.
- **Cấu trúc**: đầu có dòng nhỏ loại chứng từ rồi tiêu đề (động từ: "Ghi nhận thanh toán", "Lấy chứng từ còn nợ"), nút × góc phải; thân cuộn; **chân một hàng**: trái là một dòng ghi
  chú (kết quả sẽ xảy ra: "Tạo phiếu nháp hai dòng, chưa ghi sổ"; hoặc liên kết "Mở form đầy đủ"), phải là "Huỷ" (ghost, `Esc` ghi trong nút) rồi nút chính (có `Enter`
  ghi trong nút). Nút chính luôn ở cực phải.
- **Phím**: `Esc` đóng (hỏi nếu có thay đổi), `Enter` bấm nút chính trừ khi con trỏ ở ô nhiều dòng (khi đó `Ctrl Enter`), `Tab` chạy vòng trong hộp, đóng hộp trả focus về nút đã mở.
- **Một lớp phủ trên ngăn, không hơn**: hộp mở được từ ngăn, **hộp không mở hộp**. Lọc của "Lấy chứng từ còn nợ" là hàng ô ngay trong hộp, tự áp sau 300ms (không nút Lọc),
  "Mở form đầy đủ" thay ngăn chứ không mở thêm lớp. Xác nhận (Huỷ chứng từ, ghi sổ) là `sm`. Sửa dòng hàng, xem dòng hàng **không còn là hộp** (mở rộng tại chỗ).
  Danh sách chọn (mặt hàng, tài khoản, khách) là popover gắn vào ô, không là lớp phủ.
- **Hộp "Ghi nhận thanh toán"** (`md`): Số tiền (mặc định bằng còn nợ, chữ phụ "Còn nợ 23.985.000. Nhập ít hơn nếu trả một phần."), Ngày hạch toán, Hình thức thanh toán, Tiền vào tài khoản
  (điền theo hình thức), Số chứng từ ngân hàng và Ngày (bắt buộc khi tài khoản là ngân hàng). Chân: liên kết "Mở form đầy đủ" (thay ngăn bằng chứng từ thanh toán mới điền sẵn như hiện nay),
  Huỷ, **Ghi nhận**. "Ghi nhận" tạo chứng từ thanh toán và đi qua đúng cổng duyệt, ghi sổ của loại ấy (nếu loại có luồng duyệt thì chứng từ vào Đang duyệt và thông báo nói vậy); xong thì thông báo nổi có liên kết mở chứng từ.
  Đây là **thay đổi luồng** so với hiện nay (nút mở form mới); cần chủ dự án để ý khi duyệt build.
- **Hộp "Lấy chứng từ còn nợ"** (`lg`): hàng lọc (Ngày hạch toán từ và đến, Hạn trước ngày, Còn nợ từ) một hàng; bảng có ô chọn đầu hàng (Chứng từ, Hạn, Tổng, Còn nợ; dưới 640px chỉ Chứng từ và Còn nợ);
  công tắc "Tự chia số tiền, hạn cũ trước"; chân: "Đã chọn 2 chứng từ, còn nợ 63.985.000", Huỷ, **Lấy 2 chứng từ**. Bảng rỗng: "Không có chứng từ còn nợ của {đối tượng} trong khoảng này" và giữ bộ lọc.
- **Hộp "Nhập nhanh"** (`md`): Ngày, Số tiền, Tài khoản Nợ, Tài khoản Có, Diễn giải (lưới hai cột; gợi ý bên Nợ và bên Có thành nhãn ngắn trong ô trống "Bên nhận", "Bên đưa ra"). Chân: "Tạo phiếu nháp hai dòng, chưa ghi sổ", Huỷ, **Tạo phiếu**.
- "Lấy tài khoản bảng cân đối" và "Lấy hoá đơn còn nợ" của phiếu kế toán: nút phụ đầu phần dòng, chỉ hiện khi loại phiếu cần (Mục mở, Xoá nợ). Cái trước là xác nhận `sm`
  nói số tài khoản sẽ thêm ("Thêm 38 tài khoản bảng cân đối, số dư 0. Dòng đã có giữ nguyên."); cái sau dùng lại hộp `lg` như "Lấy chứng từ còn nợ".

#### Ô của từng loại chứng từ

Đủ mọi ô giai đoạn 1 của bảng trường; số đếm tính từ chính các tệp `accounting-fields/hoa-don.md` và `so-va-thanh-toan.md`
(đếm bằng chương trình đọc bảng, xem "Bảng đếm" cuối mục). Thẻ: **nhập được** (có ô), **đọc** (chỉ đọc, luôn hiện), **khi khác**
(chỉ đọc, hiện khi có giá trị hoặc khác giá trị gốc), **hệ thống ghi** (cột của bảng dữ liệu, không có ô trên màn: ô một tiền tệ `base_*` và ô nội bộ).

**Hoá đơn bán** (thứ tự từ trên xuống):

1. Chọn loại (đầu thân): Bán, Trả hàng, Điều chỉnh tăng (`is_return`, `is_debit_note`, loại trừ nhau).
2. Lưới đầu: Khách hàng\* (hai phần; dưới ô: `tax_id` và `address_display` chỉ đọc, `customer_name` là tên trong ô), Ngày hạch toán\* (ô khoá có nút mở: `set_posting_time` và `posting_time`), Hạn thanh toán;
   khi Trả hàng hoặc Điều chỉnh tăng: Hoá đơn gốc (`return_against`) hàng thêm, và công tắc `update_outstanding_for_self` (khi trả hàng có hoá đơn gốc) trong ô lưới kế bên.
3. Mặt hàng (bảng `DocLines`; cột: STT, mặt hàng (`item_code`, `item_name`), số lượng và đơn vị, đơn giá, chiết khấu %, thành tiền; dải mở rộng như bảng "Ô của từng dòng").
4. Thuế và phí (gập; mở sẵn khi có dòng): mẫu thuế bán, bảng thuế, dòng gập "Thuế theo từng dòng hàng" (chỉ đọc).
5. Khối tổng (cột phải hoặc dưới bảng): Tổng, Tổng thuần khi khác, thuế, chiết khấu thêm (ba ô và công tắc làm tròn nằm trong thẻ), Tổng thanh toán, Bằng chữ, Tổng trả trước đã cấn khi có, Còn nợ.
6. Điều khoản thanh toán và trả trước (gập): mẫu điều khoản, bảng lịch thanh toán, công tắc "Tự cấn tiền trả trước" và "Chỉ lấy khoản đã phân bổ cho hoá đơn" khi bật, nút "Lấy tiền trả trước" khi tắt tự cấn, bảng tiền trả trước.
7. Kế toán (gập; mở sẵn nếu ô bắt buộc trống hoặc lỗi): Tài khoản phải thu\*, Trung tâm chi phí, công tắc dùng trung tâm làm tròn, Ghi chú, Là bút toán đầu kỳ, Tài khoản doanh thu đối ứng khi có.
8. Thông tin thêm (gập; Bảng giá bán\* tự điền và mở nhóm khi trống): Số đơn đặt hàng, Ngày đơn, Bảng giá bán, Người liên hệ, SĐT, Email, Khu vực, Nhóm khách, Công ty, MST công ty, Địa chỉ công ty.

**Hoá đơn mua** khác: lưới đầu có Nhà cung cấp\*, Số hoá đơn NCC và Ngày hoá đơn NCC ngay sau (kế toán nhập từ hoá đơn giấy), Ngày hạch toán, Hạn thanh toán; công tắc **Trả ngay** trong một ô lưới, bật thì
một dải ngay dưới lưới hiện Hình thức thanh toán, Tài khoản tiền, Số tiền trả, Ngày thanh toán qua ngân hàng và tab điều khoản ẩn; Xoá nợ là nhóm gập (số tiền, tài khoản, trung tâm chi phí hiện khi khác 0);
Tạm giữ không nằm trên form: ⋯ có "Tạm giữ thanh toán" mở hộp `md` hai ô (ngày mở, lý do), đang giữ thì đầu ngăn có nhãn "Tạm giữ đến 30/11/2026" màu `--tone-amber` (không thêm màu mới); khối tổng có Thuế cộng thêm và Thuế trừ bớt; cột tài khoản của dòng là Tài khoản chi phí; Kế toán có Tài khoản phải trả\*.

**Chứng từ thanh toán**:

1. Chọn kiểu (đầu thân): Thu tiền, Chi tiền, Chuyển nội bộ (`payment_type`).
2. Lưới đầu (Thu, Chi): Khách hàng hoặc Nhà cung cấp\* hai phần, **chọn loại đối tượng là điều khiển nhỏ KH, NCC nằm trên đầu ô** (`party_type`; Thu mặc định KH, Chi mặc định NCC), Ngày hạch toán\* (ô khoá), Hình thức thanh toán;
   hàng hai: **Tiền vào tài khoản** (Thu) hoặc **Tiền ra từ tài khoản** (Chi)\* hai phần, **Số tiền thu (chi)\*** hai phần cỡ chữ 18px đậm (đây là ô chính, không còn nằm dưới mép);
   hàng ba: Số chứng từ ngân hàng, Ngày chứng từ ngân hàng (cả hai bắt buộc ngay khi một tài khoản là ngân hàng, dấu sao hiện ngay), Trung tâm chi phí.
   Chuyển nội bộ: không có đối tượng; hai tài khoản "Từ tài khoản" và "Vào tài khoản", hai ô chỉ đọc tài khoản ngân hàng tương ứng khi có.
3. Phân bổ vào chứng từ (bảng): Loại, Chứng từ, Hạn, Tổng, Còn nợ, Phân bổ (sửa được), ×; nút phụ "Lấy chứng từ còn nợ" ở đầu phần; mở rộng dòng cho Đợt thanh toán, Còn nợ của đợt, Số hoá đơn NCC, Tài khoản công nợ, chiết khấu trả sớm. Không có dòng nào: câu "Không phân bổ thì toàn bộ số tiền là tiền trả trước".
4. Khối tổng (cột phải hoặc dưới bảng): Số tiền, Đã phân bổ, Chưa phân bổ (màu hổ phách kèm câu "thành tiền trả trước của khách khi ghi sổ"), Chênh lệch (đỏ và đậm khi khác 0).
5. Khấu trừ (gập): bảng, nút "Xoá sổ phần chênh". Thuế trên chứng từ (gập, khi có đối tượng): mẫu thuế bán hay mua, bảng thuế. Kế toán (gập): Tài khoản công nợ\*, Tài khoản ngân hàng của công ty, của khách, ba công tắc (ghi trả trước vào tài khoản riêng, đối trừ theo ngày trả trước, đầu kỳ), Ngân hàng và Số tài khoản (chỉ đọc khi có).
   Diễn giải (gập): công tắc "Tự nhập diễn giải"; khi tắt, diễn giải tự sinh chỉ đọc kèm Bằng chữ.

**Phiếu kế toán**:

1. Đầu: Loại phiếu\* (hai phần) và Ngày hạch toán\* (ô khoá) một hàng; Trả cho hoặc nhận từ và Hình thức thanh toán một hàng; khi Bút toán ngân hàng: Số và Ngày chứng từ ngân hàng (bắt buộc) hiện ngay dưới; khi Xoá nợ: "Xoá nợ theo" và Số tiền xoá nợ.
   `is_opening` không còn là hàng: nằm trong ô lưới của nhóm "Thông tin thêm", và loại phiếu "Mục mở" tự đặt nó.
2. Dòng bút toán (bảng): STT, Tài khoản (số hiệu đậm màu gốc), Đối tượng (**tự động theo tài khoản**: tài khoản phải thu hoặc phải trả thì ô đối tượng mở và bắt buộc, loại đối tượng tự đặt KH hoặc NCC; tài khoản khác thì ô ghi "Không áp dụng"), Nợ, Có, hai nút; mở rộng dòng: Trung tâm chi phí (bắt buộc với tài khoản doanh thu, chi phí), Ghi chú dòng, Tài khoản ngân hàng, Chứng từ tham chiếu (loại, số, hạn), Là khoản trả trước, Loại đối tượng (sửa khi tự đặt không hợp).
   Đầu phần: nút phụ "Nhập nhanh" luôn có, "Lấy tài khoản bảng cân đối" khi Mục mở, "Lấy hoá đơn còn nợ" khi Xoá nợ.
3. **Khối cân Nợ Có**: dưới bảng một dải một hàng "Tổng Nợ, Tổng Có" và **trạng thái**: cân thì chữ xanh "Cân" có dấu tích; **lệch thì cả dải đổi sang nền đỏ nhạt, viền `--destructive`, chữ đỏ, ghi "Lệch 1.250.000, Nợ nhiều hơn Có. Cân bằng thì mới ghi sổ được." kèm nút phụ "Thêm dòng cân 1.250.000"**
   (dòng mới điền sẵn đúng phần chênh); thanh lưu dưới cũng đổi sang "Chênh lệch" đỏ. Ở cột phải: thẻ tổng có tầng trên đổi màu theo trạng thái (đỏ khi lệch, xanh khi cân).
4. Thông tin thêm (gập): Số hoá đơn, Ngày hoá đơn, Hạn thanh toán, Là bút toán đầu kỳ, Ghi chú, Tự nhập diễn giải, Diễn giải tự sinh, Đảo của phiếu, Do máy sinh, Công ty (chỉ đọc khi có).

**Danh sách trường theo nhóm** (mỗi trường đúng một nhóm; hậu tố `/r` là chỉ đọc luôn hiện, `/d` là chỉ đọc hiện khi khác hoặc có giá trị, `/s` là hệ thống ghi, không có ô; không hậu tố là nhập được):

#### 1.1 Hoá đơn bán, đầu hoá đơn
- Đầu (12): `customer`, `customer_name/r`, `tax_id/r`, `is_return`, `posting_date`, `posting_time`, `set_posting_time`, `due_date`, `return_against`, `address_display/r`, `is_debit_note`, `update_outstanding_for_self`
- Thông tin thêm (gập) (11): `company/d`, `po_no`, `po_date`, `contact_display/d`, `contact_mobile/d`, `contact_email/d`, `territory/d`, `company_address_display/d`, `selling_price_list`, `customer_group/d`, `company_tax_id/d`
- Kế toán (gập) (6): `cost_center`, `debit_to`, `is_opening`, `remarks`, `against_income_account/d`, `use_company_roundoff_cost_center`
- Mặt hàng (2): `items`, `total_qty/r`
- Khối tổng (15): `total/r`, `net_total/d`, `total_taxes_and_charges/d`, `apply_discount_on`, `additional_discount_percentage`, `discount_amount`, `grand_total/r`, `rounding_adjustment/d`, `rounded_total/d`, `in_words/r`, `total_advance/d`, `outstanding_amount/r`, `disable_rounded_total`, `additional_discount_account`, `is_cash_or_non_trade_discount`
- Thuế và phí (4): `taxes_and_charges`, `taxes`, `other_charges_calculation/d`, `item_wise_tax_details/d`
- Điều khoản và trả trước (6): `allocate_advances_automatically`, `advances`, `payment_terms_template`, `payment_schedule`, `ignore_default_payment_terms_template`, `only_include_allocated_payments`
- Đầu ngăn (1): `status/r`

#### 1.7 Hoá đơn mua, đầu hoá đơn
- Đầu (13): `supplier`, `supplier_name/r`, `tax_id/r`, `due_date`, `is_return`, `posting_date`, `posting_time`, `set_posting_time`, `bill_no`, `bill_date`, `return_against`, `billing_address_display/r`, `update_outstanding_for_self`
- Trả ngay (5): `is_paid`, `mode_of_payment`, `cash_bank_account`, `clearance_date`, `paid_amount`
- Thông tin thêm (gập) (7): `company/d`, `address_display/d`, `contact_display/d`, `contact_mobile/d`, `contact_email/d`, `buying_price_list`, `supplier_group/d`
- Kế toán (gập) (6): `cost_center`, `credit_to`, `is_opening`, `against_expense_account/d`, `remarks`, `use_company_roundoff_cost_center`
- Tạm giữ (hộp từ menu ba chấm) (3): `on_hold`, `release_date`, `hold_comment`
- Mặt hàng (2): `items`, `total_qty/r`
- Khối tổng (15): `total/r`, `net_total/d`, `taxes_and_charges_added/d`, `taxes_and_charges_deducted/d`, `total_taxes_and_charges/d`, `apply_discount_on`, `additional_discount_percentage`, `discount_amount`, `grand_total/r`, `rounding_adjustment/d`, `rounded_total/d`, `in_words/r`, `total_advance/d`, `outstanding_amount/r`, `disable_rounded_total`
- Thuế và phí (4): `taxes_and_charges`, `taxes`, `other_charges_calculation/d`, `item_wise_tax_details/d`
- Xoá nợ (gập) (3): `write_off_amount`, `write_off_account`, `write_off_cost_center`
- Điều khoản và trả trước (6): `allocate_advances_automatically`, `advances`, `payment_terms_template`, `payment_schedule`, `ignore_default_payment_terms_template`, `only_include_allocated_payments`
- Đầu ngăn (1): `status/r`

#### 1.2 Hoá đơn bán, dòng hàng
- Cột của bảng (7): `item_code`, `item_name/r`, `qty`, `uom`, `discount_percentage`, `rate`, `amount/r`
- Mở rộng dòng (sửa được) (9): `description`, `conversion_factor`, `margin_type`, `margin_rate_or_amount`, `discount_amount`, `income_account`, `item_tax_template`, `cost_center`, `discount_account`
- Mở rộng dòng (chỉ đọc, hiện khi khác) (9): `stock_uom/d`, `stock_qty/d`, `price_list_rate/d`, `rate_with_margin/d`, `net_rate/d`, `net_amount/d`, `item_group/d`, `stock_uom_rate/d`, `distributed_discount_amount/d`
- Hệ thống ghi (2): `item_tax_rate/s`, `sales_invoice_item/s`

#### 1.8 Hoá đơn mua, dòng hàng
- Cột của bảng (7): `item_code`, `item_name/r`, `qty`, `uom`, `discount_percentage`, `rate`, `amount/r`
- Mở rộng dòng (sửa được) (8): `description`, `conversion_factor`, `discount_amount`, `expense_account`, `item_tax_template`, `cost_center`, `margin_type`, `margin_rate_or_amount`
- Mở rộng dòng (chỉ đọc, hiện khi khác) (9): `stock_uom/d`, `stock_qty/d`, `price_list_rate/d`, `net_rate/d`, `net_amount/d`, `item_group/d`, `stock_uom_rate/d`, `rate_with_margin/d`, `distributed_discount_amount/d`
- Hệ thống ghi (2): `item_tax_rate/s`, `purchase_invoice_item/s`

#### 1.3 Hoá đơn bán, dòng thuế
- Cột của bảng (5): `charge_type`, `account_head`, `rate`, `tax_amount/r`, `net_amount/r`
- Mở rộng dòng (sửa được) (5): `row_id`, `cost_center`, `description`, `included_in_print_rate`, `dont_recompute_tax`
- Mở rộng dòng (chỉ đọc, hiện khi khác) (3): `total/d`, `tax_amount_after_discount_amount/d`, `set_by_item_tax_template/d`

#### 1.9 Hoá đơn mua, dòng thuế
- Mở rộng dòng (sửa được) (6): `category`, `row_id`, `included_in_print_rate`, `cost_center`, `description`, `dont_recompute_tax`
- Cột của bảng (6): `add_deduct_tax`, `charge_type`, `account_head`, `rate`, `tax_amount/r`, `net_amount/r`
- Mở rộng dòng (chỉ đọc, hiện khi khác) (3): `tax_amount_after_discount_amount/d`, `total/d`, `set_by_item_tax_template/d`

#### 1.4 Hoá đơn bán, tiền trả trước đã cấn
- Cột của bảng (4): `reference_type/r`, `reference_name/r`, `advance_amount/r`, `allocated_amount`
- Mở rộng dòng (2): `remarks/d`, `reference_row/d`

#### 1.5 Lịch thanh toán (dùng chung)
- Cột của bảng (7): `payment_term`, `due_date`, `invoice_portion`, `payment_amount`, `mode_of_payment`, `paid_amount/r`, `outstanding/r`
- Mở rộng dòng (sửa được) (9): `description`, `discount_date`, `discount_type`, `discount`, `due_date_based_on`, `credit_days`, `credit_months`, `discount_validity_based_on`, `discount_validity`
- Mở rộng dòng (chỉ đọc, hiện khi khác) (1): `discounted_amount/d`

#### 1.6 Thuế theo từng dòng hàng (dùng chung)
- Dòng gập "Thuế theo từng dòng hàng" (5): `item_row/d`, `tax_row/d`, `rate/d`, `amount/d`, `taxable_amount/d`

#### 3.1 Chứng từ thanh toán, đầu
- Đầu (6): `payment_type`, `posting_date`, `mode_of_payment`, `party_type`, `party`, `party_name/r`
- Thông tin thêm (1): `company/d`
- Tiền (11): `cost_center`, `paid_from`, `paid_from_bank_account/d`, `paid_to`, `paid_to_bank_account/d`, `paid_amount`, `received_amount/d`, `reference_no`, `reference_date`, `bank_account`, `party_bank_account`
- Hệ thống ghi (11): `base_paid_amount/s`, `base_received_amount/s`, `base_total_allocated_amount/s`, `title/s`, `base_total_taxes_and_charges/s`, `base_paid_amount_after_tax/s`, `base_received_amount_after_tax/s`, `paid_from_account_type/s`, `paid_to_account_type/s`, `base_in_words/s`, `payment_term_discounts_calculated/s`
- Phân bổ (4): `references`, `total_allocated_amount/r`, `unallocated_amount/r`, `difference_amount/r`
- Khấu trừ (gập) (1): `deductions`
- Diễn giải (gập) (3): `remarks/r`, `custom_remarks`, `in_words/r`
- Kế toán (gập) (5): `bank/d`, `bank_account_no/d`, `book_advance_payments_in_separate_party_account`, `reconcile_on_advance_payment_date`, `is_opening`
- Thuế (gập) (6): `purchase_taxes_and_charges_template`, `sales_taxes_and_charges_template`, `taxes`, `total_taxes_and_charges/d`, `paid_amount_after_tax/d`, `received_amount_after_tax/d`

#### 3.2 Chứng từ thanh toán, dòng phân bổ
- Cột của bảng (6): `reference_doctype`, `reference_name`, `due_date/r`, `total_amount/r`, `outstanding_amount/r`, `allocated_amount`
- Mở rộng dòng (chỉ đọc, hiện khi khác) (4): `bill_no/d`, `account/d`, `payment_term_outstanding/d`, `payment_term_discount/d`
- Mở rộng dòng (sửa được) (1): `payment_term`
- Hệ thống ghi (5): `account_type/s`, `payment_type/s`, `reconcile_effect_on/s`, `advance_voucher_type/s`, `advance_voucher_no/s`

#### 3.3 Chứng từ thanh toán, dòng khấu trừ
- Cột của bảng (4): `account`, `cost_center`, `amount`, `description`

#### 3.4 Chứng từ thanh toán, dòng thuế
- Cột của bảng (5): `charge_type`, `account_head`, `rate`, `tax_amount/r`, `add_deduct_tax`
- Mở rộng dòng (sửa được) (4): `row_id`, `description`, `cost_center`, `included_in_paid_amount`
- Mở rộng dòng (chỉ đọc, hiện khi khác) (2): `total/d`, `net_amount/d`
- Hệ thống ghi (3): `base_tax_amount/s`, `base_total/s`, `base_net_amount/s`

#### 4.1 Phiếu kế toán, đầu
- Hệ thống ghi (2): `title/s`, `total_amount_currency/s`
- Đầu (8): `voucher_type`, `posting_date`, `cheque_no`, `cheque_date`, `write_off_based_on`, `write_off_amount`, `pay_to_recd_from`, `mode_of_payment`
- Thông tin thêm (gập) (10): `company/d`, `user_remark`, `remark/d`, `bill_no`, `bill_date`, `due_date`, `is_opening`, `reversal_of/d`, `is_system_generated/d`, `custom_remark`
- Dòng bút toán (1): `accounts`
- Khối cân Nợ Có (5): `total_debit/r`, `total_credit/r`, `difference/r`, `total_amount/d`, `total_amount_in_words/d`

#### 4.2 Phiếu kế toán, dòng bút toán
- Cột của bảng (5): `account`, `party_type`, `party`, `debit_in_account_currency`, `credit_in_account_currency`
- Mở rộng dòng (chỉ đọc, hiện khi khác) (3): `account_type/d`, `reference_due_date/d`, `against_account/d`
- Mở rộng dòng (sửa được) (6): `cost_center`, `reference_type`, `reference_name`, `is_advance`, `user_remark`, `bank_account`
- Hệ thống ghi (5): `debit/s`, `credit/s`, `reference_detail_no/s`, `advance_voucher_type/s`, `advance_voucher_no/s`

**Bảng đếm ô khớp bảng trường** (đếm bằng chương trình đọc các bảng GĐ1 của hai tệp trường, đã kiểm mỗi trường được đặt vào đúng một nhóm; chạy lại khi bảng trường đổi):

| Bảng trường | Tên | Tổng GĐ1 | Nhập được | Chỉ đọc, luôn hiện | Chỉ đọc, hiện khi khác hoặc có giá trị | Hệ thống ghi, không có ô |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| hoa-don 1.1 | Hoá đơn bán, đầu hoá đơn | 57 | 32 | 9 | 16 | 0 |
| hoa-don 1.7 | Hoá đơn mua, đầu hoá đơn | 65 | 40 | 9 | 16 | 0 |
| hoa-don 1.2 | Hoá đơn bán, dòng hàng | 27 | 14 | 2 | 9 | 2 |
| hoa-don 1.8 | Hoá đơn mua, dòng hàng | 26 | 13 | 2 | 9 | 2 |
| hoa-don 1.3 | Hoá đơn bán, dòng thuế | 13 | 8 | 2 | 3 | 0 |
| hoa-don 1.9 | Hoá đơn mua, dòng thuế | 15 | 10 | 2 | 3 | 0 |
| hoa-don 1.4 | Hoá đơn bán, tiền trả trước đã cấn | 6 | 1 | 3 | 2 | 0 |
| hoa-don 1.10 | Hoá đơn mua, tiền trả trước đã cấn | 6 | 1 | 3 | 2 | 0 |
| hoa-don 1.5 | Lịch thanh toán (dùng chung) | 17 | 14 | 2 | 1 | 0 |
| hoa-don 1.6 | Thuế theo từng dòng hàng (dùng chung) | 5 | 0 | 0 | 5 | 0 |
| so-va-thanh-toan 3.1 | Chứng từ thanh toán, đầu | 48 | 22 | 6 | 9 | 11 |
| so-va-thanh-toan 3.2 | Chứng từ thanh toán, dòng phân bổ | 16 | 4 | 3 | 4 | 5 |
| so-va-thanh-toan 3.3 | Chứng từ thanh toán, dòng khấu trừ | 4 | 4 | 0 | 0 | 0 |
| so-va-thanh-toan 3.4 | Chứng từ thanh toán, dòng thuế | 14 | 8 | 1 | 2 | 3 |
| so-va-thanh-toan 4.1 | Phiếu kế toán, đầu | 26 | 15 | 3 | 6 | 2 |
| so-va-thanh-toan 4.2 | Phiếu kế toán, dòng bút toán | 19 | 11 | 0 | 3 | 5 |
| **Cộng** |  | **364** | **197** | **47** | **90** | **30** |

Đọc bảng: cột "hệ thống ghi" của chứng từ thanh toán 3.1 (11) và dòng phân bổ 3.2 (5), dòng thuế 3.4 (3), phiếu 4.1 (2) và 4.2 (5) là các cột `base_*` theo tiền công ty, tên nội bộ (`title`,
`paid_from_account_type`…) và mã nối chứng từ nguồn: cột trong bảng dữ liệu nhưng không có ô, vì giai đoạn 1 một tiền tệ (đã quyết ở "Quy ước chung", Số tiền); không ô nào bị bỏ trong số các ô người dùng nhập hay đọc.
Ô "chỉ đọc, hiện khi khác" là các ô gom trong dải mở rộng hoặc dòng gập, vẫn có chỗ và hiện khi có giá trị.

#### Ô của từng dòng (dải mở rộng)

Hiện cùng một khuôn trong form và xem: lưới ba cột ở bề rộng thân từ 56rem (bốn cột), hai cột dưới đó. Ô tài khoản chiếm hai phần. Ví dụ dòng hàng hoá đơn bán: Mô tả (cả hàng), Tài khoản doanh thu\* (hai phần),
Trung tâm chi phí\*, Mẫu thuế mặt hàng, Chiết khấu (tiền), Loại cộng thêm, rồi **chỉ khi khác** Đơn giá thuần, Thành tiền thuần, Đơn giá theo bảng giá, Đơn vị kho và Số lượng theo kho (khác đơn vị bán), Chiết khấu thêm đã phân bổ.
Chi tiết từng ô, nhóm theo bảng trường, nằm ở danh sách phía trên (các nhóm "Mở rộng dòng").

#### 768 và 390: thứ tự, phần dính, bàn phím số

- **Thứ tự ở 390, form hoá đơn**: đầu ngăn gọn (một hàng: tile, loại và số, ×) rồi chọn loại, Khách hàng, Ngày và Hạn (hai ô một hàng, mỗi ô 170px), **Mặt hàng (thẻ đầu tiên đã nằm trong màn thứ nhất: khoảng 370px từ mép trên)**,
  khối tổng, các phần gập, thanh lưu. Hiện nay phải cuộn hai màn mới tới dòng hàng; trong mockup dòng hàng đầu tiên hiện ngay ở màn thứ nhất (844px).
- **Phần dính**: đầu ngăn (không dính ở 390 để lấy chỗ; số chứng từ vẫn thấy vì ô tile và × ở hàng đầu), thanh dưới (dính, 64px, có tổng), tab của ngăn xem (dính dưới đầu). Thanh dưới che dòng cuối? Không: thân có
  đệm dưới bằng chiều cao thanh cộng 16px (luật của trang Cài đặt, giữ).
- **768**: ngăn trọn màn (768px), không cột phải; bảng sửa là thẻ (dưới 48rem tính theo ngăn); bảng xem còn là bảng đến khi ngăn dưới 40rem. Khối tổng dưới bảng căn phải.
- **Bàn phím số**: số lượng, đơn giá, tiền: `inputMode='decimal'`/`'numeric'`, `enterKeyHint='next'` (dòng kế), `'done'` ở ô cuối của dòng cuối; không bật bàn phím khi chạm nút ⌄. Ô ngày dùng bộ chọn riêng của `DatePicker` (không để bàn phím ngăn).
- Nút trong dòng của thẻ: 44px; khoảng giữa hai ô của thẻ 8px; ô trong thẻ rộng bằng nhau (ba ô số lượng, đơn giá, chiết khấu mỗi ô 108px ở 390).

#### Màu, chữ, khoảng cách (hai nền, token có sẵn)

- **Nền và viền**: thân `--background`; thẻ, ô nhập `--card`; viền `--border` mảnh (nét đứt `--input` cho ô khoá); dải mở rộng và đầu bảng `--muted`; khối tổng tầng trên `--accent` và `--accent-foreground` (ở nền tối `#1f2a38` và `#6ab4ff`, tỷ lệ tương phản 6,63).
  Đường kẻ cột bảng `--column-line` (`color-mix(in oklab, var(--border) 60%, transparent)`).
- **Số hiệu tài khoản đậm, màu gốc**: lớp `--tone-*` đã có (Tài sản xanh dương, Nợ phải trả cam, Doanh thu xanh lá, Chi phí hồng); ở mockup dùng đúng `--tone-*-foreground` để nền tối đủ độ sáng.
- **Màu trạng thái**: đúng `--status-*` và `--status-pay-*` ở bảng "Vòng đời". Chênh lệch khác 0 và lỗi dùng `--destructive` (viền, chữ) và `--destructive` pha 6 đến 10% với `--card` làm nền; cân đúng dùng `--tone-green`; Chưa phân bổ dùng `--tone-amber`.
- **Chữ**: nền cỡ 14px; nhãn ô 13px đậm vừa `--secondary-foreground`; dòng phụ 12,5px `--muted-foreground`; tiêu đề phần 14px đậm; số chứng từ 20px (18px ở 390); số tổng 24px đậm (18px trong thanh dưới); số `tabular-nums`, căn phải.
- **Khoảng cách**: giữa hai ô cùng hàng 16px, giữa hai hàng 14px; giữa hai phần 22px; trong thẻ 14 đến 16px; thân ngăn lề 24px (12px ở 390); dải mở rộng lề 16px. Khác lần trước: khoảng giữa hai phần lớn hơn rõ khoảng giữa hai ô (22px so với 14px), để nhịp đọc rõ mà không cần viền.
- **Hai nền**: mọi giá trị ở trên là token nên đổi theo nền; ở mockup đã chụp đủ 4 bề rộng, sáng và tối (xem "Mockup" ở đầu mục).

#### Luật đề xuất cho `.agents/rules/components.md` (chưa sửa tệp ấy, chờ chủ dự án)

1. **Mỗi thông tin một lần trên một màn** (chín điểm ở "Luật chung"); giá trị suy ra bằng nhau chỉ hiện khi khác; ô trống không hiện ở chế độ xem.
2. **Thứ bậc nút bốn tầng** (bảng ở mục Nút): đúng một nút chính; nút phụ là `secondary`; nút nhẹ `ghost`; nút biểu tượng có tooltip và `aria-label`, ≥ 44px khi chạm.
   **Cần chủ dự án chốt vì đảo một quyết định cũ**: quyết định 2026-11-21 làm mọi `outline` có nhãn thành "ghost xanh" (`compact.css`). Đề xuất giữ nguyên quy tắc theme đó **cho đúng một nút** là nút phụ quan trọng nhất cạnh nút chính (nếu có), và mọi nút phụ khác của chứng từ dùng `secondary` (không viền).
   Không đổi `compact.css` trong lần build này; chứng từ dùng `secondary`. Chip lọc và nhãn trạng thái không phải nút (mục Nút).
3. **Chuẩn hộp thoại** (ba cỡ, đầu có loại và tiêu đề, chân một hàng, `Esc` và `Enter`, không hộp trên hộp, lọc trong hộp tự áp).
4. **Sửa một dòng của bảng không mở hộp** mà mở rộng tại chỗ (dải `--muted`, một lúc một dải); điện thoại cũng mở trong thẻ.
5. **Ô bắt buộc đánh dấu bằng dấu sao nhỏ; không ghi "không bắt buộc"**; công tắc nằm trong ô lưới, không chiếm hàng; ô khoá không xám: khung nét đứt, chữ thường, nút khoá cuối ô.
6. **Cột tổng tiền luôn thấy**: cột phải dính khi ngăn rộng từ 64rem, thanh dưới có tổng khi hẹp hơn.
7. **Trạng thái lệch hay lỗi đổi màu cả khối** (đỏ nhạt, viền đỏ, chữ nói lệch bao nhiêu và việc làm được), không chỉ đổi màu một chữ.

### Luồng thao tác

"Bấm" là một lần bấm chuột hoặc chạm; gõ chữ và phím tắt không tính. "Hiện nay" là cách app đang chạy theo ảnh và mã đã đọc.

| Luồng | Hiện nay | Sau khi làm lại |
| --- | --- | --- |
| 1. Lập hoá đơn bán 3 dòng bằng bàn phím tới duyệt | tới 14 bấm chuột và cuộn hai màn tới dòng hàng | 0 bấm chuột, 3 phím tắt ngoài phím gõ |
| 2. Sửa một dòng có chiết khấu | bấm mở hộp, đọc 14 ô dọc, sửa, đóng hộp | 1 bấm (hoặc `Ctrl Enter`), sửa tại chỗ |
| 3. Hoá đơn trả hàng | mở form, chọn loại, tìm hoá đơn gốc trong ô cuộn | 3 bấm từ ngăn xem (hoặc chọn Trả hàng ở form) |
| 4. Phiếu thu lấy chứng từ còn nợ rồi phân bổ | hộp có nút Lọc rồi Lấy; số tiền nằm dưới mép | 5 bấm, hộp tự lọc, số tiền ở màn đầu |
| 5. Phiếu kế toán lệch Nợ Có rồi sửa | thấy ba số nhạt, không biết lệch hay không | dải đỏ nói lệch bao nhiêu, 1 bấm "Thêm dòng cân" |
| 6. Xem hoá đơn đã duyệt rồi ghi nhận thanh toán | bấm nút, ngăn đổi sang form dài | 2 bấm, hộp `md` năm ô, không rời ngăn |
| 7. Lỗi khi lưu | tự tìm ô lỗi ngoài màn hình | dải lỗi đầu thân, 1 bấm tới ô lỗi |
| 8. Rời form khi chưa lưu | hộp hai nút | hộp ba nút nói số ô, "Lưu nháp rồi đi" |

#### Luồng 1: lập hoá đơn bán 3 dòng bằng bàn phím, từ đầu tới duyệt

Giả sử đang ở danh sách Hoá đơn bán. Dòng đầu mỗi bước ghi gõ gì, dòng sau ghi thấy gì.

1. Nhấn `N` (phím tắt của nút Tạo hoá đơn, ghi trong nút, như Stripe). Ngăn mở bên phải, form trống: con trỏ ở ô Khách hàng, đầu ngăn "Mới" và nhãn Nháp, chọn loại "Bán" đang bật.
   Thanh dưới: tổng 0 (hẹp) hoặc cột phải "Tổng phải trả 0". Bảng có một hàng "Chọn khách hàng trước".
2. Gõ "Sao Mai". Danh sách mở dưới ô, lọc theo từng phím (150ms), dòng đầu được chọn; nhấn `Enter`. Ô hiện tên; dưới ô hiện "MST 0112953177. 12 Nguyễn Trãi…". Ngày hạch toán là hôm nay (ô khoá); Hạn thanh toán tự điền theo điều khoản của khách. Con trỏ nhảy sang ô Hạn.
3. Nhấn `Tab` để giữ hạn, `Tab` nữa: con trỏ vào ô Mặt hàng của dòng 1 (đã được thêm). Gõ "asus": danh sách mặt hàng; `Enter`. Dòng điền tên, ĐVT "Cái", số lượng 1, đơn giá từ bảng giá; con trỏ ở ô Số lượng. Cột phải: Tổng phải trả 18.590.000.
4. Gõ "1", `Tab`, đơn giá giữ, `Tab`, chiết khấu bỏ trống, `Tab`: con trỏ xuống ô Mặt hàng của **dòng 2 mới** (Tab ở ô cuối thêm dòng). Gõ "keychron", `Enter`, gõ "5". Dòng 3: tương tự "chuột logitech", số lượng 2; đơn giá 450.000.
5. Tới ô Chiết khấu của dòng 3 gõ "10". Thành tiền 810.000; Tổng phải trả 29.876.000 (đã cộng thuế GTGT 10% từ mẫu thuế của khách). Số này luôn thấy: cột phải (1440) hoặc thanh dưới (1024, 768, 390).
6. Nhấn `Ctrl S`. Nút "Lưu nháp" thành "Đang lưu…", rồi ngăn **chuyển sang dạng xem** với số HDB-2026-00xxx, nhãn Nháp, nút chính **Duyệt**. (Không rời ngăn, không mất tổng.)
7. Nhấn `Ctrl Shift S` từ form (hoặc bấm Duyệt ở dạng xem): hộp `sm` "Ghi sổ hoá đơn này? Sau khi ghi, muốn sửa phải huỷ rồi nhân bản." Huỷ, **Ghi sổ**. Nhấn `Enter`. Nhãn thành Chưa trả, nút chính thành "Ghi nhận thanh toán", tab Bút toán có bốn dòng cân.
- **Lỗi và lối lui**: Hết 0 bấm chuột là cả luồng; bấm × giữa chừng hỏi giữ hay bỏ (luồng 8). Đổi khách khi đã có dòng: hỏi "Lấy lại đơn giá theo bảng giá của khách mới?".
- **Tính được**: chuột tối đa 3 bấm thay cho phím (khách, mặt hàng, Lưu). Hiện nay ít nhất 14 bấm chuột (khách 2, ngày hạch toán công tắc 1, thêm dòng 3, chọn mặt hàng 6, lưu 1, duyệt 1) và cuộn hai màn ở 390.

#### Luồng 2: sửa một dòng có chiết khấu

1. Ở form hoặc xem nháp, bấm ⌄ cuối dòng 3 "Chuột không dây Logitech M331" (hoặc `Ctrl Enter` khi con trỏ ở dòng). Một dải `--muted` mở ngay dưới dòng đó; các dòng dưới đẩy xuống, không có lớp phủ.
2. Dải có Mô tả, Tài khoản doanh thu\* (511 xanh lá), Trung tâm chi phí\*, Mẫu thuế mặt hàng, Chiết khấu (tiền) = 90.000, Loại cộng thêm; và chữ "Đơn giá thuần 405.000 sau chiết khấu 10%" **chỉ vì đang có chiết khấu**.
3. Gõ "15" ở ô Chiết khấu % của dòng (ô nằm ngay trong dòng, không cần mở dải để sửa %). Chiết khấu (tiền) trong dải đổi thành 135.000, thành tiền 765.000, tổng 29.831.500 → 29.829.250 sau thuế (trình duyệt tính ngay, không đợi server).
4. Sửa tiền thay cho %: gõ "100.000" ở Chiết khấu (tiền): ô % thành 22,2 (tự suy ra). Hai ô không cùng đúng: ô vừa sửa thắng.
5. Nhấn `Ctrl Enter` hoặc bấm "Thu gọn": dải đóng, dòng 3 còn nguyên giá trị mới.
- **Lỗi**: tài khoản doanh thu bị trống (mặt hàng chưa khai): dải tự mở khi lưu và ô viền đỏ, câu "Mặt hàng này chưa có tài khoản doanh thu".
- **Điện thoại**: cùng luồng, dải mở trong thẻ, nút ⌄ cao 44px.

#### Luồng 3: hoá đơn trả hàng

1. Ở ngăn xem hoá đơn đã duyệt HDB-2026-00003, bấm ⋯ (một nút chính "Ghi nhận thanh toán" vẫn nằm đầu ngăn). Menu có nhóm thao tác: "Tạo hoá đơn trả hàng", "Tạo điều chỉnh tăng"; nhóm cuối: "Huỷ" chữ đỏ.
2. Bấm "Tạo hoá đơn trả hàng". Ngăn **thay** bằng form Hoá đơn bán mới, chọn loại tự đặt "Trả hàng", Hoá đơn gốc điền và khoá (chỉ đọc, ô khoá nét đứt), dòng hàng chép với số lượng **âm**, khoá cột mặt hàng.
3. Gõ số lượng "-1" ở dòng cần trả (hoặc bấm × bỏ dòng không trả). Khối tổng đổi nhãn thành "Tổng trả lại" và số âm hiện dấu trừ; công tắc "Tự giữ số còn nợ" hiện trong ô lưới cạnh Hoá đơn gốc khi trả hàng có hoá đơn gốc.
4. `Ctrl S` rồi Duyệt như luồng 1. Hoá đơn gốc nhận nhãn "Đã có trả hàng" ở khối Liên quan; hoá đơn trả hàng có nhãn Trả hàng và nút chính **Hoàn tiền** nếu còn.
- **Lối lui**: × đầu ngăn (hỏi). Hoá đơn gốc đã trả hết: menu vẫn có, hộp xác nhận nói "Hoá đơn đã trả; trả hàng sẽ tạo khoản hoàn".

#### Luồng 4: phiếu thu lấy chứng từ còn nợ rồi phân bổ

1. Ở danh sách Chứng từ thanh toán bấm "Tạo" (menu ba kiểu: chọn Thu tiền). Form hiện: chọn Thu tiền bật; con trỏ ở Khách hàng.
2. Gõ "An Phát", `Enter`. Ô Tiền vào tài khoản tự điền "1121 Tiền gửi ngân hàng Vietcombank" theo hình thức mặc định; Số chứng từ ngân hàng và Ngày hiện dấu sao (bắt buộc) vì có tài khoản ngân hàng.
3. Bấm "Lấy chứng từ còn nợ" (nút phụ, đầu phần Phân bổ). Hộp `lg` mở: lọc đã áp sẵn 30 ngày; bảng có HDB-2026-00003, HDB-2026-00007, HDB-2026-00011, hai dòng đầu được chọn sẵn khi tự chia. Chân "Đã chọn 2 chứng từ, còn nợ 63.985.000".
4. Bỏ dòng 3 nếu đã chọn (ô chọn); đổi "Còn nợ từ" gõ "20000000": bảng lọc sau 300ms, không bấm Lọc. Nhấn `Enter`: hộp đóng, **bảng phân bổ có hai dòng**, Phân bổ mặc định bằng còn nợ theo hạn cũ trước, tổng ghi ở cột phải.
5. Gõ "50.000.000" ở Số tiền thu: dòng 1 Phân bổ 23.985.000, dòng 2 Phân bổ 26.015.000 (đã chia theo hạn). Cột phải: Số tiền thu 50.000.000, Đã phân bổ 50.000.000, Chênh lệch 0.
6. Sửa tay dòng 2 thành 20.000.000: Chưa phân bổ 6.015.000 màu hổ phách, câu "thành tiền trả trước của khách khi ghi sổ". Bấm Lưu nháp. Duyệt: hộp xác nhận nhắc phần chưa phân bổ.
- **Lỗi**: Phân bổ vượt Còn nợ: ô viền đỏ, câu "Vượt còn nợ 40.000.000"; server đọc lại còn nợ khi lưu, báo dòng nào thay đổi bằng dải lỗi đầu thân.

#### Luồng 5: phiếu kế toán lệch Nợ Có rồi sửa

1. Tạo phiếu kế toán mới, loại Phiếu kế toán; bấm "Thêm dòng đầu tiên" (hoặc Tab). Dòng 1: gõ "642", `Enter` nhận 642 Chi phí quản lý doanh nghiệp (số hiệu hồng đậm), gõ "5000000" ở Nợ. Ô Đối tượng ghi "Không áp dụng".
2. `Tab` tới dòng 2, gõ "111" nhận Tiền mặt, ô Có gõ "3750000". Dải dưới bảng **đổi nền đỏ nhạt**: "Tổng Nợ 5.000.000, Tổng Có 3.750.000, Lệch 1.250.000, Nợ nhiều hơn Có. Cân bằng thì mới ghi sổ được." Thanh dưới: "Chênh lệch 1.250.000" đỏ. Cột phải (1440): tầng trên thẻ đỏ "Chênh lệch 1.250.000".
3. Bấm "Thêm dòng cân 1.250.000": dòng 3 thêm, con trỏ ở ô tài khoản, ô Có đã điền 1.250.000; gõ "3388" nhận Phải trả khác. Dải thành xanh "Cân", thanh dưới "Nợ và Có Cân 5.000.000".
   (Hoặc sửa Có dòng 2 lên 5.000.000; dải thành xanh.)
4. `Ctrl S` lưu nháp; Duyệt khi cần.
- **Lỗi**: bấm Duyệt khi còn lệch: cuộn tới dải và nháy, không hộp lỗi (người dùng đã thấy dải).

#### Luồng 6: xem hoá đơn đã duyệt rồi ghi nhận thanh toán

1. Từ danh sách bấm hàng HDB-2026-00003. Ngăn mở: đầu "Hoá đơn bán, HDB-2026-00003, Trả một phần, Quá hạn 3 ngày", nút chính "Ghi nhận thanh toán", tab Chi tiết. Meta, bảng dòng hàng (năm cột, không cuộn ngang), khối tổng (cột phải 1440, dưới bảng ở 1024) với Còn nợ 23.985.000.
2. Bấm "Ghi nhận thanh toán". Hộp `md`: Số tiền đã điền 23.985.000 (có thể sửa), Ngày hôm nay, Hình thức Chuyển khoản, Tiền vào 1121; gõ Số chứng từ ngân hàng "0458" (bắt buộc), Ngày đã điền.
3. `Enter` hoặc bấm Ghi nhận. Hộp đóng, thông báo "Đã ghi nhận 23.985.000, mở PT-2026-00009"; trong ngăn, nhãn đổi Đã trả, nút chính biến mất, khối tổng Còn nợ 0, "Các lần thanh toán" thêm một dòng.
- **Lối lui**: `Esc` đóng không đổi gì; "Mở form đầy đủ" thay ngăn bằng form (nút quay lại về chứng từ cũ).

#### Luồng 7: lỗi khi lưu

1. Lưu hoá đơn thiếu khách, dòng 2 chưa có tài khoản doanh thu, hạn trước ngày hạch toán. Con trỏ không nhảy lung tung: dải đầu thân hiện "Chưa lưu được, 3 chỗ cần sửa" và ba liên kết; ba ô viền đỏ và có câu dưới ô; dòng 2 nền đỏ rất nhạt; thanh dưới "3 chỗ cần sửa trước khi lưu" đỏ.
2. Bấm liên kết đầu: thân cuộn tới ô Khách hàng, con trỏ vào ô. Chọn khách: dòng lỗi này biến khỏi dải (còn hai). Bấm "2 chỗ cần sửa" ở thanh dưới tới lỗi kế (dòng 2: dải mở rộng tự mở).
3. Hết lỗi, `Ctrl S` lưu. Dữ liệu đang sửa không mất ở mọi bước; lỗi mạng thì dải ghi "Không nối được máy chủ, dữ liệu vẫn còn" và nút Thử lại.

#### Luồng 8: rời form khi chưa lưu

1. Đã sửa 9 ô; bấm × hoặc `Esc`. Hộp `sm`: "Còn 9 ô chưa lưu ở hoá đơn này" với ba nút: **Lưu nháp rồi đóng** (chính), "Bỏ thay đổi", "Ở lại" (có focus).
2. "Lưu nháp rồi đóng": lưu; thành công thì đóng ngăn; bị từ chối (lỗi) thì ở lại, đóng hộp và hiện dải lỗi như luồng 7.
3. Chưa sửa gì (mới mở): × đóng ngay, không hộp.
- Đóng tab trình duyệt vẫn dùng hộp của trình duyệt như hiện nay.

### Ghi chú ngoài phạm vi (để phiên khác dùng)

- **Danh sách và lọc (phiên R2)**: nút "Lọc" viền xanh và chip lọc cùng dáng nút (cùng nguyên nhân 5); `FoldingFilterBar` nên dùng chip bật tắt (ngôn ngữ Linear) và nút "Lọc" là nút phụ. Ảnh `02-hoa-don-ban-loc-panel-*` cho thấy bảng lọc là hộp riêng.
- **Danh sách hoá đơn**: ở ảnh 1440, cột Trạng thái mang nhãn thanh toán đúng; nhãn "Quá hạn" nên là nhãn thứ hai như ở ngăn (cùng luật một trạng thái một nhãn).
- **Ngăn xem danh mục** (mặt hàng, khách hàng): vẫn dùng `LinesEditor` và `CatalogFields`; các luật "không câu dẫn", "dấu sao bắt buộc", "ô khoá không xám" nên áp luôn, nhưng việc đổi `CatalogFields` chung phải qua kiểm danh mục (xem kế hoạch).
- **Báo cáo, đối trừ**: các hộp của chúng (lọc báo cáo, hộp đối trừ) nên theo chuẩn hộp ở đây.

### Kế hoạch build

Bốn việc build, mỗi việc một ngữ cảnh mới (Sonnet, mức vừa; việc A cần cẩn thận hơn nên đọc kỹ). A chạy trước và phải commit; B, C, D chạy sau A, có thể song song nhưng
**tsc, eslint, vitest và Playwright chạy lần lượt trong `flock /tmp/erp2-heavy.lock`**, eslint chỉ trên tệp vừa sửa. Mỗi việc: chỉ `git add` tệp của mình, commit tiếng Anh, không push.

**Nguyên tắc để không vỡ màn khác**: **không sửa `CatalogFields` và `LinesEditor` dùng chung** với danh mục (mặt hàng, khách hàng, mẫu thuế, bảng giá, Users, vai trò). Khung mới nằm trong thư mục mới
`client/components/document-form/`; màn chứng từ chuyển sang dùng nó, màn khác giữ nguyên. Những chỗ phải đổi component dùng chung ghi ở bảng dưới; mỗi chỗ có tuỳ chọn mới (mặc định không đổi hành vi).

| Việc | Nội dung | Tệp | Tầng |
| --- | --- | --- | --- |
| A | Khung chung | `client/components/document-form/` (mới): `document-form.tsx` (lưới ô và `Field` có dấu sao bắt buộc, `LockedDate`), `doc-lines.tsx` (bảng sửa tại chỗ, dải mở rộng, thẻ, phím tắt), `doc-totals.tsx`, `doc-bar.tsx` (thanh lưu nút tách đôi), `doc-fold.tsx` (nhóm gập có tóm tắt), `doc-view.tsx` (meta `dl`, bảng xem, dải huỷ), `doc-dialog.tsx` (ba cỡ), `doc-errors.tsx` (dải lỗi, cuộn tới ô); `client/components/record-page/record-page.tsx` (tuỳ chọn `frame='document'`: cột phải chỉ từ `@min-[64rem]`, khối tổng nhận từ props, không "Tóm tắt" ở đầu thân); `client/routing/route-leave-boundary.tsx` (tuỳ chọn `save` đã có từ lần trước, dùng lại); `client/theme/themes/compact.css` và `default.css` **không đổi**; locale `client/locales/accounting-doc/` (khoá chung `doc.required`, `doc.shortcuts`, `doc.leave.*`); tests `tests/client/document-form.test.tsx` | chung, mới |
| B | Hoá đơn bán và mua | `client/pages/accounting/invoices/form.tsx` (dựng lại bằng khung A; `calc.ts`, `engine.ts`, `kinds.ts` giữ), `record-drawer.tsx` (ngăn xem), thêm `pay-dialog.tsx` (hộp Ghi nhận thanh toán), `list-page.tsx` không đổi; `client/components/accounting-document/document-badges.tsx` (một nhãn trạng thái); locale `accounting-invoice/*`; tests `tests/client/accounting-invoice-form.test.tsx` (từ `page-harness`), test server cho luồng tạo thanh toán từ hộp | riêng |
| C | Chứng từ thanh toán | `client/pages/accounting/payments/form.tsx`, `record-drawer.tsx`, `outstanding-dialog.tsx` (thành hộp `lg` tự lọc), `layout.tsx`; locale `accounting-payment/*`; tests | riêng |
| D | Phiếu kế toán | `client/pages/accounting/journal/form.tsx`, `fill-bar.tsx`, `quick-entry.tsx`, `record-drawer.tsx`; khối cân Nợ Có trong `client/components/document-form/` (thêm hàm `DocBalance` ở A); locale; tests | riêng |

**Việc A đã build (2026-11-29, commit `df93c84`).** Khung chung nằm ở `client/components/document-form/` (nhập từ `#components/document-form`), cộng `RecordPage frame='document'`, `DatePicker lockable`, locale `doc.*` ba ngôn ngữ, trang thử chỉ có ở dev `/dev/document-frame`, test `tests/client/document-form.test.tsx`. B, C, D chưa chuyển sang khung. Khác bản thiết kế: (1) khối tổng không phải prop của `RecordPage` mà là ô `totals` của `DocumentFrame` trong tab, vì ở ngăn hẹp nó phải nằm ngay dưới bảng dòng; `frame='document'` chỉ bỏ cột phụ và "Tóm tắt" và bỏ lề thân; (2) `DocBalance` chưa làm, thuộc việc D; (3) `DocBar` không tự gắn phím `Esc` (ngăn có chốt rời form riêng), chỉ ghi `Esc` trong nút và gắn `Ctrl S`, `Ctrl Shift S`; (4) ô khoá bỏ biểu tượng lịch để chữ ngày không bị cắt ở ô một phần; (5) cột phải rộng 20rem (như mockup), không 22rem; (6) `Hoàn tác 8 giây` của xoá dòng chưa làm, do màn gọi `onRemove` tự đặt; (7) test Playwright luồng 1 đến 8 để việc B đến D viết khi có màn thật.

**Việc C đã build (2026-11-29).** Chứng từ thanh toán (form lập, ngăn xem, hộp "Lấy chứng từ còn nợ") chạy trên khung chung; chi tiết, nơi đặt từng trường và cách kiểm nằm ở `.agents/rules/accounting.md`, mục "Màn chứng từ thanh toán trên khung chung". Cùng đợt sửa `DocLines` (cột tiền không còn bị cắt ở 390: thẻ dòng cho tên cả hàng, ô tiền rộng tối thiểu 11,5rem; cột tên bảng tối thiểu 13rem; tiêu đề cột được xuống dòng thay vì chồng lên nhau). Ba việc còn lại của A1 đã xong: dòng "hiện còn" ở bảng tham chiếu, "Sửa sau khi duyệt" trong ngăn xem, luồng Playwright 4 ở 390 cảm ứng. **Khác thiết kế**: (1) nút lưu có tên "Lưu rồi đi" trong câu hỏi rời trang, chưa có menu "Lưu và duyệt"; (2) chưa có sửa dòng sau duyệt vì `after-approval-fields.ts` không có trường dòng cho phiếu thanh toán; (3) `company` không phải cột (một công ty); (4) còn nợ hiện tại đọc một lần danh sách hoá đơn (tối đa 200) thay vì từng chứng từ; (5) hộp lấy chứng từ có bốn bộ lọc; (6) trường ngoại tệ và tỷ giá chỉ được giữ, không có ô. D chưa làm.

**Việc D đã build (2026-11-29).** Phiếu kế toán (form lập, sửa bản nháp, ngăn xem, hộp Nhập nhanh) chạy trên khung chung; nơi đặt từng trường (đủ bảng đếm 4.1 và 4.2, có test đếm so với `createJournalEntryType`) và cách dùng nằm ở `.agents/rules/accounting.md`, mục "Phiếu kế toán trên khung chung"; `DocBalance` ở `client/components/document-form/doc-balance.tsx` (components.md, luật 21). Bước 0 trước đó sửa bảy lỗi còn lại của hoá đơn (ô đơn vị bị cắt ở 390, tên mặt hàng cắt ở 1440, "Đã thanh toán" mang dấu trừ, đầu ngăn và thẻ tổng ở 1024, chuỗi thô "Cách tính thuế và phí", bảng thuế theo mặt hàng, vùng chạm hai link ở 390). **Khác thiết kế**: (1) `DocumentFrame` có thêm prop `totalsWide` và `DocTotals` là `@container/totals` (hai cột từ 36rem): hai thay đổi nhỏ trên khung chung, cần cho thẻ tổng ở 1024; `RecordPage` đổi cột tiêu đề thành `minmax(13rem,1fr)`; (2) `DocBalance` là thẻ cột phải từ 64rem và dải dưới bảng khi hẹp hơn, dùng lại `DocTotals`, không phải một dải duy nhất; (3) `partyType` của dòng (khách hay nhà cung cấp) do tài khoản quyết định và chỉ sửa được trong dải dưới dòng, không có cột riêng; (4) "Lưu và duyệt" có ở form lập, không có khi sửa bản nháp trong ngăn bản ghi (ở đó đã có nút "Xác nhận"); (5) chưa có sửa dòng sau duyệt vì `after-approval-fields.ts` chỉ có `title` và `payToRecdFrom` cho phiếu kế toán; (6) mười ba loại phiếu ít dùng nằm sau nút "Khác" của bộ chọn loại; (7) "Nhập nhanh" và hai nút lấy dòng là nút phụ ở đầu bảng dòng, menu ⋯ bỏ. Bám ERPNext: "Thêm dòng cân" đặt số lệch vào dòng cuối chưa có số tiền, chỉ thêm dòng khi không còn dòng trống (journal_entry.py `get_balance`); ô Đối tượng tự mở khi chọn tài khoản phải thu/phải trả là phần thêm của giao diện (ERPNext chỉ bắt buộc đối tượng khi lưu).

**Việc B đã build (2026-11-29).** Hoá đơn bán và hoá đơn mua (form lập, ngăn xem, hộp "Ghi nhận thanh toán") chạy trên khung chung; nơi đặt từng trường (đủ bảng đếm 1.1 đến 1.9, có test đếm so với bảng trường), luật ngăn xem và cách kiểm nằm ở `.agents/rules/accounting.md`, mục "Hoá đơn trên khung chung". Khác thiết kế: (1) cột bảng dòng đo theo cột trái chứ không theo cả ngăn (`useColumnWidth` trong `form.tsx`), vì cạnh cột tổng 20rem chỗ còn lại hẹp hơn ngăn; (2) nhóm "Điều khoản và tiền trả trước" đóng sẵn ở hoá đơn mới cho khỏi dài, mở sẵn khi đã có dòng trả trước hoặc mẫu điều khoản; (3) ngăn xem đã duyệt chỉ có một nhãn trạng thái (nhãn thanh toán), ẩn chuỗi bước (`RecordPage singleStatus`). Mang từ A1 và A2: sửa sau duyệt ở ngăn xem (đóng sẵn, có ô dòng hàng và dòng thuế qua `PATCH lines`), ô tài khoản chiết khấu, dải nhắc hạn quá điều khoản. Chưa kiểm trong trình duyệt: form Trả hàng và Điều chỉnh tăng, hoàn tiền của hoá đơn trả hàng, tên khách dài ở 390, số 15 chữ số. Chưa làm: nút "Lưu và duyệt" (chưa có trong khung).

**Chỗ chung bị đổi và ảnh hưởng**:

- `RecordPage` (`frame='document'` là tuỳ chọn mới): ảnh hưởng nhẹ mọi ngăn bản ghi (danh mục, người dùng, vai trò, đơn vị) nếu không truyền; chạy lại `tests/client/record-page*.test.tsx` và kiểm một ngăn danh mục (khách hàng) và ngăn Users ở 1440 và 390 để thấy không đổi.
- Locale chung: chỉ thêm khoá mới, không đổi khoá cũ; `client/locales/system/` không đụng.
- Nút: không đổi `button.tsx` hay `compact.css`; màn chứng từ dùng `secondary` và `ghost` có sẵn. Nếu chủ dự án đồng ý đổi quyết định "outline xanh", làm riêng một việc nhỏ sau D.
- `DatePicker` (nút khoá): thêm prop tuỳ chọn `lockable`; mặc định tắt, nên các ô ngày khác không đổi. Test `tests/client/date-picker*.test.tsx`.
- Phím tắt `N` ở danh sách (tạo mới): thuộc phiên danh sách R2; việc B chỉ thêm khi phiên đó đã đưa vào.

**Test**: mỗi việc có test trong `tests/` (không để cạnh mã): A: `DocLines` (Tab ở ô cuối thêm dòng; `Ctrl Enter` mở rộng; `Alt Delete` xoá; cột số không cắt; thẻ dưới 48rem), `DocTotals` (không có dòng Tổng; chiết khấu thêm), `DocBar` (có tổng khi chưa sửa; split menu), `LockedDate` (bấm khoá bật ô giờ), `Field` (dấu sao, không chữ "không bắt buộc"), dải lỗi (liên kết cuộn tới ô). B: ghi nhận thanh toán gửi đúng chứng từ, Hoàn tiền cho hoá đơn trả hàng, tổng cập nhật khi sửa dòng, mọi ô GĐ1 của hoá đơn có chỗ (đếm theo `kinds.ts` đối chiếu bảng đếm). C: Lấy chứng từ tự lọc, phân bổ tự chia, chênh lệch. D: lệch Nợ Có đổi dải, "Thêm dòng cân" điền đúng, đối tượng tự mở theo tài khoản phải thu.
`tests/client/page-permission-titles.test.ts` chạy lại nếu có route mới.

**Kiểm trình duyệt** (mọi việc có giao diện): đăng nhập tài khoản kiểm (`/root/.config/erp2-e2e.env`, không in ra); mở form và ngăn xem của từng loại ở 1440, 1024, 768 (cảm ứng), 390 (cảm ứng), mỗi bề rộng cả nền sáng và tối; so từng ảnh với ảnh mockup cùng màn và bề rộng
(`storage/ui-workflow/accounting-redo/mockup-docs/`). Trạng thái phải mở: form trống; đang sửa với một dòng mở rộng; lỗi khi lưu (dải, hàng đỏ); phiếu lệch Nợ Có; ngăn xem đã duyệt, đã huỷ; từng hộp (Ghi nhận thanh toán, Lấy chứng từ còn nợ, Nhập nhanh) ở 390 và 1440; hoá đơn có chiết khấu dòng;
tên khách dài ở 390; số 15 chữ số trong cột tiền; kiểm cỡ chạm ≥ 44px ở 390 (đo chiều cao nút và ô); đo cuộn ngang bằng `scrollWidth` của ngăn; dòng hàng đầu hiện trong màn đầu (844px) ở 390. Không lưu dữ liệu thật; nếu buộc lưu để kiểm thì dùng bản nháp rồi xoá nháp và ghi vào báo cáo.
Thứ tự luồng Playwright: các luồng 1 đến 8 của mục này, viết vào `tests/playwright/accounting-document-flows.test.ts` (1440 chuột và bàn phím, 390 chạm, sáng và tối), chạy trong `flock`.

## Làm lại 3 (2026-11-28): lọc, danh sách và báo cáo

Cùng lời chê của chủ dự án ở "Làm lại 2" ("khá nhiều ui/ux của kế toán tôi thấy chưa được lắm", "nhiều cái nhỏ nhỏ cũng khó chịu như nút
bấm, popup, rồi có khi bị trùng lặp thông tin, rồi cái lọc nó cứ kiểu gì ấy"). Phiên R2 làm phần **lọc, thanh công cụ, danh sách và
báo cáo**, theo đúng cách của hai lần trước: làm lại từ đầu, không chờ duyệt thiết kế, bố cục chọn theo mẫu đẹp nhất trong các tham
khảo đã mở, ERPNext chỉ là nguồn trường và luật nghiệp vụ.

Phạm vi: **mô hình lọc chung** (tìm, tab nhanh, công tắc, lọc thêm, lọc đang áp, lưu và chọn lại, về mặc định, lọc trên URL); **thanh công
cụ và thứ bậc nút** của danh sách và báo cáo; **danh sách chứng từ** (hoá đơn bán, hoá đơn mua, chứng từ thanh toán, phiếu kế
toán); **khung báo cáo** (Sổ cái chi tiết, Sổ chi tiết công nợ, Bảng cân đối số phát sinh, Tuổi nợ phải thu và phải trả, Bảng kê hoá đơn
theo thuế suất) kể cả **phân trang bằng số trang** cho báo cáo; **Đối trừ công nợ**; **Công nợ đầu kỳ**; popover và hộp của các màn ấy.
Ngoài phạm vi: màn chứng từ (R1, mục "Làm lại 2"), trang chủ phân hệ và thanh bên (R3 sau); chỗ thấy thì ghi ở "Ghi chú ngoài phạm vi".

**Thứ bậc nút khớp "Làm lại 2" (R1)**, không thêm tầng nào: chính (`default`, đúng một nút mỗi chỗ), phụ (`secondary`, không viền), nhẹ
(`ghost` và `link`), biểu tượng (`ghost` vuông, có `aria-label`); chip lọc và nhãn trạng thái **không phải nút**. Mục này chỉ thêm
hai thứ R1 chưa có: chip có hai loại (bật tắt và điều kiện) và **tab nhanh** (gạch chân), để chip lọc và nút thao tác nhìn khác nhau rõ.

Mockup: [lists-reports.html](mockups/accounting-redo/lists-reports.html), một tệp tự đủ, token chép từ `compact.css`, nút **Sáng, tối**
ở góc trái dưới. Tham số chọn màn `?screen=invoices|ledger|aging|recon|opening`; tham số trạng thái `&state=` (ghép được bằng dấu phẩy):
`applied` (có lọc đang áp), `add` (bấm "Lọc": thêm điều kiện), `edit` (sửa điều kiện: chọn khách), `saved` (menu bộ lọc đã lưu), `save` (hộp lưu bộ
lọc), `cancelled` (chip Đã huỷ bật), `empty` (lọc không ra gì), `loading` (đang tải), `info` (hộp "Cách đọc báo cáo này"), `grouped` (Sổ cái gộp theo tài
khoản), `paired` (đối trừ đã ghép), `error` (công nợ đầu kỳ thiếu dữ liệu), `sheet-add` và `sheet-edit` (ngăn dưới ở 390); `&tab=` (tab nhanh của danh
sách, hoặc khoảng tuổi nợ 0 đến 5), `&rtab=inv|pay|pair` (ba tab của đối trừ ở 390); `&theme=dark`. Ảnh chụp mockup ở
`storage/ui-workflow/accounting-redo/mockup-r2/`, ảnh app thật ở `storage/ui-workflow/accounting-redo/live-r2/` và `/tmp/erp2-h2/shots/`, ảnh tham khảo ở
`storage/ui-workflow/accounting-redo/refs/` tiền tố `r2-` (thư mục `storage/` bị ignore, không vào commit).

### Hiện trạng đã chụp và thao tác thật

Điều phối đã chụp `02-hoa-don-ban-*`, `05-doi-tru-*`, `06-cong-no-dau-ky-*`, `07a` đến `07f` (báo cáo), mỗi ảnh 1440, 1024, 768, 390, sáng và tối
(`/tmp/erp2-h2/shots/`). Phiên này xem lại ảnh, đọc mã, rồi thao tác thật trên app dev (`http://127.0.0.1:13100/main`, chỉ xem: không lưu gì, không đổi quyền,
bộ lọc chỉ ở URL) ở 1440, 768 và 390: mở "Lọc", bấm chip Chưa trả, bỏ lọc, mở Sổ cái và đo đầu trang cùng chiều cao dòng. Số đo ở bảng "Số đo hiện trạng" dưới đây.

Số liệu dev để thấy vì sao chip "Đã huỷ" cần có: qua API danh sách, hoá đơn bán có **185 chứng từ đã huỷ trên 12 chứng từ còn sống**, hoá đơn mua 94 trên
5, chứng từ thanh toán 195 trên 3, phiếu kế toán 7 trên 6. Danh sách hiện không ẩn chứng từ đã huỷ.

**Các chỗ trùng thông tin trong phạm vi** (mỗi dòng là một thông tin hiện từ hai lần trở lên trên cùng màn; **12 chỗ**):

1. Tên trang ba lần ở mọi danh sách và báo cáo: mục menu đang sáng, breadcrumb "Hoá đơn bán" ở thanh trên, và tiêu đề lớn "Hoá đơn bán".
2. Lọc nhanh và lọc đang áp cùng nói một điều: chip "Chưa trả" (nút viền xanh) và, ngay sau khi bấm, chip "Tình trạng thanh toán Chưa trả, Trả một phần +1"
   ở cuối hàng (cùng điều kiện, hai chỗ, hai cách gọi tên).
3. Câu mô tả dưới tiêu đề ("Lập, duyệt (ghi sổ) và theo dõi tiền khách còn nợ") nói lại điều tên trang và nút chính "Lập hoá đơn bán" đã nói; ở báo cáo mô tả
   hai dòng cộng "Cách đọc báo cáo này" chiếm khoảng **190px** trước khi tới ô lọc đầu tiên.
4. Sổ cái: hai ô to "Phát sinh Nợ, Phát sinh Có" ở đầu và dòng "Cộng phát sinh" của chính bảng (hai chỗ cho cùng hai số, hai ô chiếm khoảng 66px chỉ để ghi hai số).
5. Sổ cái: cột Chứng từ ghi số rồi dòng thứ hai "Hoá đơn bán", trong khi tiền tố `HDB-` của số đã nói loại chứng từ.
6. Công tắc ở bảng lọc báo cáo: nhãn "Chứng từ đã huỷ" rồi câu "Hiện cả chứng từ đã huỷ"; "Bút toán đầu kỳ" rồi "Hiện cả bút toán số dư đầu kỳ" (hai lần, mỗi công tắc).
7. Tuổi nợ: bảy khoảng tuổi nói ba lần: thanh nhiều màu, sáu ô có số tiền, rồi sáu cột của bảng; cộng thêm "Tổng còn nợ" ở thẻ và dòng tổng ở bảng; cộng thêm câu
   chú "Bấm một khoảng tuổi để chỉ xem…" (khối ấy cao khoảng 175px ở 1440).
8. Đối trừ: câu mô tả trang rồi câu mô tả "Sửa số ghép nếu cần…" rồi dải "Đã chọn: hoá đơn …, thanh toán …, chênh lệch …" rồi khối "Dòng ghép" lại ghi hai số
   ấy trên từng cặp (số đã chọn hiện ở hai chỗ).
9. Đối trừ: tên đối tượng ở ô chọn xuống ba dòng, và "Loại đối tượng" rồi "Đối tượng" là hai ô cho một lựa chọn.
10. Công nợ đầu kỳ: câu mô tả trang rồi ba đoạn chú giải nhỏ dưới ba ô cấu hình (mỗi ô một câu lặp nhãn), nhãn "không bắt buộc" ở một ô, rồi dòng thông tin
    "Đã có 1 hoá đơn bán đầu kỳ…" ở trên, tiêu đề phần "Các khoản công nợ 1".
11. Công nợ đầu kỳ: thanh dưới ghi "Chưa có dòng nào để tạo" (nói điều không có) và nút "Tạo hoá đơn" xám đi; mỗi dòng có ba biểu tượng (×, ⌄, ⋮) không biết cái nào là xoá.
12. Danh sách: tên khách xuống ba dòng trong cột (ảnh `02-hoa-don-ban-loc-panel`: "Công ty TNHH Một thành viên Phân phối Điện máy Sao Mai"), làm dòng cao 60px, trong khi
    ô Khách hàng của ngăn xem đã cho đủ tên.

**Bảng số đo** (thao tác thật bằng `live-r2.mjs`, chỉ xem, không lưu gì; px là điểm ảnh CSS):

| Số đo | 1440 | 768 | 390 |
| --- | --- | --- | --- |
| Hoá đơn bán: đầu bảng cách mép trên trang | 216 | 292 | không đo được (bảng là thẻ) |
| Hoá đơn bán: số dòng trên một trang | 20 | 20 | không đo được |
| Hoá đơn bán: dòng mang nhãn Đã huỷ trong 20 dòng | 19 | 19 | 19 |
| Sổ cái: đầu bảng cách mép trên trang | 423 | 509 | không đo được |
| Sổ cái: chiều cao 12 dòng đầu | 49 đến 87 | 45 đến 89 | không đo được |
| Sổ cái: bảng cuộn ngang | không | **có** (rộng 758 trong khung 746) | không |
| Tuổi nợ phải thu: đầu bảng cách mép trên trang | 530 | 676 | không đo được |

Ba điều rút ra. Một: ở tuổi nợ, người dùng phải đi qua 530px (1440) hay 676px (768) mới tới dòng dữ liệu đầu tiên, tức hơn một nửa màn hình
chỉ là tiêu đề, mô tả, bộ lọc và thẻ tổng. Hai: dòng Sổ cái cao 49 đến 89px vì tên tài khoản và đối tượng xuống hàng, nên một màn 1440 chỉ thấy khoảng 8 dòng.
Ba: 19 trong 20 dòng đầu của danh sách hoá đơn bán là chứng từ đã huỷ, tức danh sách mặc định gần như toàn dữ liệu rác. Cột "390" của
những dòng "không đo được" là giới hạn của số đo (script tìm thẻ `table` mà ở 390 danh sách là thẻ), không phải số 0.


### Nguyên nhân gốc

Gom theo nguyên nhân, mỗi nguyên nhân ghi nó nằm ở component nào và vì sao.

1. **Hai mô hình lọc cạnh nhau, không cái nào là "mô hình".** Danh sách chứng từ dùng `DataTable` với `conditions` (nút "Lọc" của
   `data-table/filter-popover.tsx`, chip điều kiện của `condition-summary.ts`) cộng một hàng chip nhanh do **từng trang tự vẽ**
   (`invoices/list-page.tsx`, hàm `Chips`, ghi thẳng một điều kiện `in` lên đúng trường `paymentStatus`). Chip nhanh và chip điều kiện
   là hai thứ cùng viết lên một danh sách điều kiện nhưng vẽ riêng, nên điều kiện do chip nhanh đặt hiện lại thành chip điều kiện (trùng 2) và
   hai chip nói một điều bằng hai cách. Báo cáo dùng một khung thứ ba, `ReportFilterBar` (`accounting-report/filter-bar.tsx`): vài ô trên hàng,
   phần còn lại trong popover có nút "Xong", và `FoldingFilterBar` của các tab Nhật ký (`list-detail/filter-bar.tsx`) là khung thứ tư. Bốn nơi, bốn
   bố cục, bốn cách đọc "đang lọc gì".
2. **Nút "Lọc" liệt kê trường theo khai báo của bảng dữ liệu, không theo việc người ta làm.** Danh sách trường trong `filter-popover.tsx` là
   thứ tự khai báo: "Số", "Đơn vị", "Người phụ trách", "Trạng thái", "Ngày tạo"…, không có "hay dùng" hay gợi ý; "Khách hàng", điều kiện hay dùng nhất của hoá
   đơn bán, nằm thứ sáu. Chữ "Lọc" nói về cơ chế, người dùng muốn nói "của khách nào, quá hạn bao lâu, trên bao nhiêu tiền".
3. **Ở `compact.css` mọi `Button variant='outline'` có nhãn là "ghost xanh"** (quyết định 2026-11-21, nguyên nhân 5 của "Làm lại 2"). Nút "Lọc",
   "Xuất Excel", "Dán từ Excel", "Lấy chứng từ", "Ghép", "Đối trừ", và các chip nhanh (cũng `outline`, chỉ khác khi bật là `secondary`) cùng một dáng chữ xanh viền xanh, nên chip
   lọc và nút thao tác không phân biệt được (đúng lời chê). Mã `Chips` ở `invoices/list-page.tsx` chọn `outline` khi tắt và `secondary` khi bật, tức là chọn chip
   bằng cách đổi kiểu nút.
4. **`ReportPage` dựng đầu trang bằng `PageHeader` có biểu tượng, tiêu đề, mô tả hai dòng, một `details` "Cách đọc báo cáo này", rồi mới tới bộ lọc**
   (`accounting-report/report-frame.tsx`), và thân báo cáo mở bằng một thẻ tổng riêng của từng màn (`age-bar.tsx`, thẻ "Phát sinh" của Sổ cái). Không có
   chỗ nào bảo "một trang chỉ có một tên và một nút", nên cái nào cũng thêm một khối. Tên trang còn nằm ở breadcrumb của vỏ (`layouts/app-layout.tsx`, `Breadcrumbs`) vì vỏ
   không biết trang sẽ tự vẽ tiêu đề cùng chữ (trùng 1).
5. **Bảng báo cáo cho cột chữ dài `wrap: true` (`line-clamp-2`) và cho dòng chứng từ hai dòng chữ** (`ledger-view.tsx`: `remarks`, `account`, `party`
   đều `wrap`, mỗi ô có thể hai dòng, ô chứng từ lại có dòng loại chứng từ), nên dòng Sổ cái cao 60 đến 90px khi tên tài khoản và tên đối tượng xuống hàng cùng lúc;
   ở 768 các cột `fitWidth` (ngày 104, chứng từ 150, diễn giải 220, tài khoản 200, đối tượng 180, Nợ và Có 120, Số dư 150) cộng lại vượt chỗ, `DataTable` ẩn theo `autoHide` nhưng cột Số dư (không `autoHide`) vẫn nằm
   ngoài mép và bảng thành cuộn ngang (ảnh `07a-so-cai-mac-dinh-768-light`: thấy "3" của Số dư bị cắt ở mép phải).
6. **Phân trang báo cáo là "Tải thêm" nên không có số trang.** `useKeysetReport` (`reports/use-report.ts`) giữ `pages[]` nối nhau và `loadMore`; hai sổ cái trả
   `nextCursor`, tuổi nợ và bảng kê thuế trả `offset` (server dựng đủ kết quả rồi `slice`), nên chỗ nào cũng "thêm", không đi tới trang N được và không ghi được trang lên URL.
   Lọc khoảng tuổi nợ (`slice`) cắt ở máy khách trên những trang đã tải (`use-aging-screen.ts`, `inSlice`), do đó nếu chuyển sang phân trang ở server mà
   không đổi thì phép lọc chỉ thấy trang hiện có (nhận xét của phiên H2).
7. **Đối trừ là bốn giai đoạn xếp chồng (bộ lọc, hai bảng, dải đã chọn, dòng ghép) và mỗi giai đoạn một thẻ riêng** (`reconciliation/page.tsx`, nguyên tắc U7 "bốn giai
   đoạn trên một trang, không phải trình hướng dẫn"). Giữ "một trang" đúng nhưng chồng dọc nên "Ghép" nằm giữa trang và "Đối trừ" nằm cuối trang, cách nhau hai thẻ; "Lấy chứng từ" là một nút
   mà lẽ ra là hệ quả của việc chọn đối tượng. Ô chọn đối tượng cho tên xuống dòng nên ô tăng chiều cao (ba dòng ở ảnh `05-doi-tru-bang-ghep`). Ô "Số
   tiền từ, đến" là `Input` số trần, không đơn vị.
8. **Công nợ đầu kỳ dùng bảng sửa của `LinesEditor` bọc ngoài bằng ba ô cấu hình có chú giải dài** (`opening/page.tsx`): ba chú giải nhỏ dưới ba ô là cách giải nghĩa duy nhất vì chưa có luật "giải nghĩa
   vào dấu `i`", nút phụ và nút cuối trang cùng viền xanh, thanh dưới cố định chứa câu "Chưa có dòng nào để tạo".
9. **Không có khái niệm "bộ lọc mặc định có điều kiện ẩn".** Chứng từ đã huỷ là một giá trị bình thường của `status`, nên danh sách chứa chúng
   như mọi giá trị khác; báo cáo thì có công tắc "Chứng từ đã huỷ" mặc định tắt (đúng) nhưng nằm trong popover. Thiếu một chỗ chung "ẩn mặc định, bật bằng một chip".


### Tham khảo đã mở

Mở bằng trình duyệt không giao diện (Playwright, `refs.mjs`), chụp vào `storage/ui-workflow/accounting-redo/refs/` tiền tố `r2-` (và hai ảnh của R1 tiền tố `doc-` được xem lại vì đúng chủ đề). Chỉ ghi trang đã thực sự mở và nói rõ trang cho được gì: ở phần lớn trang tài liệu sản phẩm, ảnh giao diện chỉ là hình minh hoạ nhỏ.

- **Linear Docs, Filters** (`r2-linear-filters`): trang tài liệu có ảnh sản phẩm thật. Bộ lọc là một dãy **chip "Tên trường, phép so sánh, giá trị" có × ở cuối** (`Assignee is any of …`, `Labels include …`), mở bằng menu lọc hoặc phím **`F`**; có "Quick search filters" (gõ tên trường để chọn nhanh); **bộ lọc đang áp ghi trên URL của trình duyệt**, mở link thì áp đúng như vậy, còn tuỳ chọn hiển thị và lọc nhanh thì không vào URL. Có "Advanced filters" (nhóm AND/OR). **Lấy**: chip có đủ ba phần và ×, phím `F`, tìm điều kiện bằng cách gõ, URL mang bộ lọc. **Không lấy**: nhóm AND/OR lồng nhau (đã ngoài phạm vi ở `table.md`), nền tối tím của ảnh.
- **Notion Help, Views, filters, sorts & groups** (`r2-notion-filters`): ảnh giao diện thật của cơ sở dữ liệu. **Hàng tab chế độ xem** ngay dưới tên ("All Tasks, By Status, Assigned to Me, 3 more…") là các bộ lọc đã lưu đặt tên; biểu tượng lọc, sắp, tìm nằm gọn bên phải; bảng cài đặt chế độ xem có công tắc **"Show vertical lines"** (đường kẻ cột, đúng luật chủ dự án) và "Wrap all columns"; mỗi nhóm có "Remove grouping". Giải thích rằng thay đổi bộ lọc của một chế độ xem chỉ ảnh hưởng chế độ ấy. **Lấy**: bộ lọc đã lưu là **có tên và chọn lại bằng một bấm**, tuỳ chọn trình bày (Gộp, bọc chữ) tách khỏi điều kiện lọc, đường kẻ cột là một công tắc. **Không lấy**: tab chế độ xem làm hàng chính (vì với kế toán, hàng tab đã dành cho tab nhanh theo tình trạng; bộ lọc đã lưu vào menu), nhiều kiểu xem (Kanban, Lịch…, ngoài phạm vi).
- **Airtable Support, Filtering records using conditions** (`r2-airtable-filter`): chỉ có chữ (mục lục: conditions, conjunctions, rearranging, removing, condition groups, relative date filters, "filtering by a number of days"); hộp cookie che dưới màn. **Lấy** một ý: ngày tương đối ("N ngày qua") là một kiểu điều kiện riêng, khớp với khoảng ngày có tên đã có của app. **Không lấy** gì về hình.
- **Attio Help, Filter and sort views** (`r2-attio-filters`): chỉ có chữ. Nói rõ **lưu cài đặt lọc áp dụng cho mọi thành viên có quyền xem danh sách đó**, nghĩa là bộ lọc đã lưu của Attio là chung. **Lấy**: có "lọc nhóm" (Create filter groups) để nhắc rằng cần ranh giới giữa bộ lọc cá nhân và chung. **Không lấy**: lưu chung; ở app này bộ lọc đã lưu là **của riêng người dùng** (không ai khác bị đổi danh sách của mình), chia sẻ để sau.
- **Stripe Docs, Use the Dashboard** (`r2-stripe-docs-filter`, và ảnh Dashboard thật của R1 `doc-stripe-docs-dashboard-img1`): danh sách hoá đơn Stripe có **đúng một nút tô đậm "Create invoice" với phím tắt `N` trong nút**, hai nút **Filter và Export** viền trung tính, **tab gạch chân All invoices, Draft, Outstanding, Past due, Paid** (không số đếm, đúng luật "không ghi N mục" của app), cột tiền và số hoá đơn một dòng chữ, bánh răng cạnh tiêu đề cột **Customer**, menu "…" của dòng chia nhóm ACTIONS và CONNECTIONS. Trang tài liệu có video không phát được. **Lấy**: **tab gạch chân thay cho chip nhanh**, thứ bậc nút (một chính, Lọc và Xuất là nút phụ cùng hàng), `N` trong nút chính, bánh răng cột ở tiêu đề (nên giữ chỗ cũ), nhãn trạng thái chữ nhỏ có nền màu. **Không lấy**: chữ in hoa ở tiêu đề cột.
- **GitHub Docs, Filtering and searching issues and pull requests** (`r2-github-filter`): ảnh danh sách Issues thật (nhỏ): hàng trên có ô tìm có sẵn chuỗi lọc ("is:issue is:open"), nút "Filters", các nút thả "Labels, Milestones, New issue"; **"17 Open, 18 Closed" là hai lựa chọn trạng thái, mặc định chỉ hiện Open**, tức là **ẩn mặc định thứ đã đóng và có một chỗ bật để xem**, giống ca chứng từ đã huỷ; hàng tiêu đề có các nút thả Author, Label, Projects, Assignee, Sort. **Lấy**: ẩn mặc định thứ đã đóng, bật bằng một điều khiển nằm cùng hàng với tab; **ô tìm nhận được cả điều kiện** (không làm; ngoài phạm vi). **Không lấy**: số đếm 17 và 18 (app không ghi số mục), chuỗi lọc gõ tay.
- **Linear Docs, Display options** (ảnh R1 `doc-linear-docs-views`, xem lại): lựa chọn bật tắt là ô chữ nền nhạt, khác hẳn nút có viền. **Lấy**: chip bật tắt là ngôn ngữ riêng, không là nút (luật 4 của R1).

**Không mở được hoặc không dùng được** (ghi để không ai mở lại): Xero (trang báo cáo trả 404), Zoho Books (404, như lần trước), Pennylane (trang trả 404 "Hey Jude le compte n'y est pas"), QuickBooks (quá 30 giây không tải xong, thêm lần nữa), Mobbin (cần đăng nhập, đã ghi ở lần trước). Vì vậy bộ tham khảo có **sáu mẫu mở được** (Linear, Notion, Airtable, Attio, Stripe, GitHub) cộng một ảnh xem lại của R1, trong đó **chỉ ba mẫu có ảnh giao diện thật** (Linear, Notion, Stripe); **không mẫu báo cáo tài chính nào mở được** (Xero, Zoho, QuickBooks, Pennylane đều hỏng), nên phần khung báo cáo và phân trang theo nhóm dựa trên **mẫu bộ lọc, tab và danh sách ở trên, ảnh hiện trạng của chính app và luật kế toán** (dòng cộng của nhóm chỉ đúng khi đủ nhóm), không dựa trên ảnh một báo cáo kế toán đã mở. Ghi rõ như vậy; việc cắt trang theo nhóm chưa có mẫu nào xác nhận bằng ảnh.


### Thiết kế

#### Luật chung: mỗi thông tin chỉ hiện một lần trên một màn

Mười hai chỗ trùng ở "Hiện trạng" gỡ như sau, và thành luật cho mọi danh sách, báo cáo và công cụ:

1. **Tên trang một lần.** Tên trang chỉ nằm ở tiêu đề của trang (hàng đầu trang gọn 40px: ô biểu tượng 36px, tên 20px, nút ở bên phải). Mục menu đang sáng là chỉ dẫn
   của menu nên được giữ. **Breadcrumb ở thanh trên của vỏ bỏ mục cuối khi mục ấy cùng chữ với tiêu đề** (chỉ còn "Kế toán", "Bán hàng"); trang dùng `PageHeader` báo cho
   vỏ qua `PageBreadcrumbProvider` (đã có) rằng trang tự vẽ tên. Chỗ này là vỏ (R3), nên ghi cả ở "Ghi chú ngoài phạm vi"; việc build chỉ thêm tuỳ chọn, không đổi trang nào ngoài danh sách và báo cáo.
2. **Không câu mô tả dưới tiêu đề.** Danh sách không có mô tả (tên và nút chính đủ nói); báo cáo và công cụ có một nút `?` ngay sau tên, bấm mở một
   **hộp nhỏ giải nghĩa thuật ngữ** (thay cho khối "Cách đọc báo cáo này" chiếm 200px); câu "Ghép các khoản trả trước… " của đối trừ nằm trong chính hộp ấy. Đầu trang
   chỉ còn 40px, bớt khoảng 150px mỗi báo cáo.
3. **Một điều kiện chỉ hiện ở một chỗ: chỗ của điều khiển đang giữ nó.** Điều kiện do tab nhanh giữ chỉ sáng ở tab; điều kiện do chip Đã huỷ giữ chỉ sáng ở chip ấy; **hàng
   "đang áp" chỉ liệt kê điều kiện mà không điều khiển nào đang hiện giữ** (chip điều kiện). Nút "Lọc" không có số đếm vì chính hàng chip đã nói số ấy.
4. **Số liệu kỳ chỉ một chỗ.** Báo cáo có đúng một dải số một hàng (bốn số) ngay dưới thanh lọc; bảng không lặp "Cộng phát sinh" và "Số dư cuối kỳ" (chỉ còn dòng "Số dư đầu kỳ" ở đầu
   trang một, vì nó là điểm bắt đầu của cột Số dư). Dải tuổi nợ là tab, bảng chỉ còn cột của khoảng đang chọn khi chọn.
5. **Loại chứng từ ở tiền tố của số** (`HDB-`, `PTT-`, `PKT-`), không thêm dòng chữ; tên loại đầy đủ ở `title` của số và ở ngăn xem.
6. **Công tắc có một nhãn.** Công tắc dạng chip chỉ có nhãn ngắn ("Đã huỷ", "Đầu kỳ", "Số ròng") và biểu tượng mắt; giải nghĩa ở `title` và ở hộp `?`. Không có dòng chú thích lặp nhãn.
7. **Ô cấu hình không chú giải dưới.** Giải nghĩa nằm vào chữ phụ của lựa chọn khi nó quyết định ("Bán: Khách còn nợ mình, ghi Phải thu 131") hoặc vào hộp `?`. Ô tuỳ chọn không ghi
   "không bắt buộc" (luật của R1: chỉ ô bắt buộc có dấu sao).
8. **Trạng thái "không có gì" không có chữ.** Hết "Chưa có dòng nào để tạo": thanh dưới ghi số dòng và tổng khi có dòng; khi chưa có dòng, nó ghi việc kế tiếp bằng nút ("Thêm dòng") và không có nút xám.
9. **Một nhãn trạng thái mỗi dòng** (luật 4 của R1), "Quá hạn" là nhãn thứ hai khi quá hạn. Cột Hạn không lặp chữ "Quá hạn".
10. **Số đã chọn một chỗ.** Đối trừ ghi "Hoá đơn đã chọn, Thanh toán đã chọn, Sẽ đối trừ" ở một dải (khối dưới), không lặp ở tiêu đề hai bảng và ở dải giữa trang.

#### Mô hình lọc chung

Một thành phần, `ListToolbar` (thay cho `FoldingFilterBar`, `ReportFilterBar` và khối chip tự vẽ của từng trang), nói cùng một ngôn ngữ ở danh sách và báo cáo. Bốn lớp, mỗi lớp một dáng:

| Lớp | Việc | Dáng | Nằm ở đâu |
| --- | --- | --- | --- |
| **Tab nhanh** | chọn **một** giá trị của **một** trường người ta đọc theo (Tình trạng thanh toán; loại chứng từ thanh toán; khoảng tuổi nợ) | chữ, gạch chân 2px ở tab đang chọn (kiểu Stripe), không viền, không nền; ở tuổi nợ mỗi tab có thêm số tiền và thanh tỷ lệ 3px | hàng đầu, ngay dưới đầu trang |
| **Chip bật tắt** | một giá trị đúng-sai mặc định tắt (hoặc bật) thu hẹp hoặc nới lọc: "Đã huỷ", "Đầu kỳ", "Số ròng" | ô chữ nền `--muted`, không viền, có biểu tượng mắt (mắt gạch khi tắt); bật: nền `--accent`, chữ `--accent-foreground`, mắt mở | cuối hàng tab (danh sách) hoặc đầu nhóm bên phải của thanh công cụ (báo cáo) |
| **Chip điều kiện** | một điều kiện thêm: "Khách hàng Công ty …", "Hạn thanh toán trước 31/12/2026" | nền `--accent`, tên trường chữ nhạt rồi giá trị đậm, **có × ở cuối**, bo `--radius-control`; không bao giờ là nút | hàng "đang áp" dưới thanh công cụ, chỉ hiện khi có điều kiện |
| **Nút** | "Lọc", "Bộ lọc đã lưu", "Về mặc định", "Lưu bộ lọc", "Xuất Excel", bánh răng | theo bảng bốn tầng của R1 | thanh công cụ |

Ba dáng đầu cố ý khác nhau để không nhầm nhau và không nhầm với nút: **tab là chữ, chip là ô nhạt, nút là ô đặc hoặc ô `secondary` có chữ động từ**. Ở nút "Lọc" chữ là động từ ("Lọc") còn chip là danh từ đã có giá trị. Chip bật tắt và chip điều kiện cùng nền `--accent` khi sáng
nhưng chip điều kiện luôn có chữ tên trường và × còn chip bật tắt luôn có biểu tượng mắt và không ×; chip dài không bao giờ co hẹp hơn chữ (luật cũ) và cắt chữ bằng `…`, đủ chữ ở `title`.

**Thanh công cụ (một hàng, hai bên).** Trái: ô tìm (240px, `/` để tới, gợi ý ở chữ nền "Số hoá đơn, khách hàng"), nút phụ **Lọc** (biểu tượng phễu, `secondary`), nút nhẹ
**Bộ lọc đã lưu** (biểu tượng dấu trang, `ghost`; từ dưới 1024px chỉ còn biểu tượng). Phải: **Xuất Excel** (`secondary`; từ dưới 1024px chỉ còn biểu tượng). Báo cáo thêm ở bên trái ô ngày
và ở bên phải các tuỳ chọn (xem "Khung báo cáo"). Nút chính của trang không nằm ở đây mà ở đầu trang. Cao 32px (44px khi chạm). Thanh công cụ dính khi cuộn theo luật hiện có ("A long list keeps its toolbar and column
heads in view"), nay gồm cả hàng tab nếu có (tối đa 128px).

**Bấm "Lọc".** Mở popover rộng 20rem dưới nút (ngăn dưới 85% màn hình ở dưới 768px; không bao giờ "Xong" vì mỗi thay đổi áp ngay):

- ô tìm điều kiện ("Tìm điều kiện", gõ không dấu vẫn khớp), con trỏ nằm sẵn;
- **Gợi ý** (0 đến 3 câu theo từng danh sách, một bấm thêm cả điều kiện): hoá đơn bán "Quá hạn trên 30 ngày", "Còn nợ từ 10.000.000 ₫", "Lập trong tháng này"; Sổ cái "Chỉ tài khoản phải thu"; không có thì không hiện cả nhóm;
- **Hay dùng**: những trường mà khai báo danh sách đánh dấu `common` theo **thứ tự đọc nghiệp vụ** (hoá đơn bán: Khách hàng, Ngày hạch toán, Hạn thanh toán, Tổng thanh toán, Còn nợ, Người lập), mỗi dòng có biểu tượng kiểu dữ liệu (người, lịch, số, chọn) và ở bên phải một chữ nhỏ nói cách nhập ("khoảng ngày", "chọn", "số");
- **Thêm N trường**: gập, mở ra các trường còn lại theo tên (hết "Số, Đơn vị, Ngày tạo" ở đầu danh sách).

Chọn một trường: popover đổi sang **phần sửa điều kiện** ngay trong chỗ ấy (không mở popover thứ hai), chip điều kiện hiện ở hàng "đang áp" và có vòng `--ring` khi đang sửa. Phần sửa: đầu là tên trường và ô phép so sánh bằng chữ thường dùng ("là", "không là", "chứa", "trong khoảng": ô này chỉ hiện khi trường có hơn một phép), thân là giá trị theo kiểu trường (danh sách tick có ô tìm cho khách, lịch cho ngày, hai ô Từ và Đến **có đơn vị ₫ ở cuối ô** cho tiền), chân là "Bỏ điều kiện" (nút nhẹ, chữ `--destructive`) và "Xong" (nút chính). Mỗi thay đổi áp ngay; `Esc` giữ điều kiện và đóng; bấm ra ngoài giữ điều kiện; điều kiện chưa có giá trị thì mất khi đóng (luật cũ của `table.md`).

**Chip điều kiện.** Bấm chữ: mở phần sửa. Bấm ×: bỏ riêng điều kiện ấy, danh sách đọc lại, con trỏ sang chip kế (hết thì về "Lọc"). Nhiều giá trị của một trường là **một chip** ("Tài khoản 131, 511, 33311"; "Khách hàng A và 2 khác"), không một chip cho mỗi giá trị.
Tên khách dài cắt bằng `…` ở 280px (ở 390: tối đa bề rộng hàng). Cuối hàng, khi có ít nhất một điều kiện hoặc công tắc khác mặc định: **"Về mặc định"** (nút nhẹ) đưa tab, chip bật tắt và điều kiện về lúc mở trang (không đụng ô tìm, sắp xếp, cột); và khi
điều kiện chưa trùng bộ nào đã lưu: **"Lưu bộ lọc"** (nút nhẹ, dấu trang).

**Lưu và chọn lại.** "Lưu bộ lọc" mở hộp nhỏ 300px ngay dưới nút (một ô Tên, `Enter` lưu, `Esc` huỷ; "chỉ mình bạn thấy"). Bộ lọc là của người dùng, mỗi danh sách tối đa 20, lưu cùng chỗ cấu hình cột theo người của bảng (`tableId`), gồm tab, công tắc và điều kiện, **không** gồm ô tìm hay sắp xếp. "Bộ lọc đã lưu" mở menu: dòng đầu "Mặc định, không lọc", rồi các bộ đã lưu (dấu tích ở bộ đang trùng với URL), mỗi bộ có "⋯" (Đổi tên, Xoá); chân menu "Lưu bộ lọc hiện tại…". Vì URL là nguồn sự thật, **bộ lọc đã lưu chỉ là tên cho một chuỗi URL**: bộ nào trùng với điều kiện hiện tại thì được đánh dấu, sửa một điều kiện là hết trùng, không có trạng thái "đang sửa bộ X" ẩn.

**Lọc ghi trên URL.** `?tab=unpaid&huy=1&f=<điều kiện>&q=<tìm>&sort=<…>&page=2`. Tab, công tắc và điều kiện đều ở URL; mở lại link hay Back thấy đúng như cũ; khoảng ngày có sẵn lưu bằng tên ("last30days"), luật cũ. Đổi tab, công tắc, điều kiện, ô tìm, sắp xếp hay cỡ trang thì bỏ `page` (về trang 1).

**Trạng thái của danh sách.** Đang tải: thanh công cụ và tab hiện ngay, thân là khung xám (skeleton) cùng chiều cao với dòng thật. Trống vì lọc: một câu **nêu tên điều kiện** ("Không có hoá đơn chưa trả nào của Công ty … có hạn thanh toán trước 31/12/2026") kèm nút phụ "Bỏ điều kiện Hạn thanh toán" (điều kiện gần nhất) và nút nhẹ "Về mặc định". Trống vì tìm: câu nêu chữ đã tìm; nếu chỉ còn chứng từ đã huỷ khớp: nút "Hiện chứng từ đã huỷ" (không ghi số lượng, luật "không ghi N mục" của `table.md` được giữ).

**Chứng từ đã huỷ.** Ẩn mặc định ở danh sách và ở các báo cáo có chứng từ (Sổ cái, Sổ chi tiết công nợ, Bảng kê thuế). Chip **Đã huỷ** (mắt gạch) ở cuối hàng tab, bật thì dòng đã huỷ hiện lẫn trong danh sách với chữ `--muted-foreground`, số tiền gạch ngang và nhãn Đã huỷ (đỏ). Bật chip cùng với điều kiện "Trạng thái là Đã huỷ" cho ra riêng chúng. Không ghi số lượng đã huỷ trên chip. Cách làm ở server: `includeCancelled` (mặc định không); ở máy khách là **cấu hình `hideByDefault` của danh sách**, không phải một điều kiện nên không hiện thành chip điều kiện (tránh trùng 2).

#### Thanh công cụ và thứ bậc nút của danh sách và báo cáo

Dùng đúng bảng bốn tầng của R1 ("Làm lại 2", mục Nút), thêm bảng việc cụ thể cho các màn của mục này:

| Tầng | Nút ở các màn này |
| --- | --- |
| Chính (đúng một) | danh sách: "Lập hoá đơn bán", "Lập chứng từ thanh toán", "Lập phiếu kế toán" ở đầu trang (biểu tượng +, phím tắt `N` ghi trong nút, ẩn khi chạm); đối trừ: "Đối trừ 13.739.000" ở khối dưới; công nợ đầu kỳ: "Tạo 2 hoá đơn" ở thanh dưới. **Báo cáo không có nút chính** |
| Phụ (`secondary`) | "Lọc", "Xuất Excel", "Dán từ Excel", "Ghép lại" của đối trừ, "Bỏ điều kiện …" trong trang trống |
| Nhẹ (`ghost`, `link`) | "Bộ lọc đã lưu", "Về mặc định", "Lưu bộ lọc", "Gộp theo …" (tuỳ chọn có giá trị hiện kèm), "Bỏ điều kiện" trong phần sửa, "Huỷ" ở chân hộp, "Thêm dòng" (liên kết xanh) |
| Biểu tượng | bánh răng cột (ở hàng tiêu đề), `?`, xoá dòng, chuyển trang, đóng |
| Không phải nút | tab nhanh, chip bật tắt, chip điều kiện, nhãn trạng thái, nhãn "Quá hạn" |

- **Xuất Excel** là nút phụ mọi nơi: danh sách ở thanh công cụ (bên phải), báo cáo ở đầu trang (bên phải, cạnh `?`). Xuất đúng bộ lọc đang xem, kể cả công tắc; `title` nói vậy.
- **Bánh răng "Cấu hình cột" giữ ở hàng tiêu đề bảng** (quyết định đã chốt của `table.md`; Stripe cũng đặt nó cạnh tiêu đề cột) nhưng **không còn cột riêng 36px**: nó nằm đè lên ô cuối của hàng tiêu đề (ô cuối chừa 28px bên phải), trả 36px cho cột tiền ở 768 và 390. Không có bánh răng ở thanh công cụ (một biểu tượng cho một việc).
- Nút nhỏ `sm` 28px ở thanh công cụ trên chuột, 44px khi `pointer: coarse` (cả ô tìm, tab, chip, bước phân trang). Khoảng giữa hai nút ≥ 8px.
- **Phím**: `/` tới ô tìm, `F` mở "Lọc" (đã có ở danh sách danh mục), `N` tạo mới (ghi trong nút), `Esc` đóng popover rồi trả focus về nút đã mở, `Ctrl Enter` ở các công cụ có nút chính.
- **Không đảo quyết định cũ của chủ dự án về `outline` xanh**: giữ `compact.css` như R1, danh sách và báo cáo dùng `secondary` thay cho `outline` ở các nút trên. Cần chủ dự án chốt chung với R1 (xem "Luật đề xuất").

#### Danh sách chứng từ

Cùng một bố cục cho bốn danh sách (`DocumentListPage` + cấu hình `quickTabs`, `hideByDefault`, `common`, `suggestions` của từng loại). Mật độ hàng 40px, hàng hai tầng 52px ở dưới 1100px, thẻ dưới 768px.

| Danh sách | Tab nhanh | Cột (1440) | Ghi chú |
| --- | --- | --- | --- |
| Hoá đơn bán | Tất cả, Nháp, Chưa trả (gồm trả một phần và quá hạn), Quá hạn, Đã trả | Số, Ngày hạch toán, Khách hàng, Trạng thái, Hạn thanh toán, Tổng, Còn nợ | trường hay dùng: Khách hàng, Ngày hạch toán, Hạn thanh toán, Tổng thanh toán, Còn nợ, Người lập |
| Hoá đơn mua | Tất cả, Nháp, Chưa trả, Quá hạn, Đã trả, Đang tạm giữ | Số, Ngày, Nhà cung cấp, Số hoá đơn NCC, Trạng thái (kèm nhãn Tạm giữ), Hạn, Tổng, Còn nợ | "Tạm giữ" là tab, không là chip lọc |
| Chứng từ thanh toán | Tất cả, Thu tiền, Chi tiền, Chuyển nội bộ, Chưa phân bổ hết | Số, Ngày, Loại (chữ có màu), Đối tượng, Hình thức, Số tiền, Chưa phân bổ, Trạng thái | "Chưa phân bổ hết" là việc cần làm tiếp |
| Phiếu kế toán | Tất cả, Nháp, Đã duyệt, Đầu kỳ | Số, Ngày, Loại phiếu, Diễn giải, Số tiền (Nợ bằng Có nên một cột), Trạng thái | không cột Nợ, Có riêng |

- **Cột "Khách hàng" một dòng** từ 1024px trở lên (`truncate`, đủ chữ ở `title` và ở ngăn xem), tối đa hai dòng khi cột hẹp dưới 220px, **không bao giờ ba dòng** (sửa `meta.wrap: true` đang `line-clamp-2` cộng chiều rộng thật không đủ). Cột tiền `fitWidth` đo theo dòng đang hiện, **không bao giờ cắt số** (luật 2026-11-28 giữ nguyên).
- **Trạng thái một nhãn**, "Quá hạn" nhãn thứ hai (nhỏ, hồng đỏ); dòng đã huỷ: chữ nhạt, số tiền gạch ngang. Bốn nhãn thanh toán dùng đúng `--status-pay-*` ở bảng "Vòng đời" của R1; không thêm màu.
- Dưới 1100px: ngày chuyển xuống dòng thứ hai của cột Số, cột Hạn thanh toán ẩn (hạn có ở ngăn xem và ở tab Quá hạn). Dưới 768px: thẻ gồm số và nhãn trên cùng một hàng, tên khách (một dòng cắt `…`), Tổng thanh toán và Còn nợ kèm "đến dd/mm" (hạn); không ngăn cách bằng "·".
- Phân trang bằng số trang (`table.md` mục 7): "Số dòng mỗi trang" bên trái, "‹‹ ‹ 1 2 3 … › ››" bên phải, trang hiện tại nền `--accent`, nút cuối tắt khi số đếm bị chặn (`countCapped`, luật cũ). Không ghi số dòng.
- **Chọn nhiều dòng**: hàng công cụ đổi thành "Đã chọn N" kèm một menu "Thao tác" (luật cũ); không nút mới.
- Bấm một dòng mở ngăn xem (luật chủ dự án: bản ghi mở trong drawer); ngăn xem do R1 làm.


#### Khung báo cáo (`ReportPage` làm lại)

```text
1440, Sổ cái chi tiết (nội dung rộng 1112px)
┌ [tile] Sổ cái chi tiết [?]                                                    [Xuất Excel] ┐  40px
│ [📅 01/10/2026 – 28/11/2026 ⌄] [Lọc] [🔖]            [Đã huỷ] [Đầu kỳ] [Gộp theo Không gộp ⌄] │  32px
│ [Tài khoản 131, 511, 33311 ×]  Về mặc định  Lưu bộ lọc                                          │  28px, chỉ khi có điều kiện
│ ┌ Số dư đầu kỳ ─┬ Phát sinh Nợ ──┬ Phát sinh Có ──┬ Số dư cuối kỳ ┐                              │  52px
│ └ 0             ┴ 117.018.000   ┴ 130.757.000   ┴ 13.739.000 Có ┘                              │
│ Ngày  Chứng từ  Diễn giải  Tài khoản  Đối tượng  Nợ  Có  Số dư      (dòng 40px, một dòng chữ)    │
│ …                                                                                               │
│ Số dòng mỗi trang 100 ⌄                                           ‹‹ ‹ 1 2 3 … › ››              │
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

Từ trên xuống, **cùng một khung cho cả năm báo cáo** (từ dưới 1024px các nhóm trong hàng hai xuống dòng theo nguyên khối, nút cuối dòng vẫn là Xuất Excel; ở 390 mỗi hàng là một dòng cuộn ngang hoặc xếp chồng):

1. **Đầu trang 40px**: tên báo cáo, `?` (hộp giải nghĩa thuật ngữ, rộng 24rem, đóng bằng `Esc`), Xuất Excel bên phải. Không mô tả, không "Cách đọc báo cáo này".
2. **Hàng tham số**: ô kỳ (hoặc ngày "Tính đến", theo báo cáo, có viền như ô nhập, 32px), **Lọc**, **Bộ lọc đã lưu**; bên phải: chip bật tắt, tuỳ chọn có giá trị hiện kèm ("Gộp theo Tài khoản ⌄", "Tính tuổi theo Ngày đến hạn ⌄", nút nhẹ), chế độ xem (Chi tiết | Tổng hợp, ô phân đoạn). Bánh răng cột ở hàng tiêu đề bảng.
   Ba loại thứ ở hàng này tách bạch: **tham số** (làm đổi cách tính, một giá trị luôn có: ngày, kỳ), **điều kiện** (thu hẹp dòng: tài khoản, đối tượng, số chứng từ, trung tâm chi phí, nhóm, khu vực) và **tuỳ chọn trình bày** (gộp theo, tính tuổi theo, khoảng tuổi, số ròng): tham số là ô có viền, điều kiện là chip, tuỳ chọn là nút nhẹ có giá trị. Hết bảng lọc nhiều tầng có nút "Xong" và hết câu chú dưới công tắc.
3. **Hàng đang áp**: chip điều kiện cộng "Về mặc định" và "Lưu bộ lọc"; không điều kiện thì không có hàng (không để trống 28px).
4. **Dải số liệu một hàng**, bốn ô cùng 52px (nhãn 12,5px trên, số 15px đậm dưới, thêm "Nợ/Có" nhỏ ở số dư) trong một thẻ viền đủ bốn cạnh với đường kẻ cột; ở 390 hai hàng hai ô. Số lấy từ `summary` của server (đúng với mọi trang). Báo cáo không có số kỳ (Bảng cân đối đã có dòng tổng; Bảng kê thuế dùng dải bốn số: tiền hàng, thuế, cộng, số hoá đơn) thì chọn một dải cho phù hợp, không bỏ trống chỗ.
5. **Bảng** (`DataTable`, dòng 40px) và **chân phân trang**.

Trạng thái: đang tải giữ nguyên hàng 1 đến 3 và dải số (khung xám), bảng là skeleton; sau 2 giây có nút "Dừng" (luật `ReportState`); lỗi 413, 403 và lỗi khác như hiện nay nhưng nằm trong khung bảng, không thay cả trang; trống: câu nêu điều kiện kèm "Bỏ điều kiện …" như danh sách. Hộp `?` mở bằng `Esc` đóng, mở lại trả focus về nút `?`.

**Từng báo cáo**:

| Báo cáo | Hàng tham số | Điều kiện (Lọc) | Chip bật tắt | Tuỳ chọn trình bày | Dải số | Bảng |
| --- | --- | --- | --- | --- | --- | --- |
| Sổ cái chi tiết | kỳ | Tài khoản, Đối tượng, Số chứng từ, Số chứng từ đối ứng, Trung tâm chi phí | Đã huỷ, Đầu kỳ | Gộp theo (Không gộp, Tài khoản, Đối tượng, Chứng từ) | Số dư đầu kỳ, Phát sinh Nợ, Phát sinh Có, Số dư cuối kỳ | Ngày, Chứng từ, Diễn giải, Tài khoản, Đối tượng, Nợ, Có, Số dư; **phân trang bằng số** (keyset) |
| Sổ chi tiết công nợ | kỳ, loại đối tượng (Khách hàng \| Nhà cung cấp) | Đối tượng, Tài khoản công nợ, Số chứng từ, Trung tâm chi phí | Đã huỷ, Đầu kỳ | Gộp theo (Đối tượng, Chứng từ, Không gộp) | như Sổ cái | như Sổ cái, thêm cột Hạn; **phân trang bằng số** (keyset) |
| Bảng cân đối số phát sinh | kỳ (năm tài chính) | Tài khoản, Trung tâm chi phí | Số ròng (bật mặc định), Tài khoản nhóm (bật mặc định) | — (Mở hết, Gập hết nằm ở thanh công cụ của bảng) | Dư đầu kỳ, Phát sinh Nợ, Phát sinh Có, Dư cuối kỳ (mỗi số Nợ và Có) | **cây, không phân trang** |
| Tuổi nợ phải thu, phải trả | "Tính đến" ngày | Khách hàng (hoặc NCC), Nhóm, Khu vực, Trung tâm chi phí, Mẫu điều khoản | — | Tính tuổi theo (Ngày đến hạn, Ngày hạch toán, Ngày hoá đơn NCC), Tính tuổi từ (ngày báo cáo, hôm nay), khoảng tuổi (trong hộp "Tuỳ chọn"); Chi tiết \| Tổng hợp là ô phân đoạn | **tab khoảng tuổi** thay cả dải số lẫn thanh tuổi nợ | nhóm theo đối tượng; **phân trang bằng số** (theo nhóm) |
| Bảng kê hoá đơn theo thuế suất | kỳ, phía (Bán ra \| Mua vào) | Đối tượng, Thuế suất, Mẫu thuế | Đã huỷ | — | Tiền hàng, Thuế, Tổng, Số hoá đơn | nhóm theo thuế suất; **phân trang bằng số** (theo nhóm) |

**Tab khoảng tuổi nợ** thay cho "thanh tuổi nợ + sáu ô + chú giải" (khoảng 175px ở 1440, nay 62px): một hàng tab trong một thẻ, **Tất cả** rồi **Chưa đến hạn, 0–30, 31–60, 61–90, 91–120, 121+ ngày**; mỗi tab có tên (12,5px), số tiền (14px đậm) và một thanh 3px cho tỷ lệ so với tổng, màu từ nhạt đến đậm theo tuổi (xám cho chưa đến hạn; không dùng màu trạng thái, luật cũ). Tab đang chọn nền `--accent`; bấm lần nữa hoặc "Tất cả" để bỏ chọn. Khoảng tuổi nợ ở URL là `slice=<0..5|notDue>`. Ở 390 là một hàng cuộn ngang, tab rộng 118px, 60px cao khi chạm. Dòng tổng cộng và "Tổng còn nợ" không lặp: tab "Tất cả" mang con số ấy. Bảng giữ **cột của khoảng đang chọn** (và ẩn các khoảng khác dưới 1300px); dưới 1300px cột khoảng tuổi có tổng bằng 0 tự ẩn vì dải tab đã nói số ấy.

**Sổ cái ở 768 và 390, không mất cột tiền.** Ba kiểu theo **bề rộng chỗ của bảng** (container query của `DataTable`, vì cùng màn này đứng cạnh ngăn kéo), không theo cửa sổ:
- **Từ 1300px** (1440 mở thanh bên): tám cột một dòng, 40px: Ngày 92, Chứng từ 150, Diễn giải (co giãn, `truncate`), Tài khoản 210 (số hiệu đậm rồi tên, `truncate`), Đối tượng 150 (`truncate`), Nợ 112, Có 112, Số dư 124.
- **900 đến 1299px** (1024): sáu cột, hàng hai tầng 52px: Ngày 92, Chứng từ 140 (số trên, diễn giải nhỏ dưới, `truncate`), Tài khoản 210 (số hiệu và tên trên, đối tượng nhỏ dưới), Nợ 104, Có 104, Số dư 120.
- **768 đến 899px** (768): năm cột, hàng hai tầng: **Chứng từ 128 (số trên, ngày dưới)**, Tài khoản (co giãn, số hiệu và tên trên, đối tượng dưới), Nợ 100, Có 100, Số dư 116 = 444px cố định cộng cột Tài khoản co giãn trong 672px còn lại, **không cuộn ngang**; Diễn giải ẩn (có ở ngăn xem chứng từ và ở `title`).
- **Dưới 768px** (390): **thẻ**: hàng một số chứng từ đậm và ngày bên phải; hàng hai số hiệu tài khoản đậm và tên (`truncate`); hàng ba ba ô nhãn nhỏ trên số dưới: Nợ, Có, Số dư (số dư kèm "Nợ" hay "Có"). Tiền không bao giờ cắt vì mỗi ô một phần ba hàng (≥ 110px ở 390), nhãn trên số nên không chen. Cột Tài khoản luôn là cột **nhường chỗ** (tên cắt `…`, số hiệu không bao giờ cắt, `shrink-0`).
Mọi `wrap` của Sổ cái bỏ: một dòng chữ cho mỗi ô, cắt `…` và đủ chữ ở `title`. Khi tiền quá 10 chữ số thì cột tiền rộng ra theo `fitWidth` đo và cột Tài khoản nhường.

**Gộp theo.** Gộp theo Tài khoản: hàng đầu nhóm (nền `--muted`, số hiệu đậm màu gốc và tên tài khoản, **kèm phát sinh Nợ, Có và số dư cuối nhóm ngay trên hàng đầu nhóm**, không có hàng cộng nhóm riêng nên không cao thêm); các dòng; số dư chạy riêng từng nhóm. Chọn "Không gộp" trả về một dãy.

#### Phân trang báo cáo bằng số trang

Chung: **số trang, chọn cỡ trang (50, 100, 200; mặc định 100) và nút `‹‹ ‹ 1 2 3 … › ››`** như `DataTable` (`manualPagination` và `pageBounds`, y như Nhật ký kiểm toán và bảng thành viên đơn vị). Không ghi số dòng (luật 2026-11-22). Trang hiện tại ghi `?page=N` trên URL (trang 1 không ghi). **Đổi lọc, tab, công tắc, tuỳ chọn trình bày, sắp xếp, cỡ trang đều về trang 1.** Dải số và tab lấy từ `summary` của server nên không đổi theo trang. Dòng "Số dư đầu kỳ" chỉ ở đầu trang 1; dòng "Cộng" và "Số dư cuối kỳ" không còn ở cuối bảng (dải số đã có).

**Sổ cái chi tiết và Sổ chi tiết công nợ (keyset).** Chọn: **máy chủ nhận `page` (số trang) bên cạnh `cursor` và trả `prevCursor`, `nextCursor`, `total`, `totalCapped`, `page`**; máy khách không giữ ngăn xếp con trỏ làm nguồn sự thật.
Lý do: ngăn xếp con trỏ ở máy khách mất khi tải lại trang và khi dán link (mà trang đã ghi trên URL), và không cho nhảy tới "trang 5" hay "trang cuối". Cách làm: khi máy khách biết con trỏ của trang kế (vừa đọc xong trang trước) nó gửi `cursor` như hiện nay (rẻ nhất, một truy vấn trên chỉ mục); khi nhảy hay tải lại nó gửi `page=N` và **máy chủ tìm con trỏ của trang N bằng một truy vấn chỉ mục-only `OFFSET (N-1)*limit LIMIT 1`**
trên đúng khoá sắp xếp của sổ cái, giới hạn `(N-1)*limit ≤ 20.000` dòng, quá thì `400 REPORT_PAGE_TOO_DEEP` với câu "Thu hẹp kỳ hoặc xuất Excel" (cùng tinh thần với 413). Số dư chạy giữ như hiện nay (đúng qua các trang theo thứ tự ngày). Đếm tổng bằng `LIMIT 5001` như danh sách chứng từ: `total` (tới 5.000) và `totalCapped`; **`countCapped` thì chân ghi "Trang 3" không có "/ N" và nút "trang cuối" tắt**, như `pageBounds` của Nhật ký kiểm toán. Đo trước khi chốt (việc A): `tests/server/accounting-reports-performance.test.ts` thêm ca trang 50 của sổ 100.000 dòng, p95 phải dưới 300ms và **không `Seq Scan`** trên sổ.

**Tuổi nợ và Bảng kê thuế (offset trên kết quả đã dựng).** Máy chủ vốn dựng đủ kết quả đã sắp rồi cắt (`slice`), nên số trang rẻ: `page` và `limit` thay cho `offset` ở máy khách. **Lọc khoảng tuổi chuyển xuống máy chủ**: tham số `slice` (`0..5` hoặc `notDue`) lọc dòng **trước** khi cắt trang; câu trả lời có `total` (số dòng trong khoảng), `totals` (**của cả kết quả chưa lọc khoảng**, để dải tab giữ nguyên số khi chọn một tab) và `sliceTotals[]` (sáu khoảng và Chưa đến hạn); thêm `slice` vào khoá chỉ mục kết quả để đổi khoảng không dựng lại cả kết quả (bộ nhớ đệm theo bộ lọc, hết hạn 60 giây). Hết `inSlice` ở `use-aging-screen.ts`.
**Cắt trang không cắt ngang một nhóm.** Nhóm là đơn vị đọc (một khách, một thuế suất) và dòng cộng của nhóm chỉ đúng khi đủ nhóm. Trang gồm **các nhóm nguyên vẹn** cộng dần cho tới khi đủ `limit` dòng (trang có thể dài hơn `limit` tới hết nhóm cuối, tối đa `limit * 1,5`). **Một nhóm lớn hơn `limit * 1,5` thì cắt**: trang sau mở đầu bằng **dòng đầu nhóm lặp lại kèm "(tiếp)"**, và dòng cộng nhóm chỉ ở trang chứa dòng cuối của nhóm. Ranh giới trang tính một lần trên kết quả đã sắp (tổng dòng nhóm đã có) nên `page=N` quay lại đúng chỗ. Lý do chọn: bảng kê thuế có nhóm lớn (nhóm 10% cả nghìn dòng), tuổi nợ thường nhóm nhỏ (vài chứng từ mỗi khách), nên một luật "nguyên nhóm, nhóm khổng lồ thì lặp đầu nhóm" phủ cả hai, và đầu nhóm lặp ở trang sau cho người đọc biết ngay mình đang ở khách nào. Hàng đầu nhóm mang tổng nhóm (không hàng cộng riêng), cho nên lặp đầu nhóm cũng lặp tổng của cả nhóm (số của cả nhóm, không phải của phần ở trang này).

**Bảng cân đối số phát sinh**: cây, **không phân trang**; chân không có "Số dòng mỗi trang"; "Mở hết" và "Gập hết" ở thanh công cụ của bảng (đã có). Số tài khoản của một cây kế toán nằm trong vài trăm dòng.

**Thứ tự cắt trang với sắp xếp.** Đổi sắp xếp: về trang 1 (luật cũ và luật mới nhất quán). Ở sổ cái khi sắp theo thứ tự không phải ngày, số dư ẩn kèm "Về thứ tự theo ngày" (giữ nguyên).


#### Đối trừ công nợ

Giữ nguyên **luật nghiệp vụ** của U7 (số ghép không vượt số chưa cấn và số còn nợ; một lần ghi với khoá thao tác; đọc lại hai bảng sau mỗi lần ghi, kể cả khi bị từ chối; nút người xem không có quyền thì không vẽ). Đổi **cách xếp**: từ bốn giai đoạn xếp chồng thành **một hàng tham số, hai bảng cạnh nhau, và một khối dưới dính đáy** chứa số đã chọn, cặp ghép và hai nút cạnh nhau.

```text
1440 (nội dung rộng 1112px)
┌ [tile] Đối trừ công nợ [?]                                                                  ┐
│ [Khách hàng | Nhà cung cấp] [Công ty Cổ phần Công nghệ … Minh Phát ×] [Phải thu 131 …⌄] [Lọc] │  một hàng
│ [Ngày hạch toán 01/10 – 28/11/2026 ×] [Số tiền từ 1.000.000 ₫ đến 50.000.000 ₫ ×]  Về mặc định │
│ ┌ Hoá đơn còn nợ        Đã chọn 1: 41.217.000 ┐ ┌ Thanh toán chưa cấn  Đã chọn 1: 13.739.000 ┐ │
│ │ ☑ HDB-2026-00002   hạn 04/01/2027  41.217.000 │ │ ☑ PTT-2026-00007  25/11 Hoá đơn trả hàng …│ │
│ └────────────────────────────────────────────┘ └──────────────────────────────────────────┘ │
│ ┌ (dính đáy) HDB-2026-00002 → PTT-2026-00007   [ 13.739.000 ₫ ]  🗑 ─────────────────────────┐ │
│ │ Hoá đơn đã chọn 41.217.000  Thanh toán đã chọn 13.739.000  Sẽ đối trừ 13.739.000            │ │
│ │                                            [Ghép lại]  [Đối trừ 13.739.000  Ctrl Enter]     │ │
│ └─────────────────────────────────────────────────────────────────────────────────────────┘ │
```

- **Chọn khách là lấy chứng từ.** Hết nút "Lấy chứng từ": chọn đối tượng (hoặc đổi tài khoản, ngày, số tiền) thì hai bảng đọc lại tự động sau 300ms, như hộp "Lấy chứng từ còn nợ" của R1. Việc lấy không đổi gì trong sổ nên không cần bước xác nhận.
- **Hàng tham số một dòng**: ô phân đoạn Khách hàng | Nhà cung cấp (thay cho hai ô "Loại đối tượng" rồi "Đối tượng"), ô đối tượng (340px, **một dòng cắt `…`**, × trong ô, đủ tên ở `title`), tài khoản phải thu (`131` đậm màu gốc rồi tên, tối đa 300px). Ngày và số tiền không còn là hàng ô riêng: là **điều kiện** của "Lọc" (mô hình chung), nên chỉ hiện khi dùng, thành chip "Ngày hạch toán 01/10 – 28/11/2026", "Số tiền từ 1.000.000 ₫ đến 50.000.000 ₫"; **ô số có đơn vị ₫ ở cuối ô** và dấu phân nghìn khi gõ.
- **Hai bảng cạnh nhau** từ 768 (mỗi bảng ba cột: ô chọn 34px, Chứng từ co giãn với **hạn hay ngày và loại ở dòng nhỏ dưới số**, tiền 118 đến 130px); đầu mỗi bảng ghi "Đã chọn N: tổng" bên phải (số đã chọn một chỗ, luật 10 ở trên). Dòng đã chọn nền `--accent` nhạt. Không cột ngày riêng ở dưới 1100px (luật U7 giữ).
- **Khối dưới dính đáy (`dock`) là chỗ duy nhất của hai nút.** Trên cùng danh sách cặp ghép (mỗi cặp một hàng: hoá đơn, mũi tên, thanh toán, ô số ghép có "₫", nút xoá cặp), dòng chữ nhỏ duy nhất "Sửa số ghép nếu cần: không quá số chưa cấn và số còn nợ"; rồi hàng ba số (Hoá đơn đã chọn, Thanh toán đã chọn, Sẽ đối trừ) và hai nút **cạnh nhau ở cực phải**. **Một nút chính tại một thời điểm**: chưa ghép thì **"Ghép 1 hoá đơn với 1 thanh toán"** là nút chính (không có nút Đối trừ, không có nút xám); đã có cặp thì **"Đối trừ 13.739.000"** là nút chính và "Ghép lại" là nút phụ. Chọn hai bảng khác nhau tự đưa nút chính về "Ghép". Bấm "Đối trừ" khi một cặp quá số: cuộn tới cặp đó và nói lý do ngay trong khối (nút không bao giờ xám đi, luật của R1). Xong thì thông báo nổi nói đã đối trừ N cặp kèm liên kết mở chứng từ; lỗi một phần: thông báo trong khối như U7 ("đã áp N, chưa áp M vì …"), rồi đọc lại.
- **Ở 390**: ba tab "Hoá đơn còn nợ", "Thanh toán chưa cấn", "Cặp ghép" (tab gạch chân, cùng thành phần với tab nhanh); khối dưới dính đáy chỉ giữ một hàng: "Đã chọn 41.217.000 và 13.739.000" bên trái, **một** nút chính cao 44px bên phải ("Ghép" rồi "Đối trừ"); danh sách cặp ghép là tab thứ ba.
- Hộp `?` chứa câu "Ghép các khoản trả trước hoặc hoá đơn trả hàng của một đối tượng vào hoá đơn đang còn nợ" (hết mô tả dưới tiêu đề). Tên đối tượng: một dòng, hết ba dòng.

#### Công nợ đầu kỳ

Giữ luật nghiệp vụ (mỗi dòng thành một hoá đơn đã duyệt; "Dán từ Excel"; tạo đối tượng nếu chưa có; Trung tâm chi phí mặc định). Đổi cách xếp theo cùng khung chứng từ của R1 (bảng sửa tại chỗ, thanh dưới có số, nút chính không xám):

```text
1440
┌ [tile] Công nợ đầu kỳ [?]                                                   [Dán từ Excel] ┐
│ [Bán: Khách còn nợ mình, ghi Phải thu 131 | Mua: Mình còn nợ nhà cung cấp]  (●) Tạo khách hàng nếu chưa có │
│ [Trung tâm chi phí  Mặc định của công ty ⌄]                                                 │
│ # Khách hàng            Số hoá đơn   Ngày hạch toán  Hạn thanh toán   Số còn nợ (VND)   🗑  │
│ 1 Công ty TNHH … Đại Phát  HDB-DK-0001   31/12/2025      30/01/2026      12.000.000     🗑  │
│ + Thêm dòng        Tab ở ô cuối cũng thêm dòng. Dán nhiều dòng từ Excel vào bất kỳ ô nào.   │
│ ┌ (dính đáy) 2 dòng đủ, tổng 46.254.000   Đã có sẵn 1 hoá đơn bán đầu kỳ, 12.000.000   [Tạo 2 hoá đơn] ┐ │
```

- **Ba ô cấu hình một hàng** (phân đoạn Bán | Mua có chữ phụ giải nghĩa ngay trong nhãn, công tắc "Tạo khách hàng nếu chưa có", ô Trung tâm chi phí có giá trị mặc định ghi sẵn thay cho "không bắt buộc"). Hết ba đoạn chú giải dưới ô và dòng thông tin trên đầu.
- **Bảng là bảng sửa tại chỗ của R1** (lưới CSS cố định, đường kẻ cột, cột số `tabular-nums` không cắt, hàng "Thêm dòng" ở trong bảng và gợi ý bàn phím ở cuối hàng). **Mỗi dòng chỉ một biểu tượng: xoá** (🗑, `aria-label` "Xoá dòng"); không ⌄ và ⋮ vì bảng không còn ô ẩn. Cột Khách hàng một dòng cắt `…`.
- **Thanh dưới dính đáy** (cùng `DocBar` của R1): trái số dòng đủ và tổng (chữ nhỏ trên số 16px); giữa thông tin đã có sẵn ("Đã có sẵn 1 hoá đơn bán đầu kỳ, 12.000.000", thay cho dòng trên đầu); phải **nút chính "Tạo 2 hoá đơn"** (`Ctrl Enter`). Chưa có dòng đủ: nút ghi "Thêm dòng" và cuộn tới ô đầu tiên chưa điền; **không còn "Chưa có dòng nào để tạo" và không còn nút xám**. Dòng thiếu: thanh đổi nền đỏ nhạt viền `--destructive`, ghi "Dòng 3 thiếu khách hàng và số tiền" (liên kết cuộn tới ô), ô thiếu viền đỏ.
- **Ở 390**: mỗi dòng là một thẻ (khách hàng một hàng đủ rộng, số hoá đơn và số tiền một hàng, xoá ở góc), nút "Thêm dòng" rộng hết thân 44px; ngày hạch toán và hạn mặc định ghi ở nhóm ⌄ của thẻ (mở rộng tại chỗ). Thanh dưới một hàng: tổng và "Tạo 2 hoá đơn".

#### Popover và hộp của danh sách và báo cáo

Chuẩn chung, theo "Làm lại 2" (ba cỡ hộp) cộng thêm cho popover:

| Thứ | Bề rộng | Đóng | Nút | Chồng lớp |
| --- | --- | --- | --- | --- |
| Popover "Lọc" (thêm điều kiện) | 20rem | `Esc` hoặc bấm ra ngoài; focus về nút "Lọc" | không (áp ngay) | một popover một lúc; mở popover khác thì đóng cái trước |
| Phần sửa điều kiện | 24rem (22rem cho trường chọn khách) | `Esc` hoặc ra ngoài, giữ điều kiện đã có giá trị | "Bỏ điều kiện" (nhẹ, đỏ), **Xong** (chính) | thay chỗ popover "Lọc", không mở lớp thứ hai |
| Menu "Bộ lọc đã lưu" | 18rem | `Esc` | không (bấm một bộ là áp) | như trên |
| Hộp "Lưu bộ lọc" | 18rem, gắn dưới nút | `Esc` (huỷ), `Enter` (lưu) | "Huỷ" (nhẹ), **Lưu** (chính) | không hộp trên hộp |
| Hộp `?` giải nghĩa | 24rem | `Esc`, bấm ra ngoài | không | một lớp |
| "Gộp theo", "Tính tuổi theo" | 14rem, menu chọn một | `Esc`, chọn xong là đóng | không | một lớp |
| Dưới 768px | tấm từ đáy, rộng hết, cao tối đa 86% màn, đầu có "×", chân dính (Bỏ điều kiện, Xong), dòng 48px | kéo xuống, `×`, bấm nền | như trên | một tấm một lúc; chọn trường thì thay nội dung tấm, không chồng tấm |

Luật: popover gắn vào nút đã mở (không giữa màn), cạnh phải không vượt mép (`max-width: calc(100vw - 16px)`), tối đa `100dvh - 7rem`, phần giữa cuộn; **không popover nào có "Xong" nếu mọi thay đổi đã áp ngay** (hết nút "Xong" của bảng lọc báo cáo); focus chạy vòng trong popover và trả về nút khi đóng; hộp từ R1 (Cấu hình cột, Xuất Excel đang chạy) theo chuẩn hộp của R1, đặc biệt chân một hàng, nút chính ở cực phải.


### Luồng thao tác

"Bấm" là một lần bấm chuột hoặc chạm; gõ chữ và phím tắt không tính. "Hiện nay" là cách app chạy theo ảnh và mã đã đọc. Ghi hai cột: **1440 chuột** và **390 chạm**.

#### Luồng 1: hoá đơn chưa trả của một khách, rồi bỏ một điều kiện

| Bước | 1440 chuột | 390 chạm | Thấy |
| --- | --- | --- | --- |
| 1 | mở "Hoá đơn bán" | như vậy | tab "Tất cả" đang chọn, chip "Đã huỷ" tắt (mắt gạch), 9 chứng từ còn sống (không 185 chứng từ huỷ) |
| 2 | bấm tab **Chưa trả** | chạm tab (44px; hàng tab cuộn ngang) | bảng còn hoá đơn chưa trả; tab có gạch chân; **không có chip nào mới** ở hàng dưới (điều kiện do tab giữ) |
| 3 | bấm **Lọc** (hoặc phím `F`) | chạm "Lọc" | 1440: popover 20rem dưới nút; 390: ngăn dưới "Thêm điều kiện"; con trỏ ở ô tìm; "Hay dùng" đầu danh sách là Khách hàng |
| 4 | bấm **Khách hàng**, gõ "Minh", bấm dòng "Công ty Cổ phần … Minh Phát" | như vậy, dòng 48px | popover đổi thành phần sửa (không popover thứ hai); dòng có dấu tích; bảng đã lọc ngay |
| 5 | bấm **Xong** (hoặc `Esc`) | chạm "Xong" ở chân tấm | hàng "đang áp" xuất hiện: chip **Khách hàng Công ty Cổ phần … Minh Phát ×**, "Về mặc định", "Lưu bộ lọc" |
| 6 | bấm **Lọc**, **Hạn thanh toán**, "Trước ngày", chọn 31/12/2026, Xong | như vậy | chip thứ hai "Hạn thanh toán trước 31/12/2026 ×"; 2 dòng |
| 7 | bấm **×** của chip Hạn thanh toán | chạm × (40px) | chip biến mất; danh sách đọc lại; tab và chip Khách hàng giữ nguyên; focus sang chip Khách hàng |
| 8 | bấm **Về mặc định** | như vậy | tab về "Tất cả", hết chip, hết hàng "đang áp"; URL không còn `f=` và `tab=` |

Tổng: 6 bấm cho bước 1 đến 5 ở 1440 (tab, Lọc, Khách hàng, dòng khách, Xong) so với hiện nay: bấm chip nhanh, bấm Lọc, cuộn tìm "Khách hàng" ở vị trí thứ sáu, chọn, chọn giá trị, đóng, rồi thấy hai chip cùng nói "chưa trả".

#### Luồng 2: lưu một bộ lọc

1. Đang có chip Khách hàng và tab Chưa trả (luồng 1 bước 5). Bấm **Lưu bộ lọc** (ở hàng "đang áp"). Hiện hộp 18rem dưới nút, ô Tên có con trỏ.
2. Gõ "Chưa trả của Minh Phát", bấm **Lưu** (hoặc `Enter`). Hộp đóng; thông báo nổi "Đã lưu bộ lọc"; nút "Lưu bộ lọc" biến mất (điều kiện đã trùng một bộ); nút "Bộ lọc đã lưu" hiện tên bộ.
3. Bấm **Về mặc định** rồi **Bộ lọc đã lưu**: menu có "Mặc định, không lọc" (dấu tích), "Chưa trả của Minh Phát"; bấm bộ ấy: tab, chip khớp lại, URL mang đủ điều kiện. Ở 390: nút dấu trang chỉ có biểu tượng (44px), menu là ngăn dưới.
4. Sửa chip Khách hàng: dấu tích ở menu biến mất, "Lưu bộ lọc" hiện lại (không "đang sửa bộ X" ẩn).

#### Luồng 3: Sổ cái ba tài khoản, gộp theo tài khoản

1. Mở "Sổ cái chi tiết": ô kỳ 01/10/2026 – 28/11/2026, chưa có tài khoản nên bảng báo "Chọn một tài khoản…" (hiện nay cũng vậy, luật giữ), dải số 0.
2. Bấm **Lọc**, **Tài khoản**; gõ "131", tick; "511", tick; "33311", tick; bấm **Xong**. Chip **Tài khoản 131, 511, 33311 ×** (một chip), dải số đổi (đầu kỳ 0, Nợ 117.018.000, Có 130.757.000, dư cuối 13.739.000 Có), bảng tám dòng một dòng chữ.
3. Bấm **Gộp theo ⌄** rồi **Tài khoản**: ba nhóm; mỗi nhóm một hàng đầu (số hiệu đậm màu gốc, tên, Nợ, Có, số dư cuối nhóm); số dư chạy riêng từng nhóm.
4. Bấm tên **trang 2** (nếu có): URL `?page=2`; hàng đầu nhóm cũ lặp "(tiếp)" nếu nhóm kéo qua trang. Đổi "Gộp theo" về trang 1.
5. 390: các bước 2 và 3 qua ngăn dưới; bảng là thẻ ba ô Nợ, Có, Số dư; phân trang bằng số 44px cuối trang.

#### Luồng 4: tuổi nợ, bấm một khoảng tuổi

1. Mở "Tuổi nợ phải thu": đầu trang 40px, hàng tham số, **dải tab** "Tất cả 109.217.000, Chưa đến hạn…, 0–30 ngày …, 121+ ngày …". Bảng hiện các nhóm theo khách.
2. Bấm tab **121+ ngày**: tab sáng, bảng chỉ còn các chứng từ trong khoảng và chỉ cột 121+ cùng Còn nợ (dưới 1300px); các số trên dải tab **không đổi** (từ `sliceTotals`); URL `?slice=5`. Phân trang tính lại ở máy chủ, về trang 1.
3. Bấm lại tab hoặc **Tất cả**: về đủ. Ở 390 dải tab cuộn ngang; bảng là thẻ, thẻ chỉ ghi khoảng tuổi chứa dòng ấy và số tiền (không chín ô "–").

#### Luồng 5: đối trừ, từ chọn khách tới Đối trừ

| Bước | 1440 chuột | 390 chạm | Thấy |
| --- | --- | --- | --- |
| 1 | mở "Đối trừ công nợ" | như vậy | một hàng tham số; hai bảng trống kèm câu "Chọn khách hàng để xem chứng từ" |
| 2 | bấm ô đối tượng, chọn "Công ty Cổ phần … Minh Phát" | như vậy (tấm từ đáy) | **hai bảng tự đọc** (không nút Lấy chứng từ); tên một dòng cắt `…` |
| 3 | tick HDB-2026-00002 và PTT-2026-00007 | chạm hai dòng ở hai tab | đầu bảng "Đã chọn 1: 41.217.000", "Đã chọn 1: 13.739.000"; khối dưới có nút chính **Ghép 1 hoá đơn với 1 thanh toán** |
| 4 | bấm **Ghép** | chạm | khối dưới đổi: cặp "HDB-2026-00002 → PTT-2026-00007 13.739.000 ₫"; nút chính đổi thành **Đối trừ 13.739.000**, "Ghép lại" là nút phụ cạnh nó |
| 5 | (tuỳ chọn) sửa số ghép | như vậy | không vượt số chưa cấn và số còn nợ, vượt thì viền đỏ kèm câu |
| 6 | bấm **Đối trừ** (hoặc `Ctrl Enter`) | chạm | thông báo nổi "Đã đối trừ 1 cặp" kèm liên kết; hai bảng đọc lại; khối dưới về trạng thái chưa chọn |

Hai nút **cạnh nhau**; từ 5 bấm (chọn khách, hai tick, Ghép, Đối trừ) so với hiện nay: bấm chọn khách, bấm "Lấy chứng từ", hai tick, cuộn xuống bấm "Ghép", cuộn thêm bấm "Đối trừ".

#### Luồng 6: chứng từ đã huỷ

Hiện nay danh sách ngập chứng từ đã huỷ, không có cách ẩn trừ tự thêm điều kiện. Sau khi làm: ẩn sẵn. Bấm chip **Đã huỷ** (mắt gạch thành mắt mở, nền `--accent`): ba dòng đã huỷ hiện lẫn trong danh sách, chữ nhạt, số gạch ngang, nhãn Đã huỷ. Bấm lần nữa: ẩn. Tìm số chứng từ đã huỷ khi chip tắt: trang trống nêu "Không có chứng từ nào khớp "HDB-2026-00262"" kèm nút phụ "Hiện chứng từ đã huỷ".

#### Luồng 7: công nợ đầu kỳ

1. Mở trang: một hàng cấu hình, bảng một dòng trống, thanh dưới "Thêm dòng" (không xám). 2. Gõ khách, số hoá đơn, số tiền; `Tab` ở ô cuối thêm dòng mới và đưa con trỏ vào ô khách. 3. Bấm **Dán từ Excel** (hoặc dán trực tiếp vào ô): hộp `md` như hiện nay, theo chuẩn hộp R1. 4. Còn dòng thiếu: bấm **Tạo 2 hoá đơn** cuộn tới ô thiếu và thanh đổi đỏ nhạt nói "Dòng 3 thiếu khách hàng và số tiền". 5. Đủ: bấm lại, thông báo nổi và danh sách các hoá đơn đã tạo như hiện nay.


### Kế hoạch build

Bốn việc, mỗi việc một ngữ cảnh mới (Sonnet, mức vừa; việc A đọc kỹ hơn). **A chạy trước và phải commit**; B và C chạy sau A (có thể song song); D chạy sau việc A của R1 (khung chứng từ, `DocLines`, `DocBar`). **`tsc`, `eslint`, `vitest` và Playwright chạy lần lượt trong `flock /tmp/erp2-heavy.lock`**, eslint chỉ trên tệp vừa sửa. Mỗi việc chỉ `git add` tệp của mình, commit tiếng Anh, không push.

| Việc | Nội dung | Tệp | Tầng |
| --- | --- | --- | --- |
| A | **Component lọc và thanh công cụ chung** | `client/components/list-toolbar/` (mới): `list-toolbar.tsx` (một hàng: tìm, Lọc, Bộ lọc đã lưu, bên phải Xuất Excel và bánh răng), `quick-tabs.tsx` (tab gạch chân, cũng dùng cho khoảng tuổi nợ và ba tab của đối trừ), `toggle-chip.tsx` (Đã huỷ, Đầu kỳ, Số ròng), `condition-chip.tsx` (chip có ×), `add-condition.tsx` (Gợi ý, Hay dùng, Thêm N trường), `saved-views.tsx` (menu và hộp lưu, lưu theo người ở nơi lưu cấu hình bảng), `applied-row.tsx` ("Về mặc định", "Lưu bộ lọc"); `client/components/data-table/data-table.tsx` và `filter-popover.tsx` (nhận `quickTabs`, `toggles`, `hideByDefault`, `common`, `suggestions`, `savedViews`; bánh răng cột thôi chiếm cột riêng, đè lên ô cuối hàng tiêu đề); `client/components/page-header.tsx` (tuỳ chọn `compact` và khe `help` cho nút `?`; báo vỏ bỏ mục breadcrumb cuối); `client/components/document-list.tsx` và `client/pages/accounting/{invoices,payments,journal}/list-page.tsx` (bỏ khối `Chips` tự vẽ, khai báo tab, `hideByDefault: status = cancelled`, `common`, `suggestions`); server `server/documents/service.ts` và `server/routes/documents` (`includeCancelled`, mặc định không, tuân theo quyền như cũ); locale `client/locales/list-toolbar/`; tests `tests/client/list-toolbar.test.tsx` | chung, mới |
| B | **Khung báo cáo và phân trang số** | `client/components/accounting-report/report-frame.tsx` (đầu 40px, `?`, hàng tham số, dải số), `filter-bar.tsx` (gỡ, thay bằng `ListToolbar`), `age-bar.tsx` (thành tab khoảng tuổi), `report-hooks.tsx` và `client/pages/accounting/reports/use-report.ts` (`useKeysetReport` thành `usePagedReport`: `page`, `cursor` đã biết, `pageBounds`), `ledger-view.tsx` (ba kiểu theo bề rộng chỗ, hết `wrap`), `aging-*`, `tax-*`, `trial-page.tsx` (không phân trang); server `server/accounting/reports/{general-ledger,aging,tax-statement,shared}.ts` và `server/routes/accounting-reports.ts` (`page`, `prevCursor`, `total`, `totalCapped`, `slice`, `sliceTotals`, cắt trang không cắt nhóm), `export.ts` (xuất theo đúng bộ lọc kể cả công tắc); tests `tests/client/accounting-reports.test.tsx`, `tests/server/accounting-reports*.test.ts` (kể cả ca trang sâu 100.000 dòng, p95 dưới 300ms, không `Seq Scan`) | riêng |
| C | **Đối trừ công nợ** | `client/pages/accounting/reconciliation/page.tsx` (một hàng tham số, hai bảng, khối dưới dính đáy, tự đọc khi chọn khách), `filters.tsx` (bỏ, dùng `ListToolbar` cho ngày và số tiền kèm ₫), tests `tests/client/accounting-reconciliation.test.tsx` | riêng |
| D | **Công nợ đầu kỳ** | `client/pages/accounting/opening/page.tsx` dựng lại bằng `DocLines` và `DocBar` của R1, ba ô cấu hình một hàng; locale; tests | riêng, sau việc A của R1 |

**Việc C (Làm lại 3) đã build (2026-11-29, phiên R2-C).** Màn Đối trừ công nợ làm lại: một hàng tham số (Khách hàng/Nhà cung cấp, đối tượng, tài khoản phải thu hoặc phải trả, rồi `ReportToolbar`: Lọc, Bộ lọc đã lưu, Về mặc định), hai bảng, khối dưới dính đáy; chọn đối tượng là tự đọc, không còn nút "Lấy chứng từ" (**2026-11-30: bước "Lấy chứng từ chưa đối trừ" đã về như ERPNext**: nút ở đầu trang, chọn đối tượng hay đổi bộ lọc không tự đọc, bấm nút mới đọc). Năm bước của ERPNext giữ nguyên thứ tự: chọn đối tượng và bộ lọc; đọc chứng từ chưa đối trừ (tự chạy); tick hoá đơn và thanh toán; **Ghép** ra bảng dòng ghép sửa được số ghép (và trung tâm chi phí từng cặp); **Đối trừ**. Ghép và Đối trừ vẫn tách riêng; không tick dòng nào thì Ghép lấy cả hai bảng (như "Allocate" của ERPNext khi không chọn gì); sau khi đối trừ hai bảng đọc lại và bảng ghép trống. Ở 390 ba tab (Hoá đơn, Thanh toán, Cặp ghép) vừa một hàng; mỗi lúc một nút chính (Ghép, rồi Đối trừ <số tiền>, "Ghép lại" là nút phụ), số đã chọn chỉ hiện ở khối dưới. Hoá đơn trả hàng ghép ra có ô ngày ghi nhận (mặc định hôm nay), ngày ở kỳ đã khoá thì báo lỗi bên dòng và không gửi lên server. `filters.tsx`, `ReportFilterBar` và test của nó đã bỏ. Mọi trường và bộ lọc của mục 5 và 6 trong `so-va-thanh-toan.md` đều có chỗ (bảng đối chiếu ở báo cáo của phiên). **Khác thiết kế**: (1) giới hạn số dòng tối đa 500, ERPNext cho 0 là lấy hết; (2) chưa có `default_advance_account` vì server chưa nhận tham số này; (3) trường ngoại tệ và tỷ giá chênh lệch để giai đoạn 3; (4) ngày và số tiền là một khoảng chung kèm khoảng riêng cho từng bên; (5) cột hạn thanh toán, tổng, trung tâm chi phí, ghi chú mặc định ẩn; (6) khối dưới không có số "Sẽ đối trừ" riêng, nút chính đã mang số đó; (7) ở điện thoại khối dưới giấu "Ghép lại". Cột Sổ cái (bước 0 của việc này): Số dư, Tài khoản và Chứng từ được cấp bề rộng tối thiểu, số tiền không còn bị cắt ở 1440, 1024 và 768 (test `tests/playwright/accounting-ledger-columns.test.ts`).

**Việc D (Làm lại 3) đã build (2026-11-29, phiên R2-D).** Công nợ đầu kỳ chạy trên `DocLines` và `DocBar`; nơi đặt từng ô của bảng 7.1 (5 ô) và 7.2 (12 ô) nằm ở `.agents/rules/accounting.md`, mục "Trang Công nợ đầu kỳ", và có test đếm trực tiếp từ `so-va-thanh-toan.md`. Luồng bám Opening Invoice Creation Tool: chọn Bán hoặc Mua, bật "tạo đối tượng còn thiếu" (mua thì có thêm nhóm nhà cung cấp bắt buộc), chọn trung tâm chi phí, nhập dòng, bấm tạo; dòng thiếu khách hoặc số tiền chặn cả lô như `get_invoices` của ERPNext (thanh đổi đỏ, chỉ dòng thiếu, bấm vào cuộn tới ô), từ 50 dòng chạy nền. **Khác thiết kế**: (1) không đặt `DocumentFrame` mà một khung `@container/doc` riêng, vì thân của `DocumentFrame` giữ cột phải 20rem từ 64rem làm bảng rơi về thẻ ở 1440; (2) nút chính dùng `Ctrl S` (phím của `DocBar`), không phải `Ctrl Enter`; (3) vẫn còn dải mở rộng ⌄ mỗi dòng cho bốn ô 7.2 ít dùng (tài khoản tạm, tên mặt hàng, số lượng, trung tâm chi phí của dòng), thiết kế chỉ có biểu tượng xoá; (4) dưới 68rem cột Ngày hoá đơn nhà cung cấp chuyển vào dải mở rộng để bảng không cuộn ngang ở 1024; (5) Bán và Mua đổi cột Ngày hoá đơn nhà cung cấp chứ không giữ cả hai. **Khác ERPNext**: không có ô Công ty (một công ty); ERPNext báo lỗi từng dòng chỉ ở server, ở đây server vẫn báo từng dòng nhưng dòng thiếu dữ liệu bị chặn trước ở trình duyệt.

**Màn ngoài Kế toán bị ảnh hưởng và cách kiểm để không vỡ.** Việc A đổi `DataTable` dùng chung, nên các màn sau đổi theo: mọi danh sách danh mục (Mặt hàng, Nhóm hàng, Bảng giá, Khách hàng, Nhóm khách hàng, Khu vực, Nhà cung cấp), Người dùng, Vai trò, Nhật ký kiểm toán, Việc nền, Lịch sử gửi, Loại thông báo, Tổ chức (dạng bảng), Lịch sử Excel, kết quả Tìm kiếm; và các tab Nhật ký dùng `FoldingFilterBar` (`organization/overview/unit-log.tsx`, `permissions/log-tab.tsx`). Sự đổi **có chủ đích**: nút "Lọc" thành `secondary` (hết "ghost xanh"), bánh răng cột hết cột riêng 36px, thứ tự "Hay dùng" khi trường khai `common`. **Mọi thứ khác mặc định không đổi**: `quickTabs`, `toggles`, `hideByDefault`, `savedViews` là tuỳ chọn tắt mặc định; chỉ ba danh sách chứng từ kế toán và các báo cáo bật chúng. `FoldingFilterBar` chỉ đổi nút sang `secondary` ở lần này (không thay khung). Kiểm: `tests/client/data-table*.test.tsx`, `tests/client/filter*.test.tsx`, `tests/client/record-page*.test.tsx` chạy lại; ảnh trước sau (1440 và 390) của Khách hàng, Mặt hàng, Người dùng, Vai trò, Nhật ký kiểm toán so với ảnh hiện trạng, chỉ khác ở nút Lọc và cột cuối. `tests/playwright/table-sticky-head.test.ts` chạy lại vì thanh công cụ có thêm hàng tab.
**Các quyết định cũ chạm đến, cần chủ dự án để ý khi duyệt build** (chủ dự án không duyệt thiết kế trước; ghi để biết, không phải để chờ): (1) tab nhanh là "lọc sẵn" mà 2026-11-22 chủ dự án đã bỏ ("bỏ cái lọc nhanh đi nhìn xấu lắm"), nhưng hoá đơn đã được thêm chip nhanh ở U-series và đề bài của R2 liệt kê "chip nhanh"; lần này dựng lại bằng tab gạch chân khác hẳn chip, **không số đếm** (giữ luật "không ghi N mục"); (2) "cách xem đã lưu" ở `table.md` từng "ngoài phạm vi", nay do đề bài thêm; (3) bánh răng cột vẫn ở hàng tiêu đề như `table.md` đã chốt, chỉ hết cột riêng; (4) `outline` xanh thành `secondary` ở các nút lọc (cùng câu hỏi với R1).

**Test**: A: tab chọn một giá trị và không sinh chip điều kiện; điều kiện chỉ hiện ở chỗ điều khiển giữ nó (không trùng); chip bật tắt `aria-pressed`; "Về mặc định" xoá đúng ba thứ (tab, công tắc, điều kiện) và không đụng ô tìm; bộ lọc đã lưu trùng URL thì có dấu tích; lọc ghi và đọc trên URL; `includeCancelled` (ẩn mặc định, chip bật hiện, test server cho từng loại chứng từ); popover `Esc` trả focus; ở 390 là ngăn dưới. B: đổi lọc về trang 1; `page=N` trả đúng dòng và đúng số dư chạy; con trỏ đã biết thì không gọi tìm con trỏ; `slice` lọc ở máy chủ và `sliceTotals` không đổi khi chọn khoảng; nhóm không bị cắt ngang, nhóm lớn lặp đầu nhóm kèm "(tiếp)"; cột tiền không cắt ở 768 và 390; bảng cân đối không có phân trang. C: chọn khách tự đọc; một nút chính tại một thời điểm; số đã chọn một chỗ. D: nút chính không xám, thanh đỏ khi thiếu.
**Kiểm trình duyệt** (mọi việc có giao diện): đăng nhập tài khoản kiểm (`/root/.config/erp2-e2e.env`, không in ra); mở từng màn ở 1440, 1024, 768 (cảm ứng), 390 (cảm ứng), sáng và tối, so với ảnh mockup cùng màn (`storage/ui-workflow/accounting-redo/mockup-r2/`). Trạng thái phải mở: lọc đang mở, có lọc đang áp, trống vì lọc, đang tải, ngăn dưới ở 390, chip Đã huỷ bật, bộ lọc đã lưu và hộp lưu, Sổ cái gộp theo tài khoản và trang 2, tuổi nợ chọn một khoảng và trang 2, tuổi nợ có nhóm lớn hơn `limit * 1,5`, đối trừ đã ghép, công nợ đầu kỳ thiếu dòng; tên khách dài ở 390; số 15 chữ số trong cột tiền; cỡ chạm ≥ 44px ở 390; `scrollWidth` bằng bề rộng ở mọi báo cáo 768 và 390. Không lưu dữ liệu thật ngoài bộ lọc đã lưu của tài khoản kiểm (xoá sau khi kiểm). Luồng Playwright: các luồng 1 đến 7 của mục này vào `tests/playwright/accounting-list-report-flows.test.ts`, chạy trong `flock`.

### Luật đề xuất cho `.agents/rules/components.md` (chưa sửa tệp ấy, chờ chủ dự án)

1. **Thứ bậc nút bốn tầng** (R1) áp cho danh sách và báo cáo; **tab, chip và nút là ba ngôn ngữ**: tab là chữ có gạch chân và chọn một giá trị; chip là ô nhạt (bật tắt có mắt, điều kiện có tên trường và ×); nút là ô đặc hay ô `secondary` với chữ động từ. Một thành phần không được vừa là chip vừa là nút (không dùng `Button` làm chip).
2. **Mỗi điều kiện chỉ hiện ở chỗ điều khiển đang giữ nó**; hàng "đang áp" chỉ liệt kê điều kiện không điều khiển nào giữ; nút "Lọc" không có số đếm.
3. **Một mô hình lọc** (`ListToolbar`): tìm, Lọc (Gợi ý, Hay dùng, Thêm N trường), chip điều kiện, tab nhanh, chip bật tắt, Về mặc định, Lưu bộ lọc, lọc ghi trên URL, đổi lọc về trang 1. Không tự vẽ khối lọc ở trang; không popover có "Xong" nếu mọi thay đổi đã áp ngay.
4. **Chứng từ đã huỷ ẩn mặc định và có chip "Đã huỷ" để hiện** ở danh sách và báo cáo chứng từ; chip không ghi số lượng.
5. **Đầu trang danh sách và báo cáo cao 40px**: tên, `?` giải nghĩa (báo cáo, công cụ), nút. **Không** mô tả dưới tiêu đề; breadcrumb không lặp tên trang.
6. **Báo cáo có đúng một dải số một hàng; bảng không lặp số của dải**; hàng báo cáo một dòng chữ mỗi ô, cắt `…` với `title`, cột tiền không cắt, ẩn cột theo bề rộng chỗ của bảng (không theo cửa sổ) và ở dưới 768 là thẻ; **không báo cáo nào cuộn ngang ở 768**.
7. **Báo cáo phân trang bằng số trang** (cỡ 50, 100, 200), trang ghi trên URL, máy chủ nhận `page`; không cắt ngang một nhóm (nhóm lớn hơn `limit * 1,5` thì lặp đầu nhóm kèm "(tiếp)"); bảng dạng cây không phân trang.
8. **Công cụ ghép (đối trừ)**: chọn đối tượng là lấy chứng từ; số đã chọn ở một chỗ; hai nút kế nhau, một nút chính tại một thời điểm; ô tiền có đơn vị trong ô.
9. **Popover**: gắn vào nút đã mở, `Esc` đóng và trả focus, một popover một lúc, không popover trong popover, dưới 768px là ngăn dưới có chân dính.

### Ghi chú ngoài phạm vi (để phiên khác dùng)

- **Vỏ (R3)**: breadcrumb bỏ mục cuối khi trang tự vẽ tên (luật chung 1); hiện nay ở 390 breadcrumb hai dòng "Kế toán / Sổ cái chi tiết" chiếm chỗ đầu trang, nên thành chữ "Kế toán" một dòng.
- **Trang chủ phân hệ**: thẻ báo cáo nên dẫn tới báo cáo **đã lọc sẵn** (đã có) và có thể dẫn tới một bộ lọc đã lưu của người xem; hỏi R3 nếu làm.
- **Màn chứng từ (R1)**: hộp "Lấy chứng từ còn nợ" tự lọc sau 300ms là cùng ngôn ngữ với đối trừ; khi R1 build `DocDialog`, hàng lọc của hộp nên dùng chip điều kiện chung thay cho hàng ô riêng.
- **Danh mục và Cài đặt**: các trang dùng `FoldingFilterBar` (Nhật ký) nên chuyển sang `ListToolbar` ở một lần riêng sau khi A ổn, vì bố cục khác (khoảng thời gian luôn trên hàng).
- Ảnh hiện trạng cho thấy cột bánh răng nằm ngoài cùng của bảng, rộng 36px và trống cả cột; đè nó lên ô cuối hàng tiêu đề trả lại 36px cho cột tiền ở 768 và 390.

## Làm lại 4 (2026-11-29): danh mục, trang chủ phân hệ, thanh bên

Chủ dự án gửi ảnh drawer Mặt hàng: bảy ô chọn kế toán xếp dọc, mỗi ô một hàng, nhãn nào cũng kèm "không bắt buộc", rồi nói "nhiều cái ux rất khó chịu ấy, kiểu cứ lướt xuống mãi mãi mãi ấy, chưa kể nhiều cái ui/ux cũng tệ nữa". Trước đó họ đã chê nút bấm, popup, thông tin trùng lặp và bộ lọc (đã xử lý ở "Làm lại 2" và "Làm lại 3"). Lần này làm phần còn lại của danh mục: **form tạo và drawer xem, sửa của mọi danh mục, danh sách danh mục và cây, trang chủ phân hệ, thanh bên, và các hộp dùng chung của danh mục**. Cách làm như ba lần trước: làm lại từ đầu, không chờ duyệt thiết kế, bố cục chọn theo mẫu đẹp nhất trong các tham khảo đã mở; ERPNext chỉ là nguồn trường và luật nghiệp vụ, nên **giữ đủ mọi ô** của từng danh mục, đúng bắt buộc, mặc định và điều kiện hiện; ô ít dùng được gom vào nhóm gập chứ không bỏ.

Mục này **dùng đúng các mẫu của "Làm lại 2"** (khung form, thứ bậc nút bốn tầng, dấu sao thay chữ "không bắt buộc", công tắc nằm trong ô lưới, luật mỗi thông tin chỉ hiện một lần, hộp chuẩn ba cỡ, nhóm gập có dòng tóm tắt, bảng sửa tại chỗ, thanh lưu dính đáy) **và của "Làm lại 3"** (mô hình lọc chung, tab nhanh gạch chân, chip khác nút, ẩn mặc định thứ đã huỷ). Chỗ nào danh mục cần khác thì ghi ngay tại chỗ kèm lý do. Danh mục là **một thiết kế qua component chung**, không có màn vẽ riêng cho từng danh mục: bảng "Từng danh mục" ở dưới cho thấy mỗi danh mục rơi vào đâu.

Mockup: [catalogs.html](mockups/accounting-redo/catalogs.html), một tệp tự đủ, token chép từ `compact.css` như hai mockup trước, nút **Sáng, tối** ở góc trái dưới. Tham số `?screen=item-view|item-edit|item-new|price-list|customer|items-list|accounts|home-acc|sidebars`; `&state=editing` (đang sửa), `fold` (nhóm gập mở), `error` (lỗi khi tạo), `filtered` (có điều kiện lọc), `select` (chọn nhiều), `search` (tìm trong cây), `delete` (hộp xoá); `&theme=dark`; `&shot` (ẩn nút Sáng, tối để chụp). Ảnh chụp ở `storage/ui-workflow/accounting-redo/mockup-r4/` (bốn bề rộng 1440, 1024, 768, 390, sáng và tối), ảnh hiện trạng mới chụp ở `storage/ui-workflow/accounting-redo/live-r4/`, ảnh tham khảo `refs/` tiền tố `r4-`; ảnh của phiên rà ở `/tmp/erp2-ux-audit/` (có thể bị dọn, số quan trọng đã chép ở [ux-audit-2026-11-28.md](ux-audit-2026-11-28.md)). Thư mục `storage/` bị ignore, không vào commit.

Phạm vi theo phiên rà [ux-audit-2026-11-28.md](ux-audit-2026-11-28.md): mọi lỗi nhãn **R4** (K18, K19, S3 đến S8, W2 đến W4, M2, M3, nhóm lỗi chung 1, 4, 8, 9, 11), **R3** (K1, K2, K3, S1, W1, M1, nhóm lỗi chung 7), và các lỗi danh sách danh mục mà tệp gắn R2 nhưng nằm ở `client/pages/catalogs/list-controls.tsx` và `list-page.tsx` (S2, K20, hộp chọn thẻ 16px, ba hàng điều khiển ở 390). Ngoài phạm vi: màn chứng từ (R1), báo cáo và đối trừ (R2), Cài đặt kế toán (đã làm lại). Mục này **thay phần bố cục** của `docs/design/catalogs.md` ("Giao diện": form, drawer, trang chủ phân hệ, menu phân hệ) và mục 1 "Cây tài khoản…" và mục 2 "Trình sửa dòng con dùng chung" ở phần "Mẫu" bên dưới; **giữ nguyên** luật nghiệp vụ của danh mục (điều kiện hiện `depends`, bắt buộc `mandatory`, đơn vị `units`, thừa hưởng `inherits`, khoá khi sửa `lockedOnEdit`, API, quyền).

### Hiện trạng đã chụp

Mở app thật ở `http://127.0.0.1:13100/main` bằng tài khoản kiểm, chỉ xem: mọi yêu cầu ghi bị chặn ở tầng mạng nên không lưu, xoá hay đổi gì (các lượt bấm "Ngừng dùng" và "Tạo nhóm hàng mới" bên dưới đều bị chặn và báo lỗi, chủ ý của lượt chụp). Số đo cũ lấy từ phiên rà; ảnh mới của lượt này nằm ở `live-r4/`.

**Thang độ dài hiện nay** (số màn, đo ở 1440 / 390, nguồn phiên rà): drawer Mặt hàng 2,12 / 3,32; form Mặt hàng 1,88 / 2,65; drawer Bảng giá 1,94 / **9,48**; drawer Khách hàng 1,72 / 2,74; form Khách hàng 1,72 / 2,37; drawer Nhà cung cấp 1,24 / 2,00; Nhóm hàng (form) 1,22 / 1,59; Điều khoản thanh toán (form) ≤1,3 / 1,24; danh sách Khách hàng 3,66 và Nhà cung cấp 3,68 ở 390; trang chủ Kế toán 1,55 / 2,78.

**Các điều mới thấy khi mở thật** (phiên rà đã ghi là chưa mở các hộp này):

1. **Drawer Mặt hàng vừa mở đã là một form đầy ô.** Không có chế độ xem: ảnh 1440 có ô ảnh 80px kèm câu "Chưa có ảnh. Thêm một ảnh ở khối Tệp đính kèm…", ô Mã chỉ-đọc xám kèm "Mã không đổi được sau khi đã cấp", "Được bán" và "Được mua" mỗi công tắc chiếm nửa hàng kèm chữ "Có", "Không" (hai chữ nói điều mà công tắc đã nói), "Giá bán chuẩn" và "Chiết khấu tối đa" mỗi ô nửa hàng, Kho mặc định một hàng, Mô tả và Ghi chú hai ô lớn trống, rồi bảy ô kế toán, rồi bảng Thuế theo mặt hàng 0 với `EmptyState` cao khoảng 180px.
2. **Hộp tạo Mặt hàng là hộp rộng 36rem, cao hơn màn.** Ảnh `live-r4/04-new-item.png`: cùng bảng ô với drawer nhưng trong hộp, "Mã không bắt buộc" đứng trước "Tên" (ô bắt buộc nhất lại là ô thứ hai), "Loại" là phân đoạn rộng nửa hàng, bảy ô kế toán dài tới tận cuối; thanh chân ghi "Thêm tiếp" (công tắc) cạnh "Huỷ Esc" và "Thêm mặt hàng Ctrl ↵".
3. **Ô chọn liên kết** (`live-r4/05-picker.png`): popover ô tìm "Gõ mã hoặc tên", danh sách 11 dòng, chân là dòng "+ Tạo nhóm hàng mới" rồi dòng "15 nhóm hàng" (một số đếm, trái luật "không ghi N mục" của `table.md`). Bấm "+ Tạo nhóm hàng mới" khi chưa gõ gì **tạo ngay** (lượt chụp bị chặn nên báo đỏ "Không thêm được. Thử lại." ngay trong popover, ảnh `08-quick-create.png`); hộp tạo nhanh `QuickCreateDialog` (hộp `md`, hai ô Mã và Tên) chỉ mở khi có chữ gõ sẵn, chưa chụp được ở lượt này (xem "Chưa kiểm").
4. **Menu ⋯ của drawer**: "Nhân bản", "Sao chép liên kết", **"Ngừng dùng"**, "Xoá" (ảnh `06-menu.png`). **"Ngừng dùng" chạy ngay, không hỏi** (lượt chụp bấm vào nên thấy ngay thông báo "Không đổi được trạng thái. Thử lại." do bị chặn); "Xoá" mới mở hộp xác nhận (`live-r4/11-delete-dialog.png`, xem mục hộp).
5. **Bảng giá: hai nút biểu tượng mỗi dòng** ("Xoá dòng N" và "Thao tác với dòng N", cộng ô chọn mặt hàng "Mặt hàng, dòng N") ở 28 dòng là 84 điều khiển; ở 390 mỗi dòng là một thẻ ba hàng (nhãn "Mặt hàng", ô, nhãn "Giá (VND)", ô). Hộp "Thêm nhiều mặt hàng…" (`10-price-items-dialog.png`): hộp rộng 36rem, ô tìm, danh sách ô tick (những dòng đã có hiện tick mờ và chữ "Đã có" bên phải), chân ghi "Chưa chọn mặt hàng nào" với "Huỷ Esc" và nút chính **"Thêm mặt hàng" xám khi chưa chọn** (trái luật "nút chính không bao giờ xám" của R1); ô biểu tượng ở đầu hộp là biểu tượng của mặt hàng chứ không của bảng giá.
6. **Danh sách Mặt hàng ở 1440**: hàng tiêu đề "Trạng" cắt chữ, chip "Đang…" cắt ("Đang" rồi dấu), bảng có nút cuộn ngang ở mép phải (hai mũi tên ‹ ›), dù cột Tên còn dư chỗ. Mỗi dòng đều có chip "Đang dùng" (100% dòng cùng một nhãn).
7. **Trang chủ phân hệ** (`/tmp/erp2-ux-audit/accounting/accounting-home__list-tall__1440l.png`): 28 thẻ liên kết có mô tả (đúng bằng cột menu bên trái, ngay cạnh), số tiền ở 390 bị cắt, "Mới cập nhật" toàn "Đã huỷ" (K1, K2, K3).
8. **Thanh bên Kế toán**: 7 tiêu đề nhóm cộng 21 mục (với Trang chủ là 29 dòng, đều mở); năm nhóm có 1 đến 3 mục (Kỳ kế toán: 1, Sơ đồ tài khoản: 2, Điều khoản: 2, Thuế: 3, Ngân hàng: 3). Bán hàng: 3 tiêu đề, 7 mục (Chứng từ: 1). Kho: 2 tiêu đề, 4 mục. Mua hàng: 2 tiêu đề, 3 mục.

**Chưa kiểm** (nói rõ để phiên sau không tin là đã kiểm): hộp tạo nhanh khi có chữ gõ sẵn; hộp "Thao tác với dòng" của bảng giá (lượt chụp bấm vào nút nhưng chưa xem ảnh `12-row-menu.png` kịp, xem ghi chú ở cuối); mọi hộp ở 390; trạng thái lỗi khi lưu của drawer (dự đoán từ mã); thao tác kéo thả đổi cha của cây (`move-dialog.tsx`); dữ liệu rất dài (tên mặt hàng 80 chữ).

### Nguyên nhân gốc

Gom theo nguyên nhân, mỗi cái ghi nó nằm ở component nào và vì sao.

1. **`CatalogFields` xếp mọi thứ dọc và không có khái niệm "ô rộng mấy phần".** `client/pages/catalogs/fields.tsx` (khoảng dòng 495 đến 520): mỗi nhóm là một `FormSection` có tiêu đề, mỗi hàng là một ô hoặc đúng hai ô do `config.ts` ghép tay trong `rows` (`['standardPrice', 'maxDiscount']`). Ô chọn, công tắc, ngày, tiền, phần trăm đều chiếm trọn một phần hai hoặc cả hàng. Cấu hình không nói được "ô này chỉ cần một phần tư hàng", nên `config.ts` phải tự ghép, và đa số danh mục không ghép (ô chọn xếp dọc như ảnh chủ dự án gửi).
2. **Nhãn "không bắt buộc" là cách đánh dấu mặc định.** `client/components/overlay/field.tsx:90-94` (`FormField optional`) viết chữ cạnh nhãn của ô tuỳ chọn; `fields.tsx:452` bật nó cho mọi ô tuỳ chọn (trừ công tắc), `lines-editor.tsx:1044` bật nó cho mọi ô con. Danh mục có nhiều ô tuỳ chọn hơn ô bắt buộc nên chữ xuất hiện 12 đến 13 lần ở một màn. Chú thích của `FormField` nói: "Most fields are required, so the exception says so" (đúng với hộp nhận dạng của Users, sai với danh mục).
3. **Cả nhóm kế toán là một "dòng con duy nhất" nhưng vẽ như bảy ô lẻ.** `client/pages/catalogs/line-specs.tsx:302` (`ITEM_DEFAULTS_SPEC`, `single: true`, bảy `cells`) được `lines-editor.tsx` dựng thành bảy ô xếp dọc có tiêu đề "Mặc định kế toán"; `inherited.ts` đẩy chữ "Thừa hưởng từ công ty: …" vào chữ gợi ý của năm ô. Không có nhóm gập, không có tóm tắt, không có "chỉ hiện khi có giá trị".
4. **Drawer là form, không phải màn xem.** `client/pages/catalogs/record-drawer.tsx` (`InfoTab`) dùng lại đúng `CatalogFields` ở chế độ sửa cho cả người chỉ xem lẫn người sửa; chỉ khác `readOnly`. Vì vậy ô trống, ô khoá, chữ giải thích đều hiện ở chế độ xem. (Luật của "Làm lại 2": ô trống không hiện ở chế độ xem.)
5. **`LinesEditor` dùng một chế độ thẻ cho mọi dòng con.** `client/pages/catalogs/lines-editor.tsx` (1.720 dòng) chọn "bảng" hay "thẻ" theo `tableFrom` (640 với bảng giá, 880 với điều khoản và thuế, 520 với thuế mặt hàng). Dưới ngưỡng, **mỗi dòng là một thẻ có nhãn đầy đủ trên mỗi ô** (bảng giá: nhãn "Mặt hàng" và "Giá (VND)" lặp 28 lần, 60 ô). Không có phân trang (tìm kiếm chỉ có từ 10 dòng, `search: { from: 10 }`) nên 28 dòng thành 9,48 màn. Khối trống dùng `EmptyState` (`client/components/empty-state.tsx`) cao 180px kèm nút riêng.
6. **Hộp "sửa dòng" là `Dialog` tự động cho mọi dòng**, hai nút biểu tượng mỗi dòng (xoá, thao tác) cộng ô chọn; cùng nguyên nhân 6 của "Làm lại 2".
7. **Ô ngày tự lấy nhãn làm chữ gợi ý.** `client/components/date-picker.tsx:92` (`placeholder ?? label`): "Ngày bắt đầu" rồi lại "Ngày bắt đầu" trong ô.
8. **Trang chủ phân hệ dựng từ chính danh sách menu.** `client/pages/catalogs/home.tsx` (và `client/pages/accounting/home/index.tsx`) lặp qua `CATALOG_MODULES[].groups[].places[]` rồi vẽ mỗi mục một thẻ có mô tả `truncate`; không có gì mà menu không có. `stats.tsx` đặt số trong ô cố định chiều rộng nên số tiền lớn bị cắt.
9. **Thanh bên mỗi phân hệ là một danh sách phẳng các nhóm nhỏ.** `modules.ts` khai báo `groups` theo từng chủ đề (Kỳ kế toán, Sơ đồ tài khoản, Điều khoản…), mỗi nhóm thành một `SidebarGroupLabel` cố định mở; không nhóm nào gập. Vỏ đã hỗ trợ nhóm gập (`navigation-menu.tsx`: "nested groups are controlled Collapsible sub-menus") nhưng `modules.ts` không dùng.
10. **Thanh công cụ danh sách có quá nhiều thứ thường trực.** `list-page.tsx:748` vẽ mỗi `quickFilters` thành một ô chọn thường trực cạnh nút Lọc; `list-controls.tsx` vẽ hộp sắp xếp thường trực (`SortChoice`) và `StateChip` (chip trạng thái "Đang dùng" cho mọi dòng). Ở 390 ba hàng điều khiển xếp trước thẻ đầu; hộp chọn của thẻ 16px (`data-table.tsx:2457`).

### Tham khảo đã mở

Mở bằng trình duyệt không giao diện (Playwright), chụp vào `storage/ui-workflow/accounting-redo/refs/` tiền tố `r4-`. Chỉ ghi trang đã mở; phần lớn trang công khai không cho xem màn bản ghi thật mà chỉ cho ảnh minh hoạ, ghi từng trang cho được gì.

- **Linear Docs, Creating issues** (`r4-linear-issue`, `r4-linear-issue-full`): ảnh sản phẩm thật của hộp tạo issue: tiêu đề lớn, mô tả, **một hàng thuộc tính dạng ô chữ nhỏ ngay dưới mô tả** (Backlog, Medium, người, dự án, nhãn), chân hộp có công tắc "Create more" và nút chính "Create issue". Thanh bên trái: các nhóm "Planning", "Issues and cycles" có mục con thụt vào, mục cuối mờ dần (gập). **Lấy**: thuộc tính ngắn là ô chữ nhỏ trong một hàng, không phải ô nhập có nhãn riêng; công tắc "tạo tiếp" ở chân hộp (ta đã có "Thêm tiếp"); thanh bên gom bằng nhóm có tiêu đề nhỏ và mục con thụt, ít tiêu đề. **Không lấy**: nền tối tím, ô mô tả to là tâm của hộp.
- **Linear Docs, Insights** (`r4-linear-insights-full`): ảnh bảng điều khiển có bảng số dưới biểu đồ, panel bên phải chứa "Measure, Dimension, Segment" là các ô chọn xếp thành khối nhỏ cùng bề rộng, công tắc nằm cạnh nhãn của chính nó. **Lấy**: khối tuỳ chọn là lưới nhãn trái, điều khiển phải, công tắc cạnh chữ; số liệu đầu trang là con số lớn, chữ nhãn nhỏ. **Không lấy**: biểu đồ cột (không có dữ liệu để vẽ).
- **Airtable, Interface Designer** (`r4-airtable-full`, `r4-airtable-records`): ảnh trang ghi nhận một bản ghi: **dải thuộc tính một hàng nhãn nhỏ trên giá trị dưới** (Type, Owner, Status, Approved by) ở đầu, tài sản bên trái, **bình luận ở cột phải**, ô nhãn trạng thái màu tươi riêng; bảng lưới bên cạnh với cột trạng thái dạng nhãn viên. **Lấy**: bản ghi xem là dải `dl` nhãn trên giá trị dưới, trạng thái là nhãn màu, bình luận cạnh chứ không dưới; ta đã dùng cho `RecordPage`. **Không lấy**: ảnh to chiếm nửa màn.
- **HubSpot, Free CRM** (`r4-hubspot-crm`): thẻ liên hệ có hàng nút hành động (Note, Email, Call, Task, Meeting) dưới tên, **menu ⋯ chia nhóm** ("Follow", "View all properties", "View property history", "View association history", "Summarize with AI", "Search in Google", "Opt out", "Export contact data"). **Lấy**: hàng việc thường làm gồm các ô có biểu tượng và chữ động từ, ngay dưới tên bản ghi, cho trang chủ phân hệ; menu ⋯ có nhóm. **Không lấy**: nền xanh đen.
- **Stripe Docs, Manage products and prices** (`r4-stripe-products`): trang chữ (không ảnh giao diện): **mục "Archive a product" tách khỏi "Delete a product"**, chỉ cho xoá khi chưa dùng, archive khi đã có giao dịch. **Lấy**: luật nghiệp vụ cho hộp xoá: danh mục đang dùng thì việc đúng là "Ngừng dùng", xoá hẳn chỉ khi chưa dùng. **Không lấy** gì về hình.
- **Vercel Docs, Projects overview** (`r4-vercel-dashboard`): trang chữ, ba ảnh minh hoạ nhỏ về trang tổng quan dự án; chỉ cho thấy một trang chủ gồm số, danh sách "gần đây" và "việc cần làm". **Lấy** ý "dự án đã mở gần đây" cho dải "Bạn mở gần đây". Không có chi tiết hình.
- **Shopify Help, Adding and updating products** (`r4-shopify-products`, `r4-shopify-products-full`): trang trợ giúp có video, không có ảnh giao diện sản phẩm ở đoạn đầu (ảnh chụp chỉ thấy video và đoạn chữ). Không lấy gì về hình; ghi lại để không ai mở lại.

Không mở được: **Attio** (`/platform/crm` trả 404), **Notion databases** (404), **Odoo Inventory** (403 Forbidden), **Odoo 19 product form** (ảnh minh hoạ không có trên trang công khai). Hệ quả: bộ tham khảo có **hai nguồn có ảnh sản phẩm thật** (Linear hộp tạo issue và Insights, Airtable bản ghi), HubSpot cho menu ⋯ có nhóm, Stripe cho luật xoá, hai nguồn không cho gì về hình (Vercel, Shopify): đủ sáu trang mở được nhưng **thiếu một ảnh sản phẩm thật của trang bản ghi dạng thuộc tính** (Attio, Notion không mở được); phần "xem rồi sửa tại chỗ" dưới đây dựa trên thói quen của các trang bản ghi này và trên Làm lại 2, ghi rõ để không coi là đã so với ảnh.

### Thiết kế

#### Luật chung cho danh mục (kế thừa Làm lại 2 và 3, thêm các luật riêng)

Kế thừa nguyên văn, không đặt kiểu riêng: thứ bậc nút bốn tầng; dấu sao bắt buộc; công tắc trong ô lưới; mỗi thông tin chỉ hiện một lần; ô trống không hiện ở chế độ xem; hộp ba cỡ (`sm` 24rem, `md` 32rem, `lg` 44rem; điện thoại là tấm từ đáy); không hộp trên hộp; nhóm gập có dòng tóm tắt; thanh lưu dính đáy không nói "không có gì"; tab nhanh, chip bật tắt, chip điều kiện, hàng "đang áp"; "ẩn mặc định thứ đã huỷ". Thêm cho danh mục:

1. **Hai chế độ của một ngăn: xem rồi sửa.** Bấm một dòng mở ngăn ở **chế độ xem** (`RecordView`: lưới `dl` nhãn nhỏ trên giá trị dưới, chỉ ô có giá trị). Nút chính **Sửa** (`E`) ở đầu ngăn (từ dưới 640px: ở thanh dưới) đổi **cùng ngăn** sang chế độ sửa tại chỗ, con trỏ ở ô đầu; `Esc` hỏi nếu có sửa rồi về chế độ xem. Không đổi chiều ngăn (vẫn là lớp phủ, luật "ngăn mở rộng vẫn là lớp phủ" giữ). Lý do: ảnh chủ dự án gửi cho thấy mở ngăn là gặp ngay một form đầy ô; người chỉ muốn xem không phải cuộn qua 7 ô chọn. Người không có quyền sửa không thấy nút Sửa (luật cũ: nút người xem không có quyền thì không vẽ).
2. **Lưới bốn phần.** Mỗi ô khai bề rộng bằng phần của hàng bốn phần, theo bề rộng **của chỗ chứa** (container query của thân ngăn, không theo màn hình): từ 36rem bốn phần, dưới đó hai phần (ô `s1` một nửa, các ô còn lại cả hàng). Cấu hình `config.ts` **không phải ghép hàng tay nữa**: `rows` giữ làm **thứ tự đọc**, máy tự xếp theo bề rộng suy từ kiểu ô (bảng dưới); ô có thể ghi đè bằng `span: 1 | 2 | 3 | 4` khi cần.
3. **Dấu sao thay "không bắt buộc"** (Làm lại 2): `FormField` có `required`; hết chữ "không bắt buộc" ở mọi nơi. Chân form có một dòng chú thích nhỏ "* là bắt buộc" **chỉ khi** có ít nhất một ô dấu sao và form không phải form của Users, Roles (xem "Kế hoạch build", việc 1: `FormField` giữ prop `optional` cũ chạy được, chỉ thôi ghi chữ).
4. **Mã chỉ-đọc không là ô.** Mã đã cấp (`MH00071`) hiện ở dòng nhỏ đầu ngăn ("Mặt hàng MH00071"), không có ô khoá và câu "Mã không đổi được sau khi đã cấp" (nói trong `title` của dòng đầu ngăn). **Khi tạo mới, Mã là ô tuỳ chọn một phần có chữ gợi ý "Tự sinh"** (số hiệu tài khoản, trung tâm chi phí, nơi Mã là số tự nhập: ô bắt buộc dấu sao, đứng đầu hàng). **Tên đứng trước Mã** (ô bắt buộc nhất ở trên cùng, rộng ba phần).
5. **Công tắc là một ô lưới, nhãn nằm cạnh công tắc**, cao bằng ô nhập, chiếm một phần hoặc hai; không có hàng nhãn riêng, không chữ "Có/Không" (công tắc tự nói trạng thái).
6. **Phần "Mặc định kế toán", "Tạm giữ giao dịch", "Chiết khấu trả sớm"… là nhóm gập có dòng tóm tắt** (mẫu `DocFold` của Làm lại 2): gập sẵn, trừ khi có ô bắt buộc trống hoặc có lỗi (khi đó tự mở). Dòng tóm tắt bên phải khi gập: "Doanh thu 511, Chi phí 6417, 2 trung tâm chi phí" (chỉ các ô có giá trị, tối đa ba mục và "+N"), hoặc "Dùng mặc định công ty" khi không ô nào có giá trị. **Chế độ xem không có nhóm gập**: nhóm có nội dung thì hiện tiêu đề và `dl` mở sẵn, nhóm không có thì không hiện; dưới nhóm một dòng "3 ô để trống, dùng mặc định của công ty".
7. **Ô thừa hưởng từ công ty không còn nguyên câu làm chữ gợi ý.** Chữ gợi ý ngắn "Mặc định công ty" (cùng một cụm cho cả nhóm), một dòng chú thích duy nhất "Ô để trống thì dùng mặc định của công ty." ở đầu nhóm, và giá trị cụ thể ("635 Chi phí tài chính") hiện **một lần, ở dòng phụ dưới ô khi con trỏ đang ở ô ấy** (`hint` hiện theo focus). Hết "Thừa hưởng từ công ty: …" ×5.
8. **Chip trạng thái "Đang dùng" không hiện ở dòng** (và không có cột Trạng thái mặc định): trạng thái mặc định không cần nhãn; chỉ **"Ngừng dùng"** có nhãn màu tươi riêng (`--status-paused`, hồng). Bản ghi ngừng dùng **ẩn mặc định** ở danh sách và có chip bật tắt **"Ngừng dùng"** (mắt gạch) như chip "Đã huỷ" của Làm lại 3; bật thì cột Trạng thái tự hiện.
9. **Ô ngày có chữ gợi ý ngắn "dd/mm/yyyy"**, không lặp nhãn (`date-picker.tsx:92` bỏ `placeholder ?? label`); hết "Ngày bắt đầu" hai lần.
10. **Không câu dẫn dưới tiêu đề nhóm**, không đoạn chữ giải thích dưới ô: giải nghĩa nằm ở dấu `i` của nhãn (rê hoặc chạm) và chữ phụ của ô khi nó quyết định ("Bán: khách còn nợ mình, ghi Phải thu 131").

#### Bề rộng ô theo kiểu trường (suy tự động, không khai tay)

| Kiểu ô | Bề rộng (trong 4) | Ghi chú |
| --- | --- | --- |
| Tên (`name`) | 3 khi tạo, 4 khi sửa (Mã đã ở đầu ngăn) | luôn là ô đầu |
| Mã (`code`) khi tạo | 1 | "Tự sinh" |
| Số hiệu (`accountNumber`, `costCenterNumber`) | 1 | trước Tên, Tên rộng 3 |
| Lựa chọn 2 đến 3 giá trị (Loại, Loại khách, Cá nhân hay Công ty) | 2, **ô phân đoạn** (`seg`), tự rộng bằng nội dung nếu hẹp | không còn ô chọn xổ xuống cho 2 giá trị |
| Lựa chọn nhiều giá trị | 2 | ô chọn |
| Liên kết danh mục (Nhóm hàng, Nhóm khách, Khu vực, tài khoản, kho) | 2, ngoại trừ Đơn vị tính, Khu vực (1) | `CatalogPicker`, số hiệu đậm màu gốc |
| Số, tiền, phần trăm, ngày, số ngày | 1, **tiền 2** | đơn vị `₫`, `%`, "ngày" nằm trong ô |
| Công tắc (có/không) | 1 hoặc 2 | cặp công tắc chung một hàng |
| Chữ ngắn (MST, điện thoại, email, người liên hệ) | 2 (MST, ĐT: 1 khi đủ chỗ) | `inputMode` đúng |
| Chữ dài (Mô tả, Địa chỉ, Ghi chú) | 4, ba dòng tự lớn, **tối đa 6 dòng rồi cuộn trong ô** | Ghi chú vào nhóm gập |

Hết "Giá bán chuẩn" nửa hàng và "Chiết khấu" nửa hàng: **ba ô số, đơn vị tính, giá, chiết khấu, nằm một hàng**.

#### Khung ngăn và form (một thành phần cho mọi danh mục)

```text
1440, drawer xem (ngăn 1010px; cột phải 280px từ ngăn 60rem)
┌ [tile] Mặt hàng MH00071                      [Sửa E] [⋯]  |  [<] [>] [⤢] [×] ┐
│        Đào tạo sử dụng phần mềm quản lý                                       │
│ [Thông tin] [Nhật ký]                                                         │
├──────────────────────────────────────────────────────────────┬───────────────┤
│ Loại      Nhóm hàng        Đơn vị tính   Giá bán chuẩn      │ Có trong bảng │
│ Dịch vụ   Dịch vụ tư vấn   Giờ           600.000 ₫          │ giá        2  │
│ Kho mặc định               Được bán                          │ Phụ trách  A  │
│ Kho trung tâm Hà Nội       [Được bán]                        │ Tệp đính kèm  │
│ Mặc định kế toán                                             │ Bình luận     │
│ TK doanh thu 511 …    TK chi phí 6417 …                      │               │
│ TTCP bán …            TTCP mua …                             │               │
│ 3 ô để trống, dùng mặc định của công ty.                     │               │
│ Thuế theo mặt hàng 1                                         │               │
│ Thuế GTGT 10%                                                │               │
└──────────────────────────────────────────────────────────────┴───────────────┘

1440, drawer sửa hoặc form mới (cùng khung, đổi thân)
│ Tên mặt hàng*  ......................................  Mã (Tự sinh)          │  ← khi tạo
│ Loại* [Hàng hoá|Dịch vụ]    Nhóm hàng* ........................               │
│ Đơn vị tính* ..  Giá bán chuẩn ..........₫   Chiết khấu tối đa ..%            │
│ Kho mặc định .........................  [Được bán]  [Được mua]               │
│ Mô tả ...........................................................             │
│ ▸ Mặc định kế toán        Doanh thu 511, Chi phí 6417, 2 trung tâm chi phí    │
│ ▸ Thuế theo mặt hàng                                      Thuế GTGT 10%       │
│ ▸ Ghi chú                                                          Chưa có    │
├───────────────────────────────────────────────────────────────────────────────┤
│ Đã sửa 2 ô, chưa lưu                        [Bỏ thay đổi Esc] [Lưu Ctrl S]    │

390 (chạm), cùng ngăn: một cột, ô một phần xếp cặp (Đơn vị tính cạnh Giá? không: cặp Giá, Chiết khấu),
  thanh dưới dính đáy; ở chế độ xem nút Sửa nằm ở thanh dưới, đầu ngăn chỉ có ⋯ và ×.
```

- **Đầu ngăn** (mẫu "Làm lại 2"): ô biểu tượng 36px màu theo phân hệ, dòng nhỏ "Mặt hàng MH00071", tên 20px (ở 390 tối đa hai dòng), **không** nhãn "Đang dùng"; nếu ngừng dùng: nhãn "Ngừng dùng" ngay sau tên. Bên phải ở xem: nút chính **Sửa**, ⋯ (Nhân bản, Sao chép liên kết, Ngừng dùng, ngăn cách, Xoá chữ đỏ), ngăn cách, trước, sau, mở rộng, đóng. Ở sửa và tạo: chỉ mở rộng và đóng.
- **Ảnh mặt hàng**: hết khối ảnh 80px kèm câu dẫn. Ô biểu tượng của đầu ngăn là ảnh mặt hàng khi có (36px); thêm ảnh ở thẻ "Tệp đính kèm" của cột phải như hiện nay (đã có); không có chữ "Chưa có ảnh…" ở thân.
- **Cột phải** (từ ngăn 60rem, dính khi cuộn): "Có trong bảng giá 2" (liên kết), "Người phụ trách", "Tệp đính kèm" và "Bình luận" là hai dòng gập một dòng ("Chưa có" và dấu +), hết hai khối to. Dưới 60rem: bốn dòng này nằm dưới thân.
- **Tab**: "Thông tin" và "Nhật ký" (luật chung của app: Nhật ký là tab riêng), không thêm tab.
- **Thanh lưu dưới** (`DocBar`): trái "Đã sửa N ô, chưa lưu" (khi chưa sửa: không có thanh; chế độ xem không có thanh, trừ thanh dưới có "Sửa" ở 390); phải "Bỏ thay đổi" (nhẹ, `Esc`) và nút chính **Lưu** (`Ctrl S`); ở form mới nút chính tách đôi: **Tạo mặt hàng** và mũi tên mở "Tạo và thêm tiếp" (thay công tắc "Thêm tiếp" hiện nay; giữ các ô `keepOnCreateMore` cho lần sau, chân trái ghi "Giữ ô Loại, Nhóm hàng, Đơn vị cho lần sau").
- **Form mới là ngăn, không là hộp.** Hộp tạo hiện nay (`createAs: 'dialog'` cho Mặt hàng, Nhóm hàng, Tài khoản, Trung tâm chi phí, Năm tài chính, Kho, Đơn vị tính, Ngân hàng, Hình thức thanh toán) và ngăn (`createAs: 'drawer'`) **gộp**: danh mục **ít hơn bảy ô và không có bảng con** (Đơn vị tính, Kho, Nhóm khách, Khu vực, Nhóm nhà cung cấp, Trung tâm chi phí, Ngân hàng, Hình thức thanh toán, Năm tài chính, Tài khoản, Nhóm hàng) mở **hộp `md`** (32rem, lưới hai cột, chân một hàng); mọi danh mục còn lại mở **ngăn**. `createAs` thành giá trị suy ra từ số ô, không khai tay (giữ cấu hình để ghi đè).
- **Lỗi khi tạo hoặc lưu** (mẫu Làm lại 2): dải đầu thân nền đỏ nhạt viền `--destructive`: "Chưa tạo được, 3 chỗ cần sửa" kèm liên kết tới từng ô; ô lỗi viền đỏ, câu lỗi một dòng dưới ô; thanh dưới "3 chỗ cần sửa trước khi tạo" màu `--destructive`; nhóm gập chứa ô lỗi tự mở. Mã trùng: câu lỗi dưới ô Mã, nút "Dùng mã kế tiếp" (nút nhẹ).
- **Đang sửa**: ô đã đổi viền `--primary`; chạm ra ngoài không mất sửa; rời trang có thay đổi chưa lưu hỏi một hộp `sm` (cơ chế `RouteLeaveBoundary` đã có).

#### Bảng con (dòng giá, thuế theo mặt hàng, tài khoản theo công ty, các dòng thuế, các dòng điều khoản)

Thay `LinesEditor` thẻ-cho-mọi-thứ bằng **ba kiểu theo bề rộng chỗ chứa**, cùng một mô tả cột (`LinesSpec` không đổi):

1. **Bảng sửa tại chỗ** (từ 640px): lưới cột cố định, đường kẻ cột mảnh, cột số căn phải không cắt, dòng 40px; **đầu phần một dòng** ("Dòng giá 28", ô tìm, nút phụ "Thêm nhiều mặt hàng" ở đầu phần, hết nút "Thêm mặt hàng" ở cuối gây nhầm); **hàng "Thêm mặt hàng" nằm trong bảng** (liên kết xanh, kèm gợi ý "Enter ở ô giá xuống dòng dưới" khi chuột). Dòng trống: bảng có đầu cột và đúng hàng "Thêm", **không `EmptyState` 180px**. Mỗi dòng **một nút ⋮** (hết hai nút xoá và thao tác): Mở rộng, Nhân dòng, Xoá (chữ đỏ, hoàn tác 8 giây ở thông báo nổi, không hộp hỏi).
2. **Danh sách dòng gọn** (dưới 640px, dành cho dòng có hai cột chính như bảng giá, thuế mặt hàng): mỗi dòng **52px** là tên bên trái (tối đa hai dòng, `…`), ô số bên phải (112 đến 128px, 44px khi chạm), **không nhãn lặp trên từng dòng**, nhãn cột một lần ở đầu bảng; ⋮ nằm cuối dòng chỉ khi chọn dòng (chạm vào tên). Bảng giá 28 dòng ở 390: 52px × 15 dòng một trang = 780px, cộng đầu phần và phân trang khoảng **1,6 màn** thay cho 9,48.
3. **Thẻ gọn** (dưới 640px, dòng nhiều cột như điều khoản thanh toán, dòng thuế): dòng một: ô chính (tên mẫu, loại tính) và ⋮; dòng hai: tối đa hai hoặc ba ô số cùng hàng; mọi ô còn lại vào **dải mở rộng tại chỗ** (mũi tên ⌄), một lúc một dải. Không thẻ ba hàng nhãn đầy đủ.
- **Phân trang số cho bảng dài** (từ 15 dòng): "Số dòng mỗi trang 15" (10 ở dưới 640px) và `‹ 1 2 3 ›` như `DataTable`; ô tìm trong bảng luôn có từ 10 dòng (`search.from` đã có); đổi tìm hoặc xoá về trang 1; **`Enter` ở ô giá xuống ô giá dòng kế, kể cả qua trang**; sửa một giá không mất khi chuyển trang (thay đổi giữ ở trạng thái của ngăn, thanh lưu báo "Đã sửa N giá").
- **Một bảng ở chế độ xem**: bảng chỉ đọc cùng lưới (không ô nhập), dòng 40px; dưới 640px là danh sách gọn không ⋮.
- **Bảng một dòng (`single`)** như "Mặc định kế toán", "Tài khoản phải thu", "Hạn mức công nợ" **không là bảng**: là các ô của một nhóm (gập hoặc lưới đầu), vì mỗi công ty một dòng và hiện chỉ có một công ty.
- **Hộp "Thêm nhiều mặt hàng"** (`PriceItemsDialog`): hộp `lg` theo chuẩn Làm lại 2: ô tìm, danh sách tick, dòng đã có ở cuối danh sách hoặc ẩn khi tìm ("Đã có" chỉ ở dòng đã có), **chân một hàng**: trái "Đã chọn 3 mặt hàng", phải "Huỷ" (nhẹ, `Esc`) và **nút chính "Thêm 3 mặt hàng"**; chưa chọn: nút chính vẫn sáng, bấm thì cuộn tới ô tìm và ghi "Chọn ít nhất một mặt hàng" (không nút xám). Đầu hộp dùng biểu tượng của bảng giá. Ở 390 là tấm từ đáy cao 92%, dòng 48px.

#### Từng danh mục

Số ô tính theo `config.ts` cộng bảng trường (không bỏ ô nào, mỗi ô có chỗ). Độ dài là số màn (844px ở 390, 900px ở 1440); **dấu `*` là số đo ở mockup, không dấu là ước tính theo cùng công thức** (mỗi hàng lưới 73px ở 1440 và 81px ở 390, nhóm gập 60px, phần đầu và thanh dưới cố định; công thức khớp mockup trong ±0,05 màn ở ba màn đo).

| Danh mục | Số ô | Nơi mở | Nhóm gập | Xem hoặc sửa (1440 / 390) | Tạo mới (1440 / 390) |
| --- | --- | --- | --- | --- | --- |
| Đơn vị tính | 3 | hộp md | 0 | 0.37 / 0.37 | 0.46 / 0.47 |
| Kho | 3 | hộp md | 0 | 0.38 / 0.39 | 0.47 / 0.49 |
| Khu vực | 4 | hộp md | 0 | 0.46 / 0.47 | 0.54 / 0.57 |
| Nhóm khách hàng | 6 | hộp md | 0 | 0.63 / 0.66 | 0.72 / 0.76 |
| Nhóm nhà cung cấp | 5 | hộp md | 0 | 0.54 / 0.57 | 0.63 / 0.66 |
| Nhóm hàng | 11 + bảng | ngăn | 2 | 0.69 / 0.87 | 0.69 / 0.97 |
| Mặt hàng | 19 | ngăn | 3 | 0.84* / 1.25* | 0.84* / 1.31* |
| Bảng giá | 2 + bảng (28 dòng, 12 dòng một trang) | ngăn | 0 | 1.00* / 1.40* | 1.00* / 1.40* |
| Khách hàng | 20 | ngăn | 2 | 0.77* / 1.20* | 0.79 / 1.29 |
| Nhà cung cấp | 14 | ngăn | 2 | 0.60 / 0.89 | 0.60 / 0.99 |
| Mẫu điều khoản thanh toán | 3 + bảng | ngăn | 0 | 0.64 / 0.82 | 0.64 / 0.92 |
| Điều khoản thanh toán | 12 | ngăn | 1 | 0.63 / 0.94 | 0.63 / 0.94 |
| Tài khoản kế toán | 8 | hộp md | 1 | 0.72 / 0.76 | 0.72 / 0.76 |
| Trung tâm chi phí | 4 | hộp md | 0 | 0.54 / 0.57 | 0.54 / 0.57 |
| Năm tài chính | 5 | hộp md | 0 | 0.54 / 0.57 | 0.63 / 0.66 |
| Ngân hàng | 4 | hộp md | 0 | 0.46 / 0.47 | 0.54 / 0.57 |
| Hình thức thanh toán | 3 | hộp md | 1 | 0.37 / 0.37 | 0.46 / 0.47 |
| Tài khoản ngân hàng | 12 | ngăn | 2 | 0.69 / 1.08 | 0.69 / 1.18 |
| Mẫu thuế bán hàng | 2 + bảng | ngăn | 0 | 0.64 / 0.82 | 0.64 / 0.92 |
| Mẫu thuế mua hàng | 2 + bảng | ngăn | 0 | 0.64 / 0.82 | 0.64 / 0.92 |
| Mẫu thuế theo mặt hàng | 3 + bảng | ngăn | 0 | 0.64 / 0.76 | 0.64 / 0.85 |

Ô theo từng nhóm của các danh mục dài (đủ mọi ô, đúng bắt buộc `*`):

- **Mặt hàng** (19 ô cộng bảng thuế): mở sẵn Tên\*, Mã (khi tạo), Loại\*, Nhóm hàng\*, Đơn vị tính\*, Giá bán chuẩn, Chiết khấu tối đa, Kho mặc định, Được bán, Được mua, Mô tả. Gập "Mặc định kế toán" (Tài khoản doanh thu, Tài khoản chi phí, Trung tâm chi phí khi bán, Trung tâm chi phí khi mua, Nhà cung cấp mặc định, Bảng giá mặc định, Tài khoản chiết khấu mặc định). Gập "Thuế theo mặt hàng" (bảng `ITEM_TAXES_SPEC`: Mẫu thuế, Có hiệu lực từ, Giá trị ròng từ, đến; hai ô sau trong dải mở rộng). Gập "Ghi chú".
- **Nhóm hàng** và **Nhóm khách hàng**, **Nhóm nhà cung cấp**, **Khu vực**: Tên\*, Mã, nhóm cha, Là nhóm (công tắc); Nhóm hàng thêm gập "Mặc định kế toán" cùng bảy ô và "Thuế theo mặt hàng"; Nhóm khách thêm Bảng giá mặc định, Điều khoản thanh toán (hai ô, mở sẵn vì chỉ hai); Nhóm nhà cung cấp thêm Điều khoản.
- **Bảng giá**: Tên\*, Mã; bảng "Dòng giá" (Mặt hàng, Giá). Cột phải: số dòng giá.
- **Khách hàng** (20 ô cộng bảng): mở sẵn Tên\*, Loại khách\*, Nhóm khách hàng\*, Khu vực, Mã số thuế, Điện thoại, Người liên hệ, Email, Địa chỉ. Gập "Công nợ và kế toán" (Hạn mức công nợ, Quá hạn tối đa, Tài khoản phải thu, Tài khoản nhận trước, Bảng giá mặc định, Điều khoản thanh toán). Gập "Tạm giữ giao dịch" (Tạm giữ giao dịch, Lý do, Ngày mở, Đóng băng; Lý do và Ngày mở chỉ hiện khi Tạm giữ bật, `showWhen`).
- **Nhà cung cấp** (14 ô cộng bảng): Tên\*, Loại, Nhóm\*, Mã số thuế, Điều khoản thanh toán mở sẵn; gập "Công nợ và kế toán" (Tài khoản phải trả, Tài khoản trả trước, Bảng giá mặc định); gập "Tạm giữ giao dịch" (Tạm giữ, Loại tạm giữ, Ngày mở, Đóng băng).
- **Điều khoản thanh toán** (12 ô): Tên\*, Mã, Tỷ lệ hoá đơn (%), Hình thức thanh toán, Tính hạn theo\*, Số ngày hoặc Số tháng (hiện theo `depends`), Mô tả; gập "Chiết khấu trả sớm" (Loại chiết khấu, Giá trị, Tính hiệu lực theo, Số ngày hiệu lực; bắt buộc Số ngày hiệu lực khi có chiết khấu, `mandatory`), dòng tóm tắt "Giảm 2% nếu trả trong 10 ngày".
- **Mẫu điều khoản thanh toán**: Tên\*, Mã, công tắc "Phân bổ theo điều khoản"; bảng điều khoản (Điều khoản, Tỷ lệ, Tính hạn theo, Số ngày; dải mở rộng: Hình thức, Mô tả, Chiết khấu, Hiệu lực), chân bảng "Tổng tỷ lệ 100%" xanh khi đủ, đỏ khi lệch (luật cũ giữ, `footer`).
- **Tài khoản kế toán** (8 ô): Số hiệu\*, Tên\*, Tài khoản cha, Là nhóm; Loại tài khoản (ô tìm trong danh sách có nhóm `searchChoices`), Thuế suất (hiện khi loại là Thuế và không phải nhóm); gập "Kiểm soát" (Đóng băng, Số dư phải là).
- **Trung tâm chi phí**: Số hiệu\*, Tên\*, cha, Là nhóm. **Năm tài chính**: Tên\*, Mã; Ngày bắt đầu\*, Ngày kết thúc\*, Năm ngắn (ngày và năm ngắn khoá khi sửa, `lockedOnEdit`, ô khoá hiện dạng nét đứt như ô ngày hạch toán khoá).
- **Ngân hàng**: Tên\*, Mã, SWIFT, Website. **Hình thức thanh toán**: Tên\*, Mã, Loại; bảng một dòng "Tài khoản mặc định theo công ty" thành nhóm gập.
- **Tài khoản ngân hàng** (12 ô): Tên\*, Mã, Ngân hàng\*, Số tài khoản, công tắc "Là tài khoản của công ty" kèm Tài khoản sổ cái (hiện và bắt buộc khi bật, `showWhen`), công tắc Mặc định, Thẻ tín dụng; gập "Chủ tài khoản" (Loại đối tượng, Đối tượng); gập "Số quốc tế" (IBAN, Mã chi nhánh).
- **Mẫu thuế bán, mua, theo mặt hàng**: Tên\*, Mã, Mặc định (mẫu bán, mua) hoặc Loại VAT (mẫu mặt hàng); bảng dòng thuế (Loại tính\*, Tài khoản\*, Thuế suất, Số tiền; dải mở rộng: Mô tả, Trung tâm chi phí, Danh mục thuế, Đã gồm trong giá, Đã gồm trong số đã trả, và ở mẫu mua thêm Loại, Cộng hay trừ; **ô khoá theo `readOnly`** hiện nét đứt kèm lý do ở `title`: "Số tiền tính tay chỉ khi Loại tính là Thực tế").

#### Danh sách danh mục (theo Làm lại 3, qua `ListToolbar`)

- **Một thanh công cụ**: ô tìm 240px (`/`), nút phụ **Lọc** (`F`), nút nhẹ **Bộ lọc đã lưu**; phải: **Xuất Excel** (phụ). Nút chính **Thêm mặt hàng** (`N`) ở đầu trang (40px: ô biểu tượng, tên, nút). **Hết hộp sắp xếp thường trực** (sắp xếp bằng bấm tiêu đề cột, đã có; ở 390 trong menu ⋯). **Hết các ô chọn thường trực `quickFilters`** (Nhóm khách hàng, Khu vực, Ngân hàng…): thành trường "Hay dùng" ở đầu popover Lọc (`common`), và khi đã chọn thành chip điều kiện (Làm lại 3).
- **Tab nhanh khi danh mục có một trường người ta đọc theo**: Mặt hàng "Tất cả, Hàng hoá, Dịch vụ" (`itemType`), Khách hàng "Tất cả, Công ty, Cá nhân" (`customerType`), Nhà cung cấp tương tự, Tài khoản ngân hàng "Tất cả, Của công ty, Của đối tác"; các danh mục khác không có hàng tab (không thêm tab cho đủ bộ). Không số đếm.
- **Chip "Ngừng dùng"** (xem luật 8), ở cuối hàng tab (hoặc cuối thanh công cụ khi không có tab).
- **Bảng không cuộn ngang ở 1440 và 1024**: cột mặc định của Mặt hàng là Mã, Tên (co giãn, `truncate`), Nhóm hàng, ĐVT, Loại, Giá bán chuẩn (`keep`), Người phụ trách, Cập nhật: **8 cột, không cột Trạng thái** (chip xem luật 8); ở 1024 ẩn Cập nhật rồi Người phụ trách rồi Nhóm (thứ tự `keep` đã có, "Cột ưu tiên" của `table.md`); ở 768 còn Mã, Tên, Giá. Cột Tên co giãn và **cột còn lại đo theo nội dung** (`fitWidth` của `DataTable`, việc của R2 build A), nên "Trạng" và "Đang…" không còn bị cắt vì cột đó không còn. Cột số (Giá) không bao giờ cắt.
- **Ở 390**: thẻ; đầu trang 40px; hàng tab (44px cuộn ngang, nếu có); **một hàng công cụ**: ô tìm (co giãn), nút Lọc (biểu tượng 44px), nút ⋯ (Xuất Excel, Sắp xếp, Chọn nhiều); hàng chip điều kiện chỉ khi có. Trước thẻ đầu: 48 + 40 + 44 + 52 = khoảng 184px ở 390 (hiện nay ≈ 240px chỉ riêng ba hàng điều khiển cộng đầu trang). **Hết "Chọn tất cả" thường trực**: "Chọn nhiều" trong ⋯ vào chế độ chọn, thanh công cụ đổi thành "Đã chọn 2", "Thao tác ⌄", "Bỏ chọn"; **ô chọn chỉ hiện ở chế độ chọn, vùng chạm 44×44** quanh ô vẽ 20px, đặt ở góc trái thẻ (hết 44 điều khiển dưới 44px). Thẻ ba dòng: số hiệu đậm và số tiền bên phải; tên (hai dòng); nhóm, đơn vị, nhãn loại cách nhau bằng khoảng trắng (không "·").
- **Trống** (Làm lại 3): nêu điều kiện và nút phụ "Bỏ điều kiện …"; danh mục vừa tạo chưa có dòng nào: một câu và nút chính "Thêm mặt hàng đầu tiên" (không biểu tượng to).

#### Cây tài khoản và cây danh mục (Cây | Bảng)

- **Cùng thanh công cụ và chip của danh sách**; **Cây | Bảng** là **ô phân đoạn** (`seg`) ở bên phải thanh công cụ (biểu tượng và chữ), lựa chọn nhớ theo người (đã có); "Mở hết" và "Gập hết" là hai nút biểu tượng có tên (`aria-label`, chữ từ 1024px).
- **Hàng gốc năm loại** (`rootChips`): chip bật tắt (nền `--muted`, bật thì `--accent`) cho Tài sản, Nợ phải trả, Vốn, Doanh thu, Chi phí; một hàng cuộn ngang ở 390.
- **Hàng cây 36px** (44px khi chạm): mũi tên mở, số hiệu đậm theo màu gốc (`--tone-*`, năm gốc đã có), tên (`truncate`); **cột "Loại tài khoản"** hiện loại ("Tiền mặt", "Ngân hàng"…), **nhóm hiện "Nhóm" nhạt thay vì để trống**; hết chip "Đang dùng" ở mọi dòng. Cuối dòng một nút ⋯ (Thêm tài khoản con, Di chuyển, Ngừng dùng, Xoá), hiện khi rê chuột, **luôn hiện khi chạm**; bấm hàng mở ngăn xem. Ở dưới 768px ẩn cột loại.
- **Tìm trong cây**: gõ "5111" thì cây **tự mở các nhánh chứa dòng khớp, ẩn nhánh không khớp** (giữ cha để thấy vị trí), chữ khớp tô `mark`; `Enter` chọn dòng khớp đầu, `↓` đi dòng sau; xoá chữ thì cây về trạng thái mở trước đó. Tìm theo số hiệu hoặc tên không dấu.
- Bảng (chế độ Bảng): như danh sách, cột Số hiệu, Tên, Tài khoản cha, Gốc, Loại, Nhóm.
- Di chuyển (kéo thả hoặc "Di chuyển…" trong ⋯): hộp `sm` chọn cha mới (`move-dialog.tsx` đã có); chưa kiểm hiện trạng.

#### Hộp dùng chung của danh mục

| Hộp | Hiện nay (mở thật, `live-r4/`) | Thiết kế |
| --- | --- | --- |
| **Xoá** (`DeleteDialog`, `DangerDialog`) | mở từ ⋯ → "Xoá": tiêu đề là tên, dòng nhỏ "Xoá mặt hàng", hai thẻ lựa chọn "Ngừng dùng" và "Xoá hẳn" kèm mô tả, khối đỏ liệt kê nơi đang dùng khi bị khoá (`catalogs.delete.inUse`, `usage`) | hộp **`sm`**. Đầu: dòng nhỏ "Xoá mặt hàng MH00068", tên. Thân: **đang dùng**: dải đỏ nhạt một câu "Đang dùng ở **3 hoá đơn bán** và **2 bảng giá**, nên chưa xoá hẳn được." (hai cụm là liên kết mở danh sách đã lọc) và một dòng "Ngừng dùng thì mặt hàng ẩn khỏi ô chọn mới, hoá đơn cũ giữ nguyên."; chân: "Huỷ" (nhẹ, `Esc`) và nút chính **Ngừng dùng** (`Enter`); **không có nút "Xoá hẳn"** (không nút chết). **Chưa dùng**: thân một câu "Xoá hẳn không khôi phục được."; chân "Huỷ", nút chính **Xoá** (`destructive`), liên kết nhẹ "Ngừng dùng thay vì xoá". Luật Stripe: đang dùng thì chỉ có ngừng dùng |
| **Ngừng dùng** (menu ⋯) | chạy ngay, không hỏi, báo lỗi nếu hỏng | giữ chạy ngay (hoàn tác được) nhưng **kèm thông báo nổi 8 giây "Đã ngừng dùng MH00068, Hoàn tác"**; chỉ chạy qua hộp khi đang được dùng ở bản ghi chưa xong (hộp xoá ở trên) |
| **Tạo nhanh** (`QuickCreateDialog`, mở từ ô chọn) | ở chân popover "+ Tạo nhóm hàng mới"; bấm khi chưa gõ chữ tạo ngay, lỗi hiện đỏ trong popover | popover ô chọn: chân "+ Tạo "{chữ đã gõ}"" **chỉ khi đã gõ**, bấm thì mở **hộp `md`** (Tên\* đã điền sẵn bằng chữ gõ, Mã tuỳ chọn, các ô bắt buộc còn lại của danh mục đó), chân "Huỷ" và **Tạo và chọn**; xong hộp đóng và giá trị đã nằm trong ô. Hết số đếm "15 nhóm hàng" ở chân popover (luật "không ghi N mục"). Không hộp mở hộp: hộp tạo nhanh mở trên ngăn hoặc hộp tạo, là lớp thứ hai nhưng chỉ một hộp trên ngăn **thay** popover; nếu ô chọn nằm trong hộp tạo (không phải ngăn) thì popover mở thay vì hộp, tạo nhanh chỉ tạo tên (bắt buộc duy nhất) |
| **Chọn liên kết** (`LinkPicker`, `CatalogPicker`) | popover ô tìm "Gõ mã hoặc tên", 11 dòng, chân hai dòng | popover gắn vào ô, ô tìm đứng đầu, dòng 36px (44px khi chạm, tấm từ đáy ở dưới 640px có ô tìm cố định), số hiệu đậm màu gốc rồi tên; dòng "Mặc định công ty" ở đầu nhóm kế toán khi ô thừa hưởng; gõ không dấu vẫn khớp |
| **Thêm nhiều mặt hàng** | hộp rộng, nút chính xám khi chưa chọn, đầu hộp sai biểu tượng | xem mục "Bảng con" |
| **Sửa dòng** ("Thao tác với dòng N") | `Dialog` (hộp) cho từng dòng; hai nút biểu tượng mỗi dòng | **mở rộng tại chỗ** (dải dưới dòng), không hộp; một nút ⋮ mỗi dòng |
| **Rời ngăn khi chưa lưu** | `RouteLeaveBoundary` | hộp `sm`: "Bỏ 2 thay đổi chưa lưu?" "Ở lại" (nhẹ, `Esc`), nút chính **Lưu và rời** (khi hợp lệ) hoặc **Bỏ thay đổi** (`destructive`) |
| **Đổi người phụ trách** | `OwnerChangeDialog` | giữ (hộp `sm`, Chọn người, Đổi), chỉ chỉnh chân một hàng theo chuẩn |

#### Trang chủ phân hệ (Kế toán, Bán hàng, Kho, Mua hàng)

Trang chủ phân hệ **không liệt kê mục của menu** (menu đã ngay bên trái). Mỗi trang gồm các phần sau, dùng chung component `ModuleHome` (một bố cục, mỗi phân hệ khai nội dung):

1. **Đầu trang 40px**: ô biểu tượng màu phân hệ, tên, và bên phải nút phụ "Tìm màn hình, chứng từ" `Ctrl K` (mở bảng lệnh có sẵn `command-palette.tsx`; ở 390 chỉ biểu tượng).
2. **Dải bốn số** (như `stat` hiện nay nhưng **không bao giờ cắt**: ô cao tự do, số `tabular-nums` không xuống dòng, cỡ 22px, 19px ở 390, hai cột ở dưới 768px): Kế toán: Phải thu, Phải trả, Tiền và ngân hàng, Hoá đơn bán quá hạn (kèm số tiền dòng phụ). Bán hàng: Doanh số tháng này, Phải thu, Hoá đơn bán quá hạn, Hoá đơn nháp. Mua hàng: Phải trả, Hoá đơn mua đến hạn 7 ngày, Hoá đơn mua nháp, Nhà cung cấp mới tháng này. Kho: Mặt hàng (hàng hoá và dịch vụ dòng phụ), Kho, Mặt hàng chưa có giá bán, Mới tháng này.
3. **Việc thường làm** (lưới 3 cột ở 1440, 2 cột ở 390): sáu ô có biểu tượng màu và chữ động từ, **một bấm là vào việc** (mở thẳng form mới hoặc màn): Kế toán: Lập hoá đơn bán (`N`), Thu tiền, Chi tiền, Lập phiếu kế toán, Đối trừ công nợ, Sổ cái chi tiết. Bán hàng: Lập hoá đơn bán, Thêm mặt hàng, Thêm khách hàng, Thêm bảng giá, Bảng giá, Tuổi nợ phải thu. Mua hàng: Lập hoá đơn mua, Thêm nhà cung cấp, Chi tiền, Tuổi nợ phải trả. Kho: Thêm mặt hàng, Thêm kho, Thêm đơn vị tính. Việc nào người xem không có quyền thì không vẽ (luật hiện có).
4. **Cần chú ý** (danh sách một dòng mỗi việc, 48px): số nhỏ có màu, chữ, số tiền (nếu có), mũi tên; **mỗi dòng dẫn tới danh sách đã lọc sẵn** (`?tab=overdue`, `?tab=unallocated`, `?tab=draft`): Kế toán: Hoá đơn bán quá hạn (số tiền), Thanh toán chưa phân bổ hết, Phiếu nháp chưa duyệt, Hoá đơn mua đến hạn trong 7 ngày (số tiền). Chỉ hiện việc có số khác 0; không có việc nào thì cả phần ghi một câu "Không có việc cần chú ý" (không khối trống to). Nguồn số: các điểm đếm đã có của `home.tsx` (`countPath`) cộng các điểm đếm có lọc của danh sách chứng từ (xem "Kế hoạch build", chỗ phải xác nhận).
5. **Mới cập nhật** (5 dòng, **không có chứng từ đã huỷ**, K3): số chứng từ đậm, thời điểm tương đối, **một** nhãn trạng thái (Nháp, Đã duyệt, hoặc nhãn thanh toán), bấm mở ngăn.
6. **Bạn mở gần đây** (một dải chip bốn đến sáu màn của phân hệ này, lưu theo người ở trình duyệt, chỉ trong phân hệ): vào danh mục hay báo cáo mình hay dùng mà không cuộn menu. Là chip liên kết (nền `--muted`), không phải nút. Người mới chưa có thì phần không hiện.

Hết: 28 thẻ liên kết, mô tả dài, ô "Tìm báo cáo". Dài: Kế toán **0,79 màn ở 1440 và 1,49 ở 390** (hiện nay 1,55 và 2,78). Nội dung nặng chỉ đến từ số liệu thật nên **mọi phần tự ẩn khi không có số** (Kho: không "Cần chú ý" khi mọi số bằng 0).

#### Thanh bên (menu phân hệ)

Quy tắc: **một phân hệ có chứng từ thì có đúng các nhóm "Chứng từ", "Báo cáo" (nếu có) và "Danh mục"; phân hệ chỉ có danh mục (Kho) là một danh sách phẳng không tiêu đề; mọi nhóm trừ "Chứng từ" gập được và nhớ trạng thái; nhóm chứa trang đang mở tự mở; không bao giờ một tiêu đề cho một mục lẻ ngoài "Chứng từ"**. Vỏ đã có nhóm gập (`NavigationMenu`: nhóm lồng là `Collapsible`) nên **không đổi vỏ**, chỉ đổi cách `modules.ts` khai nhóm (`groups`) và cách các tuyến chứng từ, báo cáo khai `navigation` (xem kế hoạch).

| Phân hệ | Hiện nay | Sau khi làm lại (mở lúc đầu) |
| --- | --- | --- |
| Kế toán | Trang chủ; Chứng từ (4); Báo cáo (6); Sơ đồ tài khoản (2); Kỳ kế toán (1); Điều khoản thanh toán (2); Ngân hàng và thanh toán (3); Thuế (3): **7 tiêu đề, 21 mục, 29 dòng** | Trang chủ; **Chứng từ** (4 mục, mở); **Báo cáo** (6, gập); **Danh mục** (11, gập; thứ tự: Tài khoản kế toán, Trung tâm chi phí, Năm tài chính, Mẫu điều khoản, Điều khoản, Ngân hàng, Tài khoản ngân hàng, Hình thức thanh toán, ba mẫu thuế): **3 tiêu đề, 8 dòng thấy lúc đầu** (Trang chủ, tiêu đề Chứng từ và bốn mục, hai tiêu đề gập) thay cho 29 |
| Bán hàng | Trang chủ; Chứng từ (1); Hàng hoá và giá (3); Khách hàng (3): **3 tiêu đề, 7 mục** | Trang chủ; Chứng từ (1: Hoá đơn bán); **Danh mục** (6, mở: Mặt hàng, Nhóm hàng, Bảng giá, Khách hàng, Nhóm khách hàng, Khu vực) |
| Kho | Trang chủ; Hàng hoá (2); Thiết lập (2) | Trang chủ; **danh sách phẳng không tiêu đề** (4: Mặt hàng, Nhóm hàng, Kho, Đơn vị tính) |
| Mua hàng | Trang chủ; Chứng từ (1); Nhà cung cấp (2) | Trang chủ; Chứng từ (1: Hoá đơn mua); **Danh mục** (2: Nhà cung cấp, Nhóm nhà cung cấp) |

- Tiêu đề nhóm gập hiện **một dòng tóm tắt ở bên phải khi gập** ("6 báo cáo") nhỏ, để thấy bên trong có gì mà không mở; bấm cả dòng để gập hoặc mở; đã gập thì nhớ.
- Hết mô tả, hết nhãn dài xuống hai dòng; "Mẫu điều khoản thanh toán" và "Mẫu thuế theo mặt hàng" xuống dòng thì giữ như vỏ đã định ("nhãn xuống dòng chứ không cắt").
- **Mặt hàng ở cả Bán hàng và Kho**: giữ (hai mục cùng một danh sách, quyết định cũ của `catalogs.md`); mục nào đang mở thì mục ấy sáng ở phân hệ của nó.
- **Điện thoại (dưới 768px)**: tầng hai của tờ điều hướng (`phone-navigation.tsx`) dùng cùng nhóm gập; hàng 44px; nhóm "Danh mục" gập sẵn ở Kế toán.
- Không thêm mục thanh bên cho phần quản trị (luật chủ dự án): thiết kế không đụng System settings.

#### Trước và sau: năm màn dài nhất

Số màn (844px ở 390, 900px ở 1440). "Trước" là số đo của phiên rà (cột ghi nguồn), "sau" là số đo ở mockup (nhóm gập đang gập, ba mặt hàng đầu của bảng giá phân trang 12 dòng một trang).

| Màn | Trước 1440 | Sau 1440 | Trước 390 | Sau 390 |
| --- | --- | --- | --- | --- |
| Drawer Bảng giá (28 dòng giá) | 1,94 | 1,00 | **9,48** | **1,40** |
| Drawer Mặt hàng (sửa) | 2,12 | 0,84 | 3,32 | 1,25 |
| Trang chủ Kế toán | 1,55 | 0,79 | 2,78 | 1,49 |
| Drawer Khách hàng (sửa) | 1,72 | 0,77 | 2,74 | 1,20 |
| Form tạo Mặt hàng | 1,88 | 0,84 | 2,65 | 1,31 |

Mọi số "sau" đã đo trong mockup `catalogs.html` bằng chiều cao tự nhiên của thân drawer (không phải chiều cao khung nhìn). Mở nhóm gập thì dài thêm đúng số hàng của nhóm (ảnh `item-edit-fold` và `item-new-fold` cho thấy trạng thái mở).

### Luồng thao tác

Năm luồng, từng bước. **Phím** ghi ở chỗ có; mọi bước làm được bằng chạm ở 390.

**1. Tạo mặt hàng có mặc định kế toán, chỉ bằng bàn phím** (1440, ảnh `item-new__1440l`)

1. Ở danh sách Mặt hàng bấm `N` (hoặc nút chính "Thêm mặt hàng"). Ngăn mở bên phải, con trỏ nằm sẵn ở ô **Tên\*** (không phải ô Mã: mã tự cấp, hiện nhạt "Tự cấp khi lưu" ở dải đầu).
2. Gõ "Bàn phím cơ Keychron K2". Bấm `Tab`: sang **Loại\***, ô phân đoạn Hàng hoá | Dịch vụ; `←` `→` đổi, đã chọn sẵn Hàng hoá.
3. `Tab`: **Nhóm hàng\***. Gõ "phu", danh sách thu còn "Phụ kiện"; `Enter` chọn. Ô kế `Tab` đúng ô **Đơn vị tính\***: gõ "cai" (không dấu) ra "Cái", `Enter`. Hai ô này đứng cùng một hàng ở 1440 (lưới 4 phần: Nhóm hàng chiếm 2, Đơn vị 1, Loại 1).
4. `Tab` qua Giá bán chuẩn (gõ `2.150.000`, tự chèn dấu chấm), Chiết khấu tối đa (bỏ qua), Kho mặc định, hai công tắc **Được bán** và **Được mua** (đã bật sẵn; `Space` đổi).
5. `Tab` tới dòng gập **Mặc định kế toán** (tóm tắt bên phải: "Thừa hưởng từ công ty"): `Enter` hoặc `→` mở. Bảy ô hiện thành **lưới 2 hàng** (4 + 3 ô), ô trống ghi chữ gợi ý "Công ty: 511" chứ không phải ô trống trơn. `Tab` đến Tài khoản doanh thu, gõ "5111", `Enter` chọn. Ô nào để trống nghĩa là lấy mặc định công ty; không ô nào là bắt buộc nên không dấu sao.
6. `Ctrl Enter` lưu (khớp nút chính "Thêm mặt hàng" ở thanh dưới). Hợp lệ thì ngăn **chuyển sang chế độ xem của mặt hàng vừa tạo**, con trỏ ở tiêu đề; chưa hợp lệ thì thanh dưới ghi "Còn 1 ô bắt buộc: Nhóm hàng", con trỏ nhảy tới ô đó. Muốn nhập tiếp: công tắc "Thêm tiếp" ở chân (nhớ lựa chọn): lưu xong ngăn giữ Nhóm hàng, Loại, Đơn vị (`keepOnCreateMore`) và xoá Tên.
7. `Esc` khi đã gõ gì: hộp `sm` "Bỏ 3 thay đổi chưa lưu?": `Esc` lần hai là "Ở lại".

Số lần `Tab` tới khi lưu được: 9 (Tên, Loại, Nhóm, ĐVT, Giá, Chiết khấu, Kho, hai công tắc), cộng nhóm gập nếu cần.

**2. Sửa một giá trong bảng giá 28 dòng ở 390** (ảnh `price-list__390d`)

1. Danh sách Bảng giá, chạm dòng "Bảng giá bán lẻ": tấm drawer từ đáy cao 92%. Đầu: tên, biểu tượng bảng giá, nút ⋯; **dải bốn thông tin một hàng** (Mã, Số dòng giá "28", Cập nhật, Người phụ trách). Không còn ô trống.
2. Dưới dải: tiêu đề bảng "Dòng giá" cạnh ô tìm (co giãn) và nút biểu tượng "Thêm nhiều mặt hàng" (nhãn có tên cho trình đọc màn hình). Dòng là **dòng nén 52px, hai cột: mã và tên mặt hàng, giá bên phải** (một dòng chữ 14px, tên cắt ba chấm, giá không bao giờ cắt, không nhãn lặp lại). Một trang **12 dòng**, chân bảng ghi trang bằng số "1 2 3" (không cuộn vô tận), cả tấm khoảng **1,4 màn thay cho 9,48**.
3. Gõ "chuột" vào ô tìm: danh sách thu còn dòng khớp, số trang cập nhật. (Hoặc đi tới trang 2 bằng "2".)
4. Chạm giá của "Chuột không dây Logitech M331" (vùng chạm cả dòng, 52px). Dòng **mở rộng tại chỗ**: ô giá hiện thành ô nhập số 44px, bàn phím số mở (`inputMode="decimal"`), chữ cũ chọn sẵn.
5. Gõ `219000`. Thanh dưới dính đáy đổi: trái "Đã sửa 1 dòng", phải nút phụ "Bỏ thay đổi" và nút chính **Lưu**. Dòng vừa sửa có chấm màu nhẹ.
6. Chạm Lưu: thanh báo "Đã lưu bảng giá" (nổi 4 giây), dòng đóng lại, giá mới hiện. Chạm ngoài khi chưa lưu: hộp `sm` "Bỏ 1 thay đổi chưa lưu?" (Ở lại, **Lưu và rời**).
7. Xoá một dòng: vuốt hoặc ⋮ trên dòng, "Xoá dòng", **hoàn tác 8 giây ở thanh nổi** thay cho hộp xác nhận (xoá dòng chưa lưu chỉ ở trình duyệt).

**3. Tìm một tài khoản trong cây rồi sửa** (1024, ảnh `accounts__1024d`)

1. Menu Kế toán › Danh mục › Tài khoản kế toán. Trang mở ở chế độ **Cây** (nhớ theo người), năm gốc (Tài sản, Nợ phải trả, Vốn, Doanh thu, Chi phí) đang gập, hàng chip gốc ở trên.
2. Bấm `/`: con trỏ ở ô tìm. Gõ "5111". Cây **tự mở các nhánh chứa dòng khớp** (5 Doanh thu, 51 Doanh thu bán hàng, 511, 5111), ẩn nhánh không khớp, chữ khớp tô nền `mark`; dưới ô tìm ghi "1 tài khoản khớp".
3. `Enter` chọn dòng khớp đầu tiên (hoặc `↓` dòng khớp kế); dòng được chọn sáng, cuộn vào giữa. Chip "Loại" ở dòng cho biết đây là tài khoản chi tiết "Doanh thu".
4. `Enter` lần nữa (hoặc bấm dòng) mở **ngăn xem** (chế độ xem: Số hiệu, Tên, Tài khoản cha, Loại, Thuế suất; ô trống không hiện; nhóm "Kiểm soát" gập hiện "Không đóng băng"). Nút phụ **Sửa** (`E`) ở đầu ngăn.
5. Bấm `E`: ngăn sang chế độ sửa tại chỗ, con trỏ ở Tên; Số hiệu khoá nét đứt nếu đã có bút toán, ghi "Đã có 12 bút toán, không đổi được" ở `title` và dòng phụ. Sửa tên, `Ctrl Enter` lưu: ngăn về chế độ xem, dòng trong cây đổi ngay (không tải lại cả cây), cây giữ nguyên trạng thái mở và dòng đang chọn.
6. Xoá chữ ở ô tìm: cây về đúng trạng thái mở trước khi tìm. `Esc` đóng ngăn, con trỏ về dòng đã chọn.

**4. Từ trang chủ Kế toán tới một việc thường làm trong 1 đến 2 lần chạm** (390, ảnh `home-acc__390d`)

1. Chạm "Kế toán" ở thanh dưới hoặc tờ điều hướng: vào trang chủ phân hệ; không phải cuộn để thấy việc làm được (trước thẻ đầu là đầu trang 40px và dải bốn số hai hàng).
2. **Một chạm**: ô "Lập hoá đơn bán" ở "Việc thường làm" (hai cột, ô 56px): mở thẳng form hoá đơn mới (ngăn từ đáy). "Thu tiền" mở thẳng form thanh toán loại Thu. Việc không có quyền thì ô không vẽ.
3. **Một chạm** cho việc cần xử lý: dòng "Hoá đơn bán quá hạn 4, 41.217.000" ở "Cần chú ý" dẫn tới **danh sách hoá đơn bán đã lọc sẵn quá hạn** (có chip "Quá hạn" hiện sẵn, "Về mặc định" xoá).
4. **Hai chạm** cho danh mục hay dùng: chip "Tài khoản kế toán" ở "Bạn mở gần đây" (một chạm); danh mục chưa từng mở: nút tìm ở đầu trang (`Ctrl K`), gõ tên, chạm kết quả (hai chạm); hoặc chạm biểu tượng menu rồi "Danh mục" rồi tên (ba chạm: dùng cho lần đầu).
5. Chạm chứng từ ở "Mới cập nhật" mở thẳng ngăn xem chứng từ ấy.

**5. Xoá một bản ghi danh mục đang được dùng** (1440, ảnh `item-view-delete__1440l`; hộp xem mục "Hộp dùng chung")

1. Mở mặt hàng MH00068 (Laptop Dell Inspiron) ở ngăn xem. Bấm ⋯ ở đầu ngăn: menu có nhóm: "Nhân bản", "Sao chép liên kết", đường kẻ, "Ngừng dùng", "Xoá" (chữ đỏ nhạt).
2. Bấm **Xoá**: hộp `sm` "Xoá mặt hàng MH00068" mở. Vì mặt hàng đang dùng, thân ghi dải đỏ nhạt: "Đang dùng ở **3 hoá đơn bán** và **2 bảng giá**, nên chưa xoá hẳn được." (hai cụm là liên kết mở danh sách tương ứng ở thẻ mới) và dòng "Ngừng dùng thì mặt hàng ẩn khỏi ô chọn mới, hoá đơn cũ giữ nguyên."
3. Chân hộp: "Huỷ" (nhẹ, `Esc`) và nút chính **Ngừng dùng** (`Enter`). **Không có nút "Xoá hẳn"**: người dùng không thấy nút chết.
4. Bấm Ngừng dùng: hộp đóng, thông báo nổi 8 giây "Đã ngừng dùng MH00068, **Hoàn tác**"; ngăn đổi nhãn đầu thành "Ngừng dùng" (nhãn xám đậm) và mặt hàng biến khỏi danh sách (chip "Ngừng dùng" ở thanh công cụ cho xem lại).
5. Mặt hàng **chưa dùng ở đâu**: bước 2 khác: thân một câu "Xoá hẳn không khôi phục được.", chân "Huỷ", nút chính **Xoá** (`destructive`) và liên kết nhẹ "Ngừng dùng thay vì xoá". Bấm Xoá: thông báo "Đã xoá MH00068", ngăn đóng, ghi một dòng vào Nhật ký (đúng như hiện nay).
6. Người không có quyền xoá: mục "Xoá" không có trong menu (không hiện rồi báo lỗi).

### Kế hoạch build

Ba việc, mỗi việc một ngữ cảnh mới (Sonnet, mức vừa; việc 1 mức cao vì sửa thành phần dùng chung). **Việc 1 chạy trước và phải commit**; việc 2 và 3 chạy sau việc 1 (có thể song song vì chạm tệp khác nhau). Phụ thuộc ngoài mục này:

- **Việc 1 và 2 cần khung form của Làm lại 2 (R1 build A)**: `DocFold` (nhóm gập có tóm tắt), `DocBar` (thanh lưu dính đáy), `DocLines` (bảng sửa tại chỗ), hộp chuẩn ba cỡ (`DocDialog`) và bộ nút bốn tầng. Nếu build R1-A chưa commit thì việc 1 tự dựng `FormFold` trong `client/components/overlay/` đúng theo đặc tả của R1 và R1-A sẽ đổi tên sau (ghi vào commit).
- **Việc 3 (danh sách) cần `ListToolbar`, `QuickTabs`, `ToggleChip`, `ConditionChip` của Làm lại 3 (R2 build A)**; không dựng bản riêng. Cột `fitWidth` của `DataTable` (R2 build A) cho "cột đo theo nội dung".
- **Phân trang số** của R2 build B (`usePagedReport`) cho bảng dài trong ngăn: nếu chưa có thì việc 1 dùng phân trang phía trình duyệt (28 dòng nằm hết trong bộ nhớ).

| Việc | Nội dung | Tệp | Tầng |
| --- | --- | --- | --- |
| 1 | **Thành phần dùng chung của form danh mục** | `client/components/overlay/field.tsx` (`FormField`: dấu sao thay chữ "không bắt buộc", thêm `span` 1 đến 4 phần), `client/pages/catalogs/fields.tsx` (lưới 4 phần theo container query của thân ngăn, bề rộng suy từ kiểu trường như bảng "Bề rộng ô theo kiểu trường", nhóm gập `DocFold` có tóm tắt; **`rows` của `config.ts` hết cần ghép tay**: giữ đọc được nhưng bỏ cách ghép), `client/pages/catalogs/lines-editor.tsx` (chế độ `compact` dòng nén 52px, mở rộng tại chỗ thay `Dialog` "Thao tác với dòng", nhóm `single` thành ô trong nhóm gập, `search` ngay từ đầu, phân trang số 12 dòng, hết `EmptyState` 180px), `client/pages/catalogs/line-specs.tsx` (khai `collapse`, `summary`), `client/components/date-picker.tsx` (bỏ `placeholder ?? label`), tests `catalog-new-fields`, `catalog-price-lines`, `catalogs` cập nhật | dùng chung |
| 2 | **Ngăn xem và sửa, hộp tạo, hộp dùng chung** | `client/pages/catalogs/record-drawer.tsx` (chế độ **xem** riêng: dải `dl`, ô trống ẩn; **sửa tại chỗ** bằng nút Sửa; menu ⋯ có nhóm; thanh `DocBar`), `create.tsx` (hộp tạo; ngăn từ phải ở 1440 như `record-drawer`, tấm đáy ở 390; Tên đứng đầu, Mã tự cấp hiện nhạt), `delete-dialog.tsx` (luật xoá theo mục "Hộp dùng chung", chân một hàng), `quick-create.tsx` (tạo "chữ đã gõ", hộp `md`), `inherited.ts` (chữ gợi ý "Công ty: 511" thay chữ "Thừa hưởng từ công ty"), `config.ts` (đưa mọi `rows` về danh sách trường theo nhóm, giữ `showWhen`, `depends`, `mandatory`, `lockedOnEdit`, `keepOnCreateMore`), locale `catalogs.*` (en, vi, zh) | danh mục |
| 3 | **Danh sách, cây, trang chủ phân hệ, thanh bên** | `client/pages/catalogs/list-page.tsx` và `list-controls.tsx` (thanh công cụ qua `ListToolbar`, bỏ `quickFilters` thường trực và `SortChoice`, bỏ `StateChip` thay bằng chip "Ngừng dùng", chế độ chọn nhiều, hộp chọn 44px), `client/pages/catalogs/tree/catalog-tree.tsx` (cột loại, tìm trong cây, ⋯ cuối dòng), `client/pages/catalogs/home.tsx` và `client/pages/accounting/home/index.tsx` (cả hai dùng một `ModuleHome` mới ở `client/pages/catalogs/module-home.tsx`; dải số không cắt; việc thường làm; cần chú ý; mới cập nhật; gần đây), `client/pages/catalogs/modules.ts` (nhóm "Chứng từ", "Báo cáo", "Danh mục" gập), khai `navigation` của các tuyến chứng từ và báo cáo kế toán theo nhóm mới, `client/layouts/components/phone-navigation.tsx` (nhóm gập ở tầng hai), `.agents/rules/shell.md` (ghi quy tắc nhóm), tests `catalog-tree-page`, `catalogs`, thêm `module-home.test.tsx` | danh mục và vỏ |

**Phải xác nhận trước khi build việc 3**: nguồn số cho "Cần chú ý" và dải bốn số. `home.tsx` đã có `countPath` đếm số bản ghi; số **có lọc** (hoá đơn quá hạn, thanh toán chưa phân bổ, phiếu nháp, hoá đơn mua đến hạn 7 ngày) cần các điểm đếm của danh sách chứng từ (`?tab=overdue` đã có ở hoá đơn; `unallocated` và `due7` có thể chưa): nếu thiếu thì việc 3 thêm một route `GET /api/accounting/homeSummary` trả một lần mọi số (đúng luật "một yêu cầu cho một trang" của `architecture.md`, có `describeRoute`, `auth.required()` và kiểm quyền từng số), và khi người xem không có quyền với số nào thì số ấy không có trong kết quả. Không dựng 8 yêu cầu đếm riêng.

**Màn ngoài danh mục dùng chung các thành phần của việc 1 và cách kiểm để không vỡ**:

| Màn | Dùng gì | Cách kiểm |
| --- | --- | --- |
| Người dùng: `user-form.tsx`, `invite-dialog.tsx`, `bulk.tsx` | `FormField` (đổi dấu sao) | Các hộp mời, sửa, đổi vai trò hàng loạt: ô tuỳ chọn không còn chữ "không bắt buộc" mà bắt buộc có dấu sao; `tests/client/` của Người dùng chạy lại; mở ở 1440 và 390 |
| Vai trò: `role-dialog.tsx`, `role-info-dialog.tsx` | `FormField` | như trên; đặc biệt ô nào đang truyền `optional` hiển thị đúng |
| Tổ chức: `unit-form.tsx`, `unit-actions.tsx`, `membership.tsx` | `FormField` | mở hộp tạo đơn vị và thêm thành viên |
| Duyệt, ghi nhật ký, hộp chuẩn: `delegations.tsx`, `danger-dialog.tsx`, `move-dialog.tsx`, `log-drawer.tsx`, `work-panel.tsx`, `record-page.tsx` | `FormField` | mở từng hộp một lần ở 1440 |
| Hoá đơn, thanh toán, phiếu kế toán, công nợ đầu kỳ (R1) | `LinesEditor` (`line-specs.tsx`) | mở màn tạo, thêm dòng, sửa dòng; việc 1 **giữ nguyên hành vi mặc định**, chế độ nén chỉ bật khi `LinesSpec.compact` đặt: R1 chưa đổi gì thì màn R1 không đổi |

Cách chung: trước khi sửa `FormField` đếm lượt dùng `optional` ở các tệp trên (`grep -n "optional" ...`). Ý định của "chữ không bắt buộc" giữ nguyên ở các hộp nhận dạng của Người dùng và Vai trò (ô nào ít, đa số bắt buộc) nên thêm **một tuỳ chọn `markOptional`** để màn nào muốn chữ vẫn có (mặc định bật ở các tệp cũ, tắt ở danh mục), thay vì đổi hành vi mặc định mà vỡ chúng: đổi mặc định chỉ khi chủ dự án muốn dấu sao khắp nơi (xem "Luật đề xuất").

**Test** (viết trong `tests/client/`, không bên cạnh mã nguồn): việc 1: `FormField` có dấu sao và không có chữ "không bắt buộc" ở danh mục; lưới đặt ô theo kiểu (ô chọn chiếm 2, công tắc chiếm 1); nhóm gập mặc định gập khi mọi ô trống, mở khi có giá trị, tóm tắt đúng; `LinesEditor` nén: 28 dòng hiện 12, tìm lọc đúng, sửa một giá và `Lưu` gọi một lần, hoàn tác xoá dòng. Việc 2: ngăn xem không hiện ô trống; `Sửa` giữ con trỏ và dữ liệu; hộp xoá khi đang dùng không có nút xoá, khi chưa dùng có; hộp tạo nhanh có Tên điền sẵn; chuyển sang chế độ xem sau khi tạo. Việc 3: không còn `quickFilters` thường trực (nhưng trường "Hay dùng" có trong popover Lọc), tab nhanh không sinh chip, chip "Ngừng dùng" lọc đúng; cây tìm "5111" mở nhánh và ẩn nhánh khác; `ModuleHome` ẩn phần không có số, không vẽ việc không có quyền; mỗi phân hệ có nhóm đúng như bảng thanh bên (vitest đọc `modules.ts`); `tests/project/agents-md.test.ts` chạy lại vì sửa `shell.md`.

**Kiểm trình duyệt**: đăng nhập tài khoản kiểm (`/root/.config/erp2-e2e.env`, không in ra); mỗi màn ở 1440, 1024, 768 (cảm ứng), 390 (cảm ứng), sáng và tối, so với ảnh mockup cùng màn ở `storage/ui-workflow/accounting-redo/mockup-r4/`. Trạng thái phải mở: ngăn xem, sửa, tạo (kèm lỗi thiếu ô bắt buộc), nhóm gập mở, bảng giá 28 dòng ở 390, hộp xoá đang dùng và chưa dùng (chỉ mở rồi Huỷ, không bấm Xoá thật), danh sách có lọc, chọn nhiều, trống, cây tìm "5111", trang chủ không số (Kho mới), thanh bên ở bốn phân hệ và ở tờ điều hướng điện thoại; tên mặt hàng 80 chữ. Không lưu dữ liệu thật; nếu buộc phải lưu để kiểm thì hoàn lại ngay và ghi vào báo cáo. Đo **số màn dài** của năm màn ở bảng trên và so với cột "sau" (sai quá 0,15 màn thì sửa).

### Luật đề xuất cho `.agents/rules/components.md` (chưa sửa tệp ấy, chờ chủ dự án)

1. **Form dài tối đa ở mức nào**: ngăn tạo hoặc sửa một danh mục không vượt 1,0 màn ở 1440 và 1,4 màn ở 390 khi mọi nhóm gập đang gập. Vượt thì gom ô ít dùng vào nhóm gập chứ không bỏ ô.
2. **Ô ngắn đứng cạnh nhau**: ô chọn, ô số, ô ngày, công tắc rộng một đến hai phần trong lưới bốn phần; chỉ ô văn bản dài (tên, mô tả, địa chỉ) chiếm cả hàng. Cấu hình danh mục không ghép hàng tay; component suy theo kiểu trường.
3. **Một dấu cho ô bắt buộc**: dấu sao đỏ nhạt cạnh nhãn; không viết "không bắt buộc" trừ ở hộp mà ô tuỳ chọn là ngoại lệ hiếm (cờ `markOptional`).
4. **Ô trống không hiện ở chế độ xem**; chế độ sửa là hành động (nút Sửa hoặc `E`), không phải trạng thái mặc định của ngăn.
5. **Bảng con trên điện thoại**: dòng nén một hàng (tên trái, giá trị phải), mở rộng tại chỗ để sửa; không thẻ ba hàng nhãn lặp; từ 12 dòng thì phân trang số, từ 10 dòng thì có ô tìm; không `Dialog` cho từng dòng.
6. **Khối trống nhỏ**: bảng con chưa có dòng nào là một câu và một nút, cao không quá 72px.
7. **Xoá bản ghi danh mục**: đang dùng thì chỉ có "Ngừng dùng" (kèm nơi đang dùng bằng liên kết); chưa dùng mới có "Xoá". "Ngừng dùng" chạy ngay kèm hoàn tác 8 giây thay cho hộp xác nhận khi không ảnh hưởng bản ghi chưa xong.
8. **Trang chủ phân hệ không nhắc lại menu**: chỉ số, việc thường làm, việc cần chú ý, mới cập nhật, gần đây; phần nào không có dữ liệu thì không vẽ.
9. **Menu phân hệ**: nhóm "Chứng từ", "Báo cáo", "Danh mục"; phân hệ chỉ có danh mục thì danh sách phẳng; mọi nhóm trừ "Chứng từ" gập được và nhớ; không tiêu đề cho một mục lẻ.
10. **Danh sách danh mục không có bộ chọn thường trực**: lọc ở popover Lọc; tab nhanh chỉ cho trường người ta đọc theo; chip "Ngừng dùng" thay chip trạng thái của mọi dòng.

### Ghi chú ngoài phạm vi (để phiên khác dùng)

- **Mặt hàng ở hai phân hệ** (Bán hàng và Kho) cùng một danh sách; nếu chủ dự án muốn Kho có số tồn thì là tính năng mới, không thuộc mục này.
- **Hộp tạo nhanh khi đã gõ chữ**, hộp "Thao tác với dòng" ở trạng thái mở, mọi hộp ở 390 và dữ liệu rất dài chưa kiểm ở hiện trạng (xem "Chưa kiểm"); bước build phải mở và ghi lại.
- **Kéo thả đổi cha ở cây** (`move-dialog.tsx`) chưa kiểm; thiết kế chỉ giữ hộp `sm` "Di chuyển…".
- **Cài đặt kế toán** (đã làm lại) có chung ô chọn tài khoản `LinkPicker`: đổi popover ở việc 2 sẽ đổi cả ở đó, kiểm lại trang Công ty khi build.
- **Nhóm quyền của "Ngừng dùng"**: hiện chạy không hỏi và dùng quyền sửa; giữ nguyên quyền, chỉ đổi cách hỏi.
- **Số liệu ở mockup là mẫu** (ví dụ "Phải thu 113.007.000"); không phải dữ liệu thật và không dùng làm nghiệm thu về số.
- **Tên ảnh** ở `mockup-r4/`: `<màn>__<bề rộng><l|d>.png`, `l` là sáng, `d` là tối.

### Điều phối rà mockup và chốt (2026-11-29)

Điều phối chốt mười luật đề xuất ở trên, áp cùng thứ bậc nút bốn tầng của "Làm lại 2". Không chờ chủ dự án.

Ba lỗi trong mockup, việc build 2 phải sửa:

1. **Bảng giá ở 390 (ảnh `mockup-r4/price-list__390d.png`).**
   - Nút "Sửa" dính dưới đè lên dòng giá. Thanh dính phải chừa chỗ ở cuối danh sách.
   - Đang ở chế độ xem mà cột Giá lại hiện ô nhập. Chế độ xem chỉ hiện số, ô nhập chỉ có khi sửa.
2. **Trùng thông tin trên Bảng giá.** "Số dòng giá 28" ở cuối lặp lại "Dòng giá 28" ở đầu bảng. Bỏ dòng cuối.
3. **Trang chủ phân hệ.**
   - "Cần chú ý" phải lấy số thật và có lọc.
   - Nếu chưa có route thì thêm `GET /api/accounting/homeSummary`, theo `server-routes.md`: có `auth.required()`, có kiểm quyền, và đếm có trần như `architecture.md`.

Thứ tự build: việc 1 sau R1-A (khung chứng từ), việc 3 sau R2-A (`ListToolbar`).

### Việc 1 đã build (2026-11-29)

Thành phần dùng chung: `FormField` (`required`, `markOptional`, `span`), `FIELD_GRID`, `field-layout.ts` (bề rộng theo kiểu ô), `CatalogFold`, `LinesEditor` với `compact` và `fold`, `DatePicker` "dd/mm/yyyy"; luật ở `components.md` ("Catalog form shared parts"). Số đo 1440 sáng, nhóm đóng: Mặt hàng sửa 0,87, Khách hàng sửa 0,95, Nhà cung cấp sửa 0,69, form tạo Mặt hàng (vẫn là hộp, việc 2 đổi thành ngăn) 1,26. Khác thiết kế: cờ mới `LinesSpec.fold` (vì `collapse` đã là gập thẻ của dòng); `Dialog` của bảng đọc chế độ xem chưa thay; ô Mã chỉ-đọc, nút Sửa, ngăn tạo thuộc việc 2; khối ảnh mặt hàng không vẽ khi chưa có ảnh; thứ tự đọc của Mặt hàng, Khách hàng, Nhà cung cấp trong `config.ts` đã đổi để lưới xếp đủ hàng (số ô không đổi, `catalog-form-layout.test.ts`). Chưa đo: 1024, 768, 390, tối, bảng giá 28 dòng ở 390, các hộp ngoài danh mục.

### Việc 2 đã build (2026-11-29)

Ngăn danh mục (`record-drawer.tsx`): mở ra là chế độ xem (`dl`, ô trống và công tắc tắt không vẽ, nhóm gập rỗng bỏ hẳn,
một dòng mờ nói bao nhiêu ô lấy mặc định); sửa tại chỗ bằng nút Sửa hoặc phím `E`, giữ con trỏ và dữ liệu, `DocBar` có
số thay đổi, Lưu Ctrl S, Bỏ thay đổi Esc; Esc khi đã sửa hỏi "Bỏ N thay đổi chưa lưu?". Menu ⋯ chia nhóm, người không có
quyền xoá không thấy Xoá. Hộp xoá theo trạng thái dùng, lấy từ route mới `GET /api/documents/:type/records/:id/usage`:
đang dùng thì không có nút Xoá, chỉ "Ngừng dùng" kèm Hoàn tác 8 giây; chưa dùng thì Xoá màu nguy hiểm và liên kết "Ngừng
dùng thay vì xoá". Tạo mới: ngăn phải ở 1440, tờ dưới ở 390, Tên đầu tiên, mã tự động in mờ, tạo xong chuyển sang chế độ
xem. Tạo nhanh từ ô chọn điền sẵn chữ đã gõ. Gợi ý thừa hưởng viết "Công ty: 511". `config.ts`: mọi `rows` là danh sách
ô phẳng (số ô mỗi danh mục không đổi, có test).

Khác với thiết kế: (1) form tạo dạng hộp thoại vẫn giữ công tắc "Thêm tiếp" (ngăn dùng mục "Tạo và thêm tiếp" trong menu của
`DocBar`); (2) các nơi đang dùng trong hộp xoá là chữ, chưa phải liên kết; (3) mã bản ghi nằm ở dòng nhỏ trên tên, không phải
ô; (4) thêm route `usage` ở server, lặp luật `RECORD_IN_USE` (ERPNext chặn xoá khi còn liên kết, `LinkExistsError`) để hộp
nói trước điều server sẽ từ chối; (5) tạo mới của mặt hàng và nhóm hàng đổi từ hộp thoại sang ngăn (`createAs: 'drawer'`);
(6) dòng đếm ở chân ô chọn bỏ đi, cũng như dòng "Tạo" khi chưa gõ gì; (7) khách hàng khi sửa ở 1440 dài 0,92 màn hình (thiết
kế 0,77), cần ô địa chỉ một dòng và khoảng cách hàng 12px để vào giới hạn 0,15.

### Việc 3 đã build (2026-11-29, phiên R4-3)

Bước 0: bốn test `document-list` đỏ (bộ phân trang đánh số thay "Page N of M"), bảng DataTable tràn 4px (tay kéo cột của cột cuối thò ra ngoài), ô chọn 44px cho mọi bảng (phần tử 44px, hộp vẽ 20px). Việc 3: danh sách danh mục qua `ListToolbar` (không còn `quickFilters` thường trực và ô sắp xếp; trường "Hay dùng" vào popover Lọc; tab nhanh theo `list-options.ts`; chip "Ngừng dùng" thay chip trạng thái; chọn nhiều theo yêu cầu ở thẻ); cây tài khoản có cột Loại và ô tìm thu gọn cây; `module-home.tsx` (Tạo nhanh, Cần chú ý) ở trang chủ Kế toán, Bán hàng, Mua hàng; route `GET /api/accounting/homeSummary`; thanh bên theo ba nhóm. Luật ở `components.md` (mục "Catalog lists, the account tree and module homes") và `shell.md` ("Module menu groups").

**Khác thiết kế**: (1) `modules.ts` giữ `groups` làm đề mục của trang chủ phân hệ; nhóm menu "Danh mục" khai ở `routes.ts` (`catalogMenu`), nên không sửa `modules.ts`; (2) trạng thái gập của nhóm thanh bên chỉ nhớ trong phiên, chưa nhớ qua lần tải lại; (3) "hoá đơn mua đến hạn 7 ngày" mở danh sách ở tab "Chưa thanh toán" (hoá đơn có tab `unpaid` nhưng chưa có tab "đến hạn 7 ngày"), con số đếm đúng 7 ngày; (4) trang chủ Kho không có Cần chú ý và Tạo nhanh (không có số nào để đếm, không có chứng từ); (5) `ModuleHome` không thành một component bọc cả trang: hai trang chủ giữ bố cục riêng và dùng chung hai khối `ModuleAttention`, `ModuleQuickActions`; (6) `tests/client/client-routes.test.ts` đỏ từ trước (danh sách trang chưa có các trang Kế toán), không phải do việc này. **Bám ERPNext**: tab và bộ lọc lấy từ `in_standard_filter` và `in_list_view` của item, customer, supplier, account, bank_account; ERPNext không có bộ lọc "đến hạn 7 ngày" ở danh sách chuẩn nên khác ở điểm (3).

## Mẫu tham khảo

Đã mở từng trang bằng trình duyệt không giao diện, chụp ảnh, đọc chữ trên trang. Ảnh để trong thư mục tạm, không đưa
vào repo.

1. **Carbon Design System, Data table** (carbondesignsystem.com/components/data-table/usage). Bố cục: tiêu đề và mô tả,
   thanh công cụ (tìm, sửa, bánh răng, nút chính có dấu cộng ở góc phải), hàng tiêu đề nền đậm, chân bảng phân trang.
   Thanh thao tác hàng loạt thay hẳn thanh công cụ khi có dòng được chọn. Lấy: mọi báo cáo kế toán có thanh công cụ
   riêng ngay trên bảng (lọc, nhóm theo, cột, Xuất Excel), giống `DataTable` đang làm; công cụ đối trừ dùng thanh hàng
   loạt để hiện "đã chọn n hoá đơn, tổng …".
2. **Carbon, Tree view** (carbondesignsystem.com/components/tree-view/usage). Mỗi cấp thụt một bậc, mũi tên mở gập chỉ ở
   nút có con, chọn là chọn cả dòng; có biến thể kèm icon thư mục và tệp. Lấy: cây tài khoản thụt lề và mũi tên, không
   dùng icon thư mục vì số hiệu tài khoản đã là dấu nhận diện; nút lá không có mũi tên nhưng giữ chỗ để chữ thẳng hàng.
3. **Odoo 18, Chart of accounts và Trial balance** (odoo.com/documentation/18.0, chart_of_accounts). Danh sách tài khoản
   phẳng cột Mã, Tên, Loại; cột trái lọc theo chữ số đầu 1 đến 9. Bảng cân đối số phát sinh gom theo nhóm tài khoản, dòng
   nhóm có mũi tên và số tổng, dòng "Total" cuối in đậm, mọi cột số căn phải. Lấy: thanh lọc nhanh theo loại 1 đến 9
   trên cây tài khoản ở điện thoại; bảng cân đối số phát sinh hiện dòng nhóm mở gập được, dòng tổng cuối đậm.
4. **Odoo 18, Payment terms** (customer_invoices/payment_terms). Bảng "Due terms" hai cột: "30.00 Percent" và "0 Days
   after invoice date", dòng thứ hai "70.00 Percent, 0 Days after end of next month", thùng rác cuối dòng, "Add a line"
   cuối bảng. Bút toán phải thu tách theo từng hạn. Lấy: trên điện thoại, mỗi dòng điều khoản đọc thành một câu ("30 %
   sau 0 ngày kể từ ngày hoá đơn"); lịch thanh toán của hoá đơn hiện từng đợt với hạn và số còn lại.
5. **Odoo 18, Payments** (accounting/payments). Hộp "Register payment" ghi nhận trả một phần, hỏi giữ phần còn lại là
   còn nợ hay xoá sổ vào tài khoản chênh lệch; màn "payments matching" ghép tiền vào hoá đơn. Lấy: khi số phân bổ ít hơn
   số còn nợ, giao diện nói rõ phần còn lại vẫn là còn nợ; nút "Xoá sổ phần chênh" là thao tác riêng, không tự làm.
6. **Dribbble, kết quả tìm "general ledger" và "accounting invoice"** (dribbble.com/search). Ba bài xem kỹ:
   "General Ledger Report" (TemiTope Aiyegbusi): báo cáo sổ cái nhóm theo tài khoản, dòng con thụt vào, Export và nút
   chính ở góc phải; "SaaS General Ledger UI" (Salim Era): danh sách bút toán bên trái, chi tiết chứng từ mở ở ngăn bên
   phải, báo cáo vẫn thấy phía sau; "Spacebook, Invoice and Accounting Software" (Shahid Mia): tổng tiền một khối căn
   phải dưới bảng dòng. Lấy: bấm một dòng báo cáo thì chứng từ mở trong ngăn kéo đè lên báo cáo, đóng là về đúng chỗ;
   khối tổng hoá đơn căn phải ngay dưới bảng thuế.
7. **Xero, trang Send invoices** (xero.com/us/accounting-software/send-invoices). Hoá đơn trên điện thoại: tiêu đề, một
   nút chính "Send", phần thân là mô tả, số lượng, thành tiền xếp dọc. Lấy: ở 390 px dòng hàng là thẻ, chỉ một nút chính
   theo trạng thái.
8. **MISA AMIS Kế toán** (amis.misa.vn/amis-ke-toan). Trang báo cáo: cột trái là nhóm báo cáo (Tiền mặt, Tiền gửi, Mua
   hàng, Bán hàng, Kho, Thuế, Tổng hợp), bên phải là tên báo cáo nhóm theo đề mục, ô tìm, ngôi sao yêu thích; tên báo cáo
   theo thói quen Việt Nam ("S35-DN: Sổ chi tiết bán hàng", "Tổng hợp công nợ phải thu khách hàng"). Lấy: khu Báo cáo
   trên trang chủ phân hệ Kế toán nhóm theo đề mục và có ô tìm; tên báo cáo dùng chữ kế toán Việt Nam quen dùng.

Không dùng được: SAP Fiori trả 403; QuickBooks lỗi HTTP/2; trang trợ giúp Xero chuyển sang đăng nhập; trang trợ giúp
MISA trả 404; Polaris của Shopify chuyển hướng; trang Business Central tải được nhưng không có ảnh màn hình.

Chưa xem trực tiếp màn erp2 trong lượt này. Phần erp2 dựa trên mã nguồn (`client/pages/catalogs/`,
`client/pages/settings/accounting/`, `client/components/`) và các luật đã ghi.

## Thao tác trên ERPNext

ERPNext ở cổng 8090, đăng nhập bằng tài khoản demo, chỉ đọc: không bấm Lưu, không duyệt, không huỷ. Chỗ phải chọn giá
trị để xem hành vi tự điền thì đặt giá trị trong trình duyệt rồi bỏ đi, không lưu. Đã chụp ở 1440 px và ba màn ở
390 px.

- **Cây tài khoản** (`/app/account/view/tree`). Thanh trên: ô tìm "Mã số", ô công ty, "Default Order", "Expand/Collapse",
  ô đánh dấu "Show all (including disabled)". Góc phải: chuyển "Chế độ xem dạng cây", "Xem", làm mới, menu ⋯, nút chính
  "Thêm Tài Khoản". Rê chuột lên nút thì hiện ✎ và ⋯; thẻ nổi ghi tên, chữ "Nhóm" và số dư. Số dư căn phải dạng
  "VND 40.574.856.114,08 Nợ"; số tài khoản là nhãn nhỏ; tài khoản đóng băng có nhãn Frozen. Bấm "Thêm Tài Khoản" mở hộp
  "Mới Tài Khoản": tên, số tài khoản (ghi chú "sẽ được bao gồm trong tên như tiền tố"), Là nhóm, Loại tài khoản; chọn
  loại Thuế thì hiện thêm thuế suất.
- **Cây trung tâm chi phí** và **cây nhóm khách hàng**: cùng khung; trung tâm chi phí có thêm "Convert to Group" và
  "Convert to Non-Group".
- **Hoá đơn bán ACC-SINV-2026-00316** (trả một phần). Sáu tab: Chi tiết, Thanh toán, Địa chỉ & Liên hệ, Điều khoản,
  Thêm thông tin, Kết nối. Đầu trang: nút "Xem" chỉ có "Sổ Kế toán", nút chính "Tạo" (Thanh toán, Trả hàng / Ghi có,
  Nhắc nợ…), "Chức năng", mũi tên trước sau, "Huỷ". Tab Chi tiết: bảng Mục (STT, mặt hàng, số lượng, đơn giá, thành
  tiền), mẫu thuế và bảng thuế (Loại, Tài khoản, Thuế suất, Số tiền ròng, Số tiền, Tổng), khối tổng, bằng chữ, làm tròn,
  tổng tạm ứng, số còn nợ. Tab Thanh toán: "Phân bổ tạm ứng tự động (FIFO)" và bảng Tạm ứng. Tab Điều khoản: mẫu điều
  khoản và lịch hai đợt (30 % hạn 18-11, 70 % hạn 18-12). "Sổ Kế toán" mở báo cáo General Ledger lọc theo số chứng từ:
  Nợ 1312, Có 5112, dòng đầu kỳ, tổng, cuối kỳ.
- **Hoá đơn bán mới.** Chọn mặt hàng khi chưa chọn khách thì bị báo phải chọn khách trước. Dưới bảng có "Thêm hàng",
  "Thêm nhiều", "Tải lên".
- **Hoá đơn mua ACC-PINV-2026-00091**: tab và khối tổng như hoá đơn bán; có số và ngày hoá đơn nhà cung cấp, Trả ngay,
  tạm giữ.
- **Chứng từ thanh toán ACC-PAY-2026-00238.** Kiểu Nhận, tài khoản ngân hàng công ty, đối tượng, từ 1311 sang 1122, số
  uỷ nhiệm chi; bảng tham chiếu (Loại, Tên, Hạn, Tổng, Còn nợ, Đã phân bổ); tổng đã phân bổ, chưa phân bổ, chênh lệch;
  nút Xoá sổ; "Sổ Cái".
- **Chứng từ thanh toán mới.** Chọn kiểu Nhận, loại Khách hàng, đối tượng "Đại lý cà phê Kim Ngân": trang tự điền tài
  khoản chi ra 1311, tài khoản thu vào 1121, tài khoản ngân hàng công ty, tên đối tượng. Số và ngày tham chiếu thành bắt
  buộc vì có tài khoản ngân hàng.
- **Phiếu kế toán ACC-JV-2026-00030 và phiếu mới.** Bảng Tài khoản, Loại đối tác, Đối tác, Ghi nợ, Ghi có; dòng tổng
  Nợ, tổng Có. Ô loại phiếu có 18 loại (Bút toán nhật ký, Bút toán Ngân hàng, Bút toán Tiền mặt, Phiếu Ghi nợ, Ghi chú
  tín dụng, Bút toán Đối ứng, Bút toán viết tắt, Mục mở…).
- **Công cụ đối soát thanh toán** (`/app/payment-reconciliation`). Ô đầu: Công ty, Loại đối tác, Đối tác, Tài khoản phải
  thu/phải trả, Tài khoản tạm ứng mặc định. Bộ lọc gập: ngày hoá đơn, ngày thanh toán, số tiền tối thiểu, tối đa, giới
  hạn, tài khoản ngân hàng/tiền mặt. Nút chính "Lấy các bút toán chưa đối soát", sau đó đổi thành Allocate, rồi
  Reconcile. Hai bảng Hoá đơn và Thanh toán có ô chọn; chân hiện tổng hoá đơn, tổng thanh toán, chênh lệch. Với khách
  "Hanbit" thấy dòng; khách không có gì thì báo "Không tìm thấy thanh toán chưa đối soát cho bên này".
- **Gỡ đối trừ, Công cụ tạo hoá đơn đầu kỳ, Kỳ kế toán, Phiếu kết chuyển**: mở danh sách và màn tạo. Công cụ đầu kỳ có
  Loại hoá đơn, "Tạo đối tác nếu thiếu", bảng hoá đơn, nút chính "Create Invoices"; bật tạo đối tác thì cột đối tác đổi
  nhãn.
- **Cài đặt kế toán**: tám tab (Hoá đơn và Thanh toán, Thanh toán, Hạn mức tín dụng, Tài sản, Đóng Tài khoản, Báo cáo,
  Others, Document Naming). **Công ty**: tab Chi tiết, Tài khoản, Đóng Tài khoản, Mua và Bán, Tồn kho và Sản xuất, Trang
  tổng quan. **Chart of Accounts Importer**: chọn công ty, tải tệp, "Download Template", xem trước cây trước khi nạp.
- **Báo cáo.** General Ledger: lọc công ty, sổ tài chính, từ ngày, đến ngày, tài khoản, số chứng từ; cột Ngày, Tài khoản,
  Nợ, Có, Số dư, Loại chứng từ, Loại phụ, Số chứng từ, Đối ứng, Loại đối tác, Đối tác, Trung tâm chi phí, Chứng từ được
  thanh toán, Số hoá đơn nhà cung cấp. Trial Balance: lọc năm tài chính, từ, đến, trung tâm chi phí, các ô đánh dấu (hiện
  số 0, hiện số ròng…); cột Mở Nợ, Mở Có, Nợ, Có, Đóng Nợ, Đóng Có; dạng cây. Accounts Receivable: thanh tuổi nợ có màu
  theo khoảng (<0, 0-30, 31-60, 61-90, 91-120, 121 trở lên) và hơn hai mươi bộ lọc. Bản tổng hợp theo đối tượng có cột
  tuổi nợ. Sales Register: mỗi tài khoản doanh thu và thuế một cột.
- **Ở 390 px.** Hoá đơn bán là một cột ô dài, sáu tab tràn ngang bị cắt, nút chính và ⋯ dồn lên đầu. Sổ cái là bảng rộng
  bị cắt, cuộn ngang, bộ lọc nằm sau ⋯. Cây tài khoản giữ thụt lề, tên dài bị cắt. Đây là chỗ erp2 làm khác: dòng thành
  thẻ, bộ lọc ra ngoài, cây đi từng cấp.

Hành vi phía trình duyệt đọc thêm trong mã JS của ERPNext (`account_tree.js`, `company.js`, `customer.js`,
`supplier.js`, `item_group.js`, `mode_of_payment.js`, `item_tax_template.js`, `taxes_and_totals.js`,
`sales_invoice.js`, `purchase_invoice.js`, `payment_entry.js`, `journal_entry.js`, `payment_reconciliation.js`,
`opening_invoice_creation_tool.js`). Từng hành vi ghi ở màn tương ứng bên dưới.

## Quy ước chung

### Bốn bề rộng

Mọi màn kiểm ở 1440, 1024, 768 và 390 px, có cảm ứng. Ngăn kéo chứng từ rộng hết cỡ lớn nhất trong `DRAWER_WIDTH`, mở
rộng thì gần trọn màn nhưng vẫn là lớp phủ. Dưới 768 px ngăn kéo chiếm trọn màn. Bảng dòng trong form là bảng khi khung
chứa rộng từ 40rem, hẹp hơn thì thành thẻ (như `PriceLinesEditor`). Cột phải 320 px của `RecordPage` xuống dưới phần
chính khi thân ngăn hẹp hơn `@container/drawer` cho phép. Vùng chạm ít nhất 44 px; không nút hình viên thuốc.

### Số tiền

Số tiền căn phải, chữ số đều (`tabular-nums`), nhóm nghìn bằng dấu chấm, không ghi "VND" trong ô bảng (tiêu đề cột ghi
"(VND)" một lần). Ô nhập dùng `MoneyInput`. Giai đoạn 1 chỉ một tiền tệ nên mọi ô tỷ giá, ô `base_*` và ô "theo tiền
công ty" ẩn. Số dư ghi kèm chữ "Nợ" hoặc "Có" thay cho dấu âm. Số âm trong báo cáo ghi dấu trừ, không tô đỏ; chỉ chênh
lệch phải bằng 0 mà khác 0 mới dùng màu lỗi.

### Tài khoản trong ô chọn

> **Đã thay (2026-11-28)** bằng "Ô chọn liên kết và ô tài khoản" của mục Làm lại; bộ lọc theo từng ô vẫn như dưới.

Ô chọn tài khoản hiện số hiệu ở một cột hẹp chữ đều bên trái và tên bên phải, tìm theo cả số và tên. Đây là chỗ khác
luật "chỉ hiện tên" của ô chọn danh mục, nêu ở mục cuối để chủ dự án chốt. Ô chỉ liệt kê tài khoản lá còn dùng, trừ ô
cha. Mỗi ô có bộ lọc riêng theo công dụng (`account_type`) và gốc (`root_type`), ghi ở từng màn. Thiếu tài khoản thì
dòng "Tạo …" không có: tài khoản là cây, tạo ở màn cây.

### Trạng thái chứng từ

Chứng từ kế toán đi theo quy trình chung ([process.md](../../.agents/rules/process.md)): Nháp, Đang duyệt, Bị trả lại,
Đã duyệt, Đã huỷ. Ghi sổ khi sang Đã duyệt, đảo sổ khi Huỷ, sửa là Huỷ rồi Nhân bản. Hoá đơn sau khi duyệt có trạng
thái thanh toán do server tính (Chưa trả, Trả một phần, Đã trả, Trả hàng, Đã có trả hàng); cột Trạng thái của danh sách
và nhãn trên đầu ngăn hiện trạng thái thanh toán thay chữ "Đã duyệt", như ERPNext chỉ hiện một trạng thái. Quá hạn
không phải trạng thái: hiện thêm chữ "Quá hạn" màu đỏ cạnh nhãn. Màu năm trạng thái thanh toán chờ chủ dự án chọn.

### Bốn trạng thái của màn

- **Đang tải**: khung xương đúng bố cục (hàng bảng, ô form), không xoay giữa màn. Tính lại tổng tiền chạy trong trình
  duyệt nên không có trạng thái tải; gọi server để tự điền (chi tiết mặt hàng, chi tiết đối tượng) thì ô đích hiện mờ
  và chặn Lưu tới khi xong.
- **Rỗng**: `EmptyState` nói vì sao rỗng và việc làm tiếp (một nút), không hình minh hoạ to.
- **Lỗi**: lỗi ô hiện dưới ô, lỗi dòng gắn theo vị trí `lines.<bảng>.<thứ tự>.<ô>` và cuộn tới dòng đầu tiên lỗi; lỗi
  nghiệp vụ mã `ACCOUNTING_*` hiện trong hộp nói rõ con số (ví dụ "Vượt hạn mức 12.000.000, công nợ hiện 95.000.000, hạn
  mức 100.000.000") và việc làm được; lỗi mạng giữ nguyên dữ liệu đang nhập và có nút Thử lại.
- **Quyền**: không có quyền xem thì route trả màn "không có quyền" của khung; có xem không có sửa thì form chỉ đọc, nút
  thao tác ẩn, không xám. Báo cáo cần `accounting.reports.view`; bấm dòng báo cáo mở chứng từ theo phạm vi của người
  xem, ngoài phạm vi thì báo "Bạn không có quyền xem chứng từ này", không mở ngăn rỗng.

### Chữ

Thuật ngữ nghiệp vụ tiếng Việt, lần đầu xuất hiện trên một màn có nghĩa trong ngoặc ở chữ phụ hoặc gợi ý ô (ví dụ "Đối
trừ (ghép tiền đã trả vào hoá đơn)"). Từ kỹ thuật giữ tiếng Anh. Mọi chữ đi qua khoá dịch ở `client/locales/`.

## 1. Cây tài khoản, cây trung tâm chi phí và khung cây dùng chung

### Mục đích

Xem, tìm và sửa cấu trúc của các danh mục dạng cây: hệ thống tài khoản, trung tâm chi phí (hai cây nhiều gốc), nhóm
hàng, nhóm khách hàng, khu vực, nhóm nhà cung cấp (một gốc). Màn cây chưa có; API đã có (`tree/children`,
`ancestors`, luật TREE\_\*).

### Vào màn

Trang danh sách của danh mục dạng cây có thêm công tắc xem "Cây | Bảng" ở thanh công cụ. Tài khoản và trung tâm chi phí
mở mặc định ở dạng Cây; bốn danh mục nhóm mở mặc định ở dạng Cây như ERPNext. Lựa chọn lưu theo người xem trong trình
duyệt. Dạng Bảng giữ nguyên `CatalogListPage` hiện có. Bấm một dòng ở cả hai dạng đều mở `CatalogRecordDrawer`.

### Bố cục

```text
1440 / 1024
┌──────────────────────────────────────────────────────────────────────────────┐
│ Hệ thống tài khoản                         [Cây|Bảng] [⚙] [+ Thêm tài khoản] │
│ [Tìm số hoặc tên…] [Lọc] [Cây|Bảng] [⇅][⇵]  [Tài sản][Nợ phải trả][Vốn]…    │
├───────────────────────────────────────┬─────────────┬─────────────────┬────┤
│ Tên                                   │ Công dụng   │ Số dư (VND)     │    │
├───────────────────────────────────────┼─────────────┼─────────────────┼────┤
│ ▾ Tài sản                             │             │  12.480.000 Nợ  │ ⋮  │
│   ▾ 11 Tiền                           │             │   3.200.000 Nợ  │ ⋮  │
│     ▸ 111 Tiền mặt                    │ Tiền mặt    │   1.000.000 Nợ  │ ⋮  │
│     ▾ 112 Tiền gửi ngân hàng          │ Ngân hàng   │   2.200.000 Nợ  │ ⋮  │
│         1121 Tiền gửi VND             │ Ngân hàng   │   2.200.000 Nợ  │ ⋮  │
│         1281 Tiền gửi có kỳ hạn  [Đóng băng]        │               0 │ ⋮  │
└───────────────────────────────────────┴─────────────┴─────────────────┴────┘

[⇅] Mở hết, [⇵] Gập hết: hai nút chỉ có biểu tượng trên thanh công cụ, ngay sau công tắc Cây|Bảng, chỉ ở dạng Cây.
```

**Sửa 2026-11-28 (chủ dự án chê "xấu", xem ảnh cây tài khoản và cây trung tâm chi phí):** (1) cột "Số hiệu" riêng trống
trơn và rộng 250 px trong khi thụt lề cây nằm ở cột Tên sau nó, nên số hiệu nay nằm trong chính cột cây, chữ màu phụ
trước tên ("▸ 111 Tiền mặt"), nút không có số chỉ có tên; dạng Bảng vẫn giữ cột Số hiệu và Tên riêng; (2) Mở hết và Gập
hết ở tiêu đề cột Tên bị đọc nhầm là nút sắp xếp và dấu ✕, nên chuyển lên thanh công cụ; (3) ô tiêu đề cạnh bánh răng ở
nền tối khác màu vì ô đệm không có nền của thanh tiêu đề; (4) nền dòng đang chọn hay đang có con trỏ bàn phím không phủ
tới các ô dính bên phải. Luật ở `.agents/rules/components.md`, "Owner's review of 2026-11-28", mục 8 đến 11.

```text

768: bỏ cột Công dụng (hiện trong ngăn bản ghi); số dư giữ.

390: đi từng cấp
┌──────────────────────────────┐
│ ‹ Tài sản › 11 › 112         │  thanh đường đi, bấm một chặng để lùi về
│ [Tìm số hoặc tên…]           │
│ [1][2][3][4][5][6][7][8][9]  │  lọc nhanh theo chữ số đầu
├──────────────────────────────┤
│ 1121                       › │  nút nhóm có ›, chạm vào nhóm là đi vào
│ Tiền gửi VND   2.200.000 Nợ  │
│ 1122                       › │
│ Tiền gửi ngoại tệ        0   │
└──────────────────────────────┘
       [+ Thêm tài khoản]        nút nổi cuối màn
```

Trên điện thoại cây không thụt lề mà đi từng cấp: chạm nút nhóm thì vào trong, chạm nút lá thì mở ngăn bản ghi, mũi
tên ⋮ của dòng vẫn có. Thụt lề sâu bốn năm cấp ở 390 px ăn hết chỗ của tên (đã thấy ở ERPNext trên điện thoại). Kết quả
tìm ở điện thoại là danh sách phẳng, dòng phụ ghi đường đi ("Tài sản › 11 › 112").

### Hàng và cột

- Dạng Cây không có cột Số riêng: số hiệu (`account_number`, `cost_center_number`; ở cây nhóm là mã nếu danh mục hiện mã) đứng trong cột cây, trước tên, chữ màu phụ. Cột Số riêng chỉ có ở dạng Bảng.
- Cột cây (tên): thụt 1,25rem mỗi cấp, mũi tên chỉ ở nút nhóm, nút lá giữ chỗ mũi tên. Nút nhóm chữ đậm vừa. Nút ngừng dùng chữ mờ
  và nhãn "Ngừng dùng"; chỉ hiện khi bật "Hiện tài khoản ngừng dùng" (như "Show all" của ERPNext).
- Công dụng (`account_type`) là `ToneChip` trung tính; tài khoản thuế ghi thêm thuế suất ("Thuế 10 %").
- Nhãn "Đóng băng" khi `freeze_account` là Có.
- Số dư chỉ hiện khi Cài đặt kế toán bật `show_balance_in_coa` và người xem có `accounting.reports.view`. Nút nhóm hiện
  tổng của nhánh. Trước khi có sổ cái (B4) cột ẩn hẳn, không hiện số 0.
- Cây nhóm hàng, nhóm khách hàng, khu vực, nhóm nhà cung cấp chỉ có cột Tên và ⋮, cộng các cột chính của danh mục ở
  `CATALOG_CONFIGS` nếu có (ví dụ bảng giá mặc định của nhóm khách).

### Thao tác

Menu ⋮ của dòng, theo thứ tự:

1. **Thêm con** (chỉ nút nhóm): mở hộp tạo `md` với ô cha điền sẵn và khoá.
2. **Sửa**: mở ngăn bản ghi.
3. **Chuyển nhánh**: hộp nhỏ một ô "Nhóm cha mới", ô chọn chỉ liệt kê nút nhóm, bỏ chính nút và nhánh dưới nó
   (`exclude`). Lưu thì cả nhánh đi theo. Không kéo thả: ERPNext không có, và kéo thả trên cảm ứng dễ nhầm.
4. **Chuyển thành nhóm** / **Chuyển thành chi tiết**: như "Convert to Group/Non-Group" của ERPNext. Nút có con không
   chuyển thành chi tiết được (`TREE_GROUP_HAS_CHILDREN`); tài khoản đã có bút toán không chuyển thành nhóm được (lỗi
   của B4).
5. **Xem sổ cái** (chỉ tài khoản, cần quyền báo cáo): mở Sổ cái chi tiết lọc theo tài khoản, gồm cả nhánh.
6. **Ngừng dùng** / **Dùng lại**, **Xoá**: như danh mục thường. Xoá nút có con báo `TREE_HAS_CHILDREN`.

Thanh trên: ô tìm khớp số và tên, bấm kết quả thì gọi `ancestors` để mở các nhánh cha và tô nền dòng tìm thấy, cuộn tới
nó. Chip loại gốc (Tài sản, Nợ phải trả, Vốn chủ sở hữu, Doanh thu, Chi phí) chỉ có ở cây tài khoản, chọn một chip là chỉ
hiện gốc đó. "Mở hết" nạp từng cấp tới hết cây (tài khoản Thông tư 99 có 188 dòng nên nạp hết được); cây lớn hơn 2.000
nút thì "Mở hết" chỉ mở hai cấp đầu và nói rõ.

Nút chính "Thêm tài khoản" mở hộp tạo với ô cha trống; tài khoản và trung tâm chi phí có thêm "Thêm gốc" trong menu ⋯ của
trang, cho người được luật của loại cho phép.

### Hộp tạo tài khoản (hộp `md`)

Theo hộp "Mới Tài Khoản" của ERPNext, đủ ô giai đoạn 1 của Account:

- Nhóm chính: `parent_account` (bắt buộc trừ khi thêm gốc; chỉ nút nhóm), `account_name` (bắt buộc), `account_number`,
  `is_group` (`TouchSwitch`, chỉ sửa được lúc tạo).
- Công dụng: `account_type`, `tax_rate` (hiện khi không phải nhóm và công dụng là Thuế), `balance_must_be`,
  `freeze_account`.
- Chỉ đọc, tự điền từ cha: `root_type`, `report_type`, hiện thành một dòng chữ phụ "Thuộc gốc Tài sản, lên Bảng cân đối
  kế toán". Thêm gốc thì `root_type` là ô chọn bắt buộc và `report_type` tự suy ra.
- Ẩn: `account_currency` (VND), `company`.

Tạo xong thì nút mới hiện trong cây, nhánh cha mở ra, dòng mới tô nền hai giây. Có nút "Lưu và thêm tiếp" giữ nguyên ô
cha.

### Trung tâm chi phí

Cùng khung, đủ sáu ô giai đoạn 1 của Cost Center trong hộp tạo. Không có cột số dư. Có "Chuyển thành nhóm/chi tiết".

### Trạng thái

- Rỗng: cây tài khoản chưa có gốc nào thì `EmptyState` "Chưa có hệ thống tài khoản" với nút "Nạp hệ thống tài khoản" dẫn
  tới tab Sơ đồ tài khoản của Cài đặt kế toán (người có `accounting.settings`); người khác chỉ thấy chữ. Tìm không ra:
  "Không có tài khoản khớp …".
- Đang tải: mỗi nhánh khi mở hiện ba dòng xương thụt đúng cấp. Nhánh hơn 500 con thì cuối nhánh có "Xem thêm" (API trả
  `hasMore`).
- Lỗi: lỗi nạp nhánh hiện ngay trong nhánh với nút Thử lại, các nhánh khác không ảnh hưởng.
- Quyền: không có quyền sửa danh mục thì menu ⋮ chỉ còn Xem sổ cái và nút chính ẩn.

### Cần từ phía server

`tree/children` trả thêm số dư mỗi nút khi bật `show_balance_in_coa` (B4 hoặc B9, tính cả nhánh như ERPNext
`get_children` với `get_balance`); một API tìm trả nút kèm đường đi để điện thoại hiện dòng phụ.

## 2. Trình sửa dòng con dùng chung

### Mục đích

Một thành phần sửa bảng dòng con cho mọi danh mục và chứng từ kế toán, thay cho việc mỗi màn tự viết. Biểu mẫu khách hàng
đang mất ô hạn mức công nợ vì dòng con chưa có chỗ hiện; thành phần này trả lại.

### Thành phần

`LinesEditor`, tổng quát hoá từ `PriceLinesEditor` và giữ mọi hành vi của nó (bảng khi rộng từ 40rem, thẻ khi hẹp hơn,
Enter nhảy xuống dòng dưới, lỗi theo vị trí dòng). Khai báo mỗi cột: ô, nhãn, độ rộng, kiểu ô (chọn danh mục, tiền,
phần trăm, số, ngày, chọn cố định, công tắc, chỉ đọc), điều kiện hiện theo dòng (`depends_on`), điều kiện chỉ đọc theo
dòng, bộ lọc ô chọn theo dòng và theo đầu chứng từ (`pickWhere` nhận cả dòng lẫn đầu), hàm tự điền khi đổi một ô, ô
thuộc bảng hay chỉ thuộc phần chi tiết dòng. Khai báo bảng: số dòng tối thiểu, tối đa, có chọn nhiều để xoá, có đổi thứ
tự, dòng tổng ở chân.

```text
≥ 40rem
┌───┬──────────────────────┬───────────┬──────────────┬───────────────┬───┐
│ # │ Cột chính            │ Cột       │ Cột          │  Thành tiền   │   │
├───┼──────────────────────┼───────────┼──────────────┼───────────────┼───┤
│ 1 │ [ô chọn            ] │ [  2    ] │ [ 150.000  ] │      300.000  │ ⋮ │
│ 2 │ [ô chọn            ] │ [  1    ] │ [  90.000  ] │       90.000  │ ⋮ │
├───┴──────────────────────┴───────────┴──────────────┴───────────────┴───┤
│ [+ Thêm dòng]                                     Tổng      390.000     │
└──────────────────────────────────────────────────────────────────────────┘

< 40rem (thẻ)
┌──────────────────────────────┐
│ 1  Tên mặt hàng            ⋮ │
│ Số lượng [ 2 ]  Đơn giá [ ]  │
│ Thành tiền         300.000   │
│ 30 % sau 0 ngày kể từ ngày…  │  dòng tóm tắt đọc thành câu (nếu khai báo)
└──────────────────────────────┘
[+ Thêm dòng]  (rộng hết thẻ)
```

Menu ⋮ của dòng: Mở chi tiết dòng, Chèn dòng phía trên, Nhân đôi, Lên, Xuống, Xoá. Bảng có chọn nhiều thì hiện ô chọn ở
đầu dòng và thanh "Xoá n dòng đã chọn". Dòng có nhiều ô hơn số cột vừa bảng (dòng hàng hoá đơn) thì các ô còn lại nằm ở
**chi tiết dòng**: hộp `md` trên máy tính, tấm từ đáy trên điện thoại, có ‹ › để sang dòng trước sau như form dòng của
ERPNext. Bảng ít ô thì không có chi tiết dòng.

Bảng tối đa một dòng (giai đoạn 1 chỉ một công ty: dòng tài khoản đối tượng, hạn mức công nợ, mặc định mặt hàng, tài
khoản hình thức thanh toán) **không vẽ thành bảng** mà vẽ thành các ô thường trong một nhóm form; lưu vẫn là một dòng.
Để trống mọi ô thì không lưu dòng.

### Áp vào danh mục

Từng chỗ dưới đây đủ ô giai đoạn 1 của bảng dòng tương ứng trong bảng trường khai báo.

**Mẫu thuế bán, mẫu thuế mua** (dòng `taxes`): cột Cách tính (`charge_type`), Dòng tham chiếu (`row_id`, hiện khi tính
trên dòng trước), Tài khoản thuế (`account_head`), Thuế suất (`rate`), Tiền thuế (`tax_amount`, chỉ sửa khi Thực tế),
Diễn giải. Chi tiết dòng: Trung tâm chi phí, Đã gồm trong đơn giá (`included_in_print_rate`); phía mua thêm Tính thuế
cho (`category`) và Cộng hay trừ (`add_deduct_tax`) lên bảng. Hành vi theo `setup_tax_filters` của ERPNext:

- chưa chọn Cách tính thì ô tài khoản khoá, gợi ý "Chọn cách tính trước";
- ô tài khoản lọc công dụng Thuế, Chịu phí và gốc Chi phí (bán) hoặc Doanh thu, Định giá (mua), nút lá;
- chọn tài khoản thì điền Thuế suất từ `tax_rate` của tài khoản và Diễn giải bằng tên tài khoản nếu Diễn giải trống;
- Cách tính Thực tế thì Thuế suất về 0 và khoá, Tiền thuế mở; cách khác thì ngược lại;
- dòng đầu không được chọn cách tính trên dòng trước; `row_id` mặc định là dòng liền trên, phải nhỏ hơn số thứ tự
  dòng; đổi thứ tự dòng mà làm `row_id` sai thì dòng ấy báo lỗi tại chỗ;
- "Đã gồm trong đơn giá" khoá khi Thực tế (và khi `category` là Giá trị kho ở phía mua).

**Mẫu điều khoản thanh toán** (dòng `terms`): cột Điều khoản (`payment_term`), Tỷ lệ (`invoice_portion`), Tính hạn theo,
Số ngày, Số tháng (hiện theo kiểu tính hạn), Hình thức thanh toán. Chi tiết dòng: Diễn giải, Kiểu chiết khấu, Chiết khấu,
Tính hạn chiết khấu theo, Thời hạn chiết khấu. Chọn điều khoản thì chép mọi ô `fetch_from` từ điều khoản (vẫn sửa được
như ERPNext). Chân bảng hiện "Tổng tỷ lệ 100 %"; khác 100 % thì chữ màu lỗi và Lưu báo lỗi. Thẻ trên điện thoại có câu
tóm tắt "30 % sau 0 ngày kể từ ngày hoá đơn".

**Thuế theo mặt hàng** (Item Tax Template, dòng `taxes`): Loại thuế (`tax_type`, tài khoản lọc Thuế, Chịu phí, Doanh
thu, Chi phí, nút lá như `item_tax_template.js`), Thuế suất, Không áp dụng (`not_applicable`; bật thì thuế suất khoá).

**Hình thức thanh toán** (dòng `accounts`, một dòng): ô "Tài khoản mặc định", lọc công dụng Ngân hàng, Tiền mặt hoặc
Phải thu, nút lá (`mode_of_payment.js`).

**Khách hàng, nhóm khách hàng** (nhóm form "Kế toán"): dòng `accounts` một dòng thành hai ô "Tài khoản phải thu riêng"
(lọc Phải thu, gốc Tài sản) và "Tài khoản nhận trả trước riêng" (lọc Phải thu, gốc Nợ phải trả; hiện khi công ty bật ghi
trả trước vào tài khoản riêng); dòng `credit_limits` một dòng thành ô "Hạn mức công nợ" (`MoneyInput`, để trống là không
giới hạn; làm bằng `LinesEditor` kiểu `single`, vẫn lưu ở bảng con), còn `overdue_billing_threshold` chỉ hiện khi Cài đặt bật `enable_overdue_billing_threshold`. Khách hàng có
thêm `payment_terms`, `is_frozen`, `on_hold`, `release_date` (hiện khi `on_hold`); nhóm khách có `payment_terms`. Ô để
trống có chữ mờ nói giá trị thừa hưởng: "Theo nhóm: 1311" hoặc "Theo công ty: 131".

**Nhà cung cấp, nhóm nhà cung cấp**: dòng `accounts` như khách hàng nhưng lọc ngược: tài khoản phải trả (Phải trả, gốc Nợ
phải trả), trả trước riêng (Phải trả, gốc Tài sản); không có hạn mức. Nhà cung cấp có `payment_terms`, `is_frozen`,
`on_hold`, và `hold_type`, `release_date` hiện khi tạm giữ; nhóm nhà cung cấp có `payment_terms`.

**Mặt hàng, nhóm hàng** (nhóm form "Kế toán"): `item_defaults` / `item_group_defaults` một dòng thành các ô Tài khoản
doanh thu (gốc Doanh thu), Tài khoản chi phí (gốc Chi phí), Trung tâm chi phí bán, Trung tâm chi phí mua, Nhà cung cấp
mặc định, Bảng giá mặc định, Tài khoản chiết khấu. Các ô `vf_*` chỉ đọc của bảng trường không thành ô riêng mà thành chữ
mờ trong ô trống ("Theo nhóm hàng Cà phê: 5111"). Dòng `taxes` là bảng nhiều dòng: Mẫu thuế theo mặt hàng, Áp dụng từ
ngày, Giá thuần từ, Giá thuần đến. Mặt hàng có thêm `max_discount`.

### Trạng thái

- Rỗng: bảng chưa có dòng hiện một dòng chữ mờ "Chưa có dòng nào" và nút Thêm dòng, không `EmptyState` to.
- Lỗi: lỗi ô tô viền ô đó; thẻ trên điện thoại có lỗi thì cả thẻ có chữ lỗi ở đầu thẻ ("Dòng 3: thiếu tài khoản").
- Quyền: form chỉ đọc thì bảng là bảng hiển thị, không ô nhập, không ⋮.

## 3. Cài đặt kế toán

> **Đã thay (2026-11-28)** bằng mục "Làm lại (2026-11-28): trang Cài đặt hệ thống › Kế toán" ở đầu tài liệu. Phần dưới giữ làm lịch sử; chỗ nào khác mục Làm lại thì theo mục Làm lại, trừ "Cần từ phía server".

### Mục đích

Trang System settings › Kế toán (đã có ba tab Công ty, Thiết lập, Sơ đồ tài khoản). Thiết kế lại cách xếp ô, thêm tab
Khoá sổ và màn nạp hệ thống tài khoản có xem trước. Quyền `accounting.settings`: `read` xem, `update` sửa.

### Bố cục

```text
1440 / 1024
┌ Cài đặt hệ thống › Kế toán ────────────────────────────────────────────────┐
│ [Công ty] [Thiết lập] [Sơ đồ tài khoản] [Khoá sổ]                          │
├────────────────────────────────────────────────────────────────────────────┤
│ Công nợ                                                                    │
│  Tài khoản phải thu mặc định [1311 Phải thu KH trong nước ▾]  Phải trả [▾] │
│  Hạn mức công nợ mặc định [        ]   Mẫu điều khoản mặc định [▾]         │
│ Doanh thu và chi phí                                                       │
│  …                                                                         │
└──────────────────────────────────────────── [Huỷ thay đổi] [Lưu] (SaveBar) ┘

768: hai cột ô thành một cột ở nhóm có ô dài.  390: một cột, tab cuộn ngang (ScrollTabs).
```

Mỗi tab một form, `SaveBar` nổi khi có thay đổi, rời tab khi chưa lưu thì hỏi như mọi form.

### Tab Công ty

Đủ ô giai đoạn 1 của Company, xếp theo nhóm. Mọi ô tài khoản lọc nút lá, đúng công ty, theo `setup_queries` của
`company.js`:

- **Chung**: `default_currency` (chỉ đọc, VND), `cost_center` (trung tâm chi phí mặc định, nút lá). Hai ô
  `create_chart_of_accounts_based_on`, `chart_of_accounts` thuộc tab Sơ đồ tài khoản, không lặp ở đây.
- **Công nợ**: `default_receivable_account` (công dụng Phải thu), `default_payable_account` (Phải trả), `credit_limit`,
  `payment_terms`.
- **Doanh thu và chi phí**: `default_income_account` (gốc Doanh thu), `default_expense_account` (gốc Chi phí),
  `default_discount_account`, `write_off_account`, `bank_charges_account` (gốc Chi phí).
- **Làm tròn**: `round_off_account`, `round_off_cost_center` (nút lá), `round_off_for_opening`.
- **Tiền**: `default_cash_account` (công dụng Tiền mặt), `default_bank_account` (Ngân hàng).
- **Trả trước và đối trừ**: công tắc `book_advance_payments_in_separate_party_account`; bật thì hiện
  `default_advance_received_account` (Phải thu, gốc Nợ phải trả), `default_advance_paid_account` (Phải trả, gốc Tài sản)
  và `reconcile_on_advance_payment_date`; tắt thì các ô ấy ẩn nhưng giữ giá trị. `reconciliation_takes_effect_on` luôn
  hiện.
- `accounts_frozen_till_date` và `role_allowed_for_frozen_entries` nằm ở tab Khoá sổ.

Ô tài khoản đang trống mà bộ nạp có thể điền (theo số hiệu Thông tư 99) thì có dòng gợi ý "Bộ nạp gợi ý 5111" với nút
Dùng.

### Tab Thiết lập

Đủ 18 ô giai đoạn 1 của Accounts Settings, nhóm theo tab ERPNext gộp lại thành nhóm form:

- **Hoá đơn và thanh toán**: `check_supplier_invoice_uniqueness`, `unlink_payment_on_cancellation_of_invoice`,
  `confirm_before_resetting_posting_date`, `enable_discounts_and_margin`, `preview_mode`.
- **Thuế**: `add_taxes_from_item_tax_template`, `add_taxes_from_taxes_and_charges_template`, `round_row_wise_tax`,
  `book_tax_discount_loss`.
- **Hạn mức và quá hạn**: `credit_controller` (chọn vai trò), `enable_overdue_billing_threshold`;
  `role_allowed_to_bypass_overdue_billing` hiện khi bật.
- **Sổ và báo cáo**: `show_balance_in_coa`, `merge_similar_account_heads`, `ignore_is_opening_check_for_reporting`,
  `default_ageing_range` (ô chữ "30, 60, 90, 120", kiểm là dãy số tăng), hai ô độ dài ghi chú.

Công tắc dùng `TouchSwitch`, mỗi công tắc một dòng giải thích ngắn bằng tiếng Việt dưới nhãn (ERPNext có mô tả cho hầu
hết ô này).

### Tab Sơ đồ tài khoản (nạp hệ thống tài khoản)

```text
┌ Sơ đồ tài khoản ───────────────────────────────────────────────────────────┐
│ Hệ thống đang có 188 tài khoản, chưa có bút toán.                          │
│ Nạp lại sẽ xoá hệ thống hiện tại.                                          │
│                                                                            │
│ ( ) Mẫu có sẵn   [Thông tư 99/2025 ▾]                                      │
│ ( ) Từ tệp       [Chọn tệp CSV hoặc Excel]   Tải tệp mẫu                   │
│                                                        [Xem trước]         │
├────────────────────────────────────────────────────────────────────────────┤
│ Xem trước: 190 tài khoản, 5 gốc            2 lỗi                           │
│ ┌ Lỗi ───────────────────────────────────────────────────────────────────┐ │
│ │ Dòng 14  "3388 Phải trả khác": cha "338" không phải nhóm               │ │
│ │ Dòng 52  "711 Thu nhập khác": thiếu loại gốc                            │ │
│ └────────────────────────────────────────────────────────────────────────┘ │
│ [cây xem trước, chỉ đọc, cùng khung mục 1]                                 │
│                                            [Nạp hệ thống tài khoản] (khoá) │
└────────────────────────────────────────────────────────────────────────────┘
```

- Hai nguồn như Chart of Accounts Importer của ERPNext: mẫu đi kèm app, hoặc tệp CSV/Excel theo tệp mẫu tải về.
- "Xem trước" gửi tệp lên để server kiểm, không ghi gì; kết quả là cây chỉ đọc cùng khung mục 1 và danh sách lỗi theo số
  dòng tệp: thiếu gốc, thiếu loại gốc, số trùng, cha không có, cha không phải nhóm, vòng lặp. Bấm một lỗi thì cây cuộn
  tới dòng ấy.
- Còn lỗi thì nút "Nạp hệ thống tài khoản" khoá. Hết lỗi thì nút mở; bấm thì hộp xác nhận nói rõ sẽ xoá bao nhiêu tài
  khoản cũ, tạo bao nhiêu tài khoản mới, điền những tài khoản mặc định nào.
- Đã có bút toán (`LedgerProbe` trả "có") thì cả phần nạp ẩn, thay bằng câu "Đã có bút toán nên không nạp lại được. Sửa
  từng tài khoản ở Hệ thống tài khoản." và nút dẫn tới cây.
- Nạp xong: báo số tài khoản đã tạo, tài khoản mặc định đã điền, nút "Mở hệ thống tài khoản".

### Tab Khoá sổ

Ô `accounts_frozen_till_date` ("Khoá sổ đến hết ngày") và `role_allowed_for_frozen_entries` ("Vai trò được ghi vào kỳ đã
khoá"). Dưới ô ngày có câu giải thích: chứng từ có ngày hạch toán từ ngày này trở về trước không ghi, không huỷ được, trừ
người có vai trò trên. Đổi ngày khoá sổ về trước ngày đang đặt (mở lại kỳ đã khoá) thì hỏi xác nhận. Ba thay đổi gần
nhất lấy từ nhật ký hệ thống hiện dưới form với liên kết tới Nhật ký. Kỳ kế toán và phiếu kết chuyển là giai đoạn 2 (mục
13 của thiết kế kế toán) và sẽ thêm vào tab này; giai đoạn 1 không có chỗ trống cho chúng.

### Trạng thái

- Đang tải: xương form theo nhóm.
- Lỗi lưu: lỗi gắn từng ô; tài khoản không hợp lệ (sai công dụng, là nhóm) báo tại ô.
- Quyền: chỉ có `read` thì form chỉ đọc, phần nạp ẩn, tab Khoá sổ chỉ hiện ngày.

### Cần từ phía server

API xem trước nạp hệ thống tài khoản (kiểm, không ghi, trả cây và lỗi theo dòng tệp) và tệp mẫu CSV/Excel. Bộ nạp B2 đã
kiểm các lỗi này lúc nạp; chỉ cần tách bước kiểm ra.

## 4. Khung chứng từ kế toán

Bốn loại chứng từ (hoá đơn bán, hoá đơn mua, chứng từ thanh toán, phiếu kế toán) dùng chung một khung. Mục 5 đến 7 chỉ
ghi phần riêng.

### Danh sách

`DataTable` theo luật bảng: cột đầu là số chứng từ (đậm), cột Trạng thái, cột ngày hạch toán, đối tượng, số tiền căn
phải, thêm cột riêng từng loại. Bộ lọc chip: trạng thái, khoảng ngày, đối tượng, "Quá hạn" (hoá đơn). Nút chính "Tạo …".
Điện thoại: `renderCard` hai dòng: số và nhãn trạng thái; đối tượng, ngày, số tiền.

### Ngăn chứng từ

Mở trong `RouteDrawer` cỡ lớn nhất, nội dung là `RecordPage`.

```text
1440
┌──────────────────────────────────────────────────────────────────────────────────┐
│ HĐ-2026-00316  [Trả một phần] Quá hạn           [Ghi nhận thanh toán] [⋯]  [⤢] [×]│
│ Hanbit Coffee Distribution Co.                                                   │
│ [Chi tiết] [Thanh toán] [Bút toán] [Nhật ký]                                     │
├──────────────────────────────────────────────────────┬───────────────────────────┤
│ phần chính (form hoặc xem)                           │ Số tiền                   │
│                                                      │  Tổng thanh toán 33.000.000│
│                                                      │  Đã trả          10.000.000│
│                                                      │  Còn nợ          23.000.000│
│                                                      │  Hạn 18/12/2026  Quá hạn   │
│                                                      │ Đối tượng                 │
│                                                      │ Liên quan                 │
│                                                      │ Tệp đính kèm              │
│                                                      │ Bình luận                 │
└──────────────────────────────────────────────────────┴───────────────────────────┘

1024: ngăn rộng gần hết màn, cột phải giữ 320 px nếu thân ngăn còn đủ chỗ cho bảng dòng ở dạng bảng; không đủ thì
cột phải xuống dưới phần chính.
768 và 390: trọn màn; đầu ngăn rút còn số, nhãn, nút chính và ⋯; tab cuộn ngang; cột phải thành các khối dưới phần
chính, riêng khối Số tiền lên đầu thân ngăn dạng một dải ba số.
```

Đầu ngăn dính khi cuộn. Đúng một nút chính theo trạng thái; mọi thao tác khác vào ⋯. Nháp mở ở dạng form có `SaveBar`;
từ Đang duyệt trở đi là dạng xem. Khối "Liên quan" ở cột phải liệt kê chứng từ gắn với chứng từ này (thanh toán của hoá
đơn, hoá đơn trả hàng, hoá đơn gốc, phiếu đảo), mỗi dòng mở ngăn chồng lên. Không có khối người tạo, người sửa.

### Tab Bút toán

Thay nút "Xem ▸ Sổ Kế toán" của ERPNext. Đã duyệt: bảng dòng sổ cái của chứng từ (Tài khoản, Đối tượng, Trung tâm chi
phí, Nợ, Có, Diễn giải) và dòng tổng Nợ bằng Có; dưới bảng có "Mở trong Sổ cái chi tiết" (cần quyền báo cáo). Nháp: tab
tên "Bút toán (xem trước)", server dựng bút toán mà không ghi; bút toán chưa cân hoặc thiếu tài khoản thì hiện lỗi đó
thay bảng. Chứng từ đã huỷ hiện cả dòng gốc và dòng đảo, dòng đảo chữ mờ.

### Chuyển trạng thái

- Nút chính khi Nháp là bước của quy trình (gửi duyệt, hoặc duyệt thẳng khi loại không có luồng duyệt). Bước sang Đã
  duyệt là ghi sổ: hộp xác nhận nói "Ghi sổ … Sau khi ghi, muốn sửa phải huỷ rồi nhân bản." Khi Cài đặt bật
  `preview_mode` (cổng ghi sổ kiểm ngay lúc lưu, chưa ghi), lỗi bút toán hiện ngay khi lưu nháp, gắn vào tab Bút toán
  (xem trước), thay vì đợi tới lúc duyệt.
- Ngày hạch toán cũ hơn hôm nay mà chưa bật "Cho sửa ngày giờ hạch toán" và Cài đặt bật
  `confirm_before_resetting_posting_date`: hỏi "Đặt ngày hạch toán về hôm nay?" như ERPNext.
- Ngày hạch toán nằm trong kỳ đã khoá: server từ chối (`ACCOUNTING_*`), hộp lỗi ghi ngày khoá sổ và vai trò được phép.
- Huỷ: hộp xác nhận liệt kê thứ sẽ bị ảnh hưởng (thanh toán đang đối trừ vào hoá đơn sẽ bị gỡ nếu bật
  `unlink_payment_on_cancellation_of_invoice`; không bật thì báo phải gỡ trước).
- "Sửa" ở ⋯ của chứng từ đã duyệt là Huỷ rồi Nhân bản trong một thao tác, như quy trình chung.

### Trạng thái

- Rỗng: danh sách chưa có chứng từ thì `EmptyState` với nút tạo; có bộ lọc mà không ra thì nói bộ lọc nào đang bật.
- Đang tải: xương đầu ngăn, tab, bảng dòng.
- Lỗi: như quy ước chung; lỗi dòng cuộn tới dòng và mở chi tiết dòng nếu ô lỗi nằm ở đó.
- Quyền: theo `doc.<loại>` và phạm vi dữ liệu; tab Bút toán cần thêm `accounting.reports.view`, thiếu thì tab ẩn.

## 5. Hoá đơn bán và hoá đơn mua (cả trả hàng)

### Mục đích

Lập, duyệt (ghi sổ), theo dõi thanh toán của hoá đơn bán và hoá đơn mua, lập hoá đơn trả hàng và hoá đơn điều chỉnh tăng.

### Danh sách

Cột: Số, Trạng thái (kèm "Quá hạn"), Ngày hạch toán, Khách hàng (Nhà cung cấp), Hạn thanh toán, Tổng thanh toán, Còn
nợ. Hoá đơn mua thêm Số hoá đơn nhà cung cấp và nhãn "Tạm giữ". Chip lọc nhanh: Chưa trả, Quá hạn, Nháp. Hoá đơn trả
hàng có số tiền âm.

### Tab và nhóm ô

Ba tab nội dung cộng Nhật ký, thay sáu tab của ERPNext: **Chi tiết**, **Thanh toán**, **Bút toán**, **Nhật ký**. Địa
chỉ, liên hệ, thông tin thêm của ERPNext gộp vào nhóm "Thông tin thêm" cuối tab Chi tiết, gập sẵn.

Tab Chi tiết, hoá đơn bán (đủ ô giai đoạn 1 của mục 1.1 bảng trường hoá đơn):

- **Đầu hoá đơn**: Loại hoá đơn (điều khiển phân đoạn: Bán, Trả hàng, Điều chỉnh tăng; tương ứng `is_return`,
  `is_debit_note`, hai cờ loại trừ nhau theo `depends_on`), `customer` (bắt buộc), `posting_date`, `set_posting_time`
  (chỉ khi Nháp; bật mới sửa được ngày và `posting_time`), `due_date`, `return_against` (hiện khi Trả hàng hoặc Điều
  chỉnh tăng; chỉ đọc khi tạo từ hoá đơn gốc), `update_outstanding_for_self` (hiện khi trả hàng có hoá đơn gốc).
- **Dòng hàng** (`items`, mục 1.2): bảng cột STT, Mặt hàng, Số lượng, Đơn vị tính, Đơn giá, Chiết khấu %, Thành tiền,
  ⋮. Chi tiết dòng: Tên, Mô tả, Đơn vị tính, Hệ số quy đổi và Số lượng theo đơn vị kho (hiện khi đơn vị khác đơn vị kho),
  Đơn giá theo bảng giá (chỉ đọc), Loại và Mức cộng thêm, Đơn giá sau cộng thêm (khi bật `enable_discounts_and_margin`),
  Tiền chiết khấu, Tài khoản doanh thu, Trung tâm chi phí, Mẫu thuế theo mặt hàng, và chỉ đọc: Đơn giá thuần, Thành tiền
  thuần, Chiết khấu thêm đã phân bổ.
- **Thuế**: `taxes_and_charges` (mẫu thuế bán), bảng `taxes` cùng cột với mẫu thuế ở mục 2 cộng ba cột chỉ đọc Tiền
  chịu thuế, Tiền thuế, Cộng dồn. Dưới bảng là dòng gập "Thuế theo từng dòng hàng" (chỉ đọc, từ `item_wise_tax_details`).
- **Tổng** (khối căn phải dưới bảng thuế): Tổng số lượng, Tổng tiền hàng, Tổng thuần; Chiết khấu thêm tính trên, Chiết
  khấu thêm %, Tiền chiết khấu thêm, `is_cash_or_non_trade_discount` (hiện khi tính trên Tổng thanh toán); Tổng thuế và
  phí; **Tổng thanh toán**; Không làm tròn; Chênh lệch làm tròn và Tổng làm tròn (ẩn khi không làm tròn); Bằng chữ; Tổng
  trả trước đã cấn; **Còn nợ**. Chỉ ba ô chiết khấu thêm và công tắc làm tròn sửa được, còn lại chỉ đọc.
- **Kế toán** (gập sẵn khi Nháp mới): `debit_to` (bắt buộc), `cost_center`, `use_company_roundoff_cost_center`,
  `remarks`.
- **Thông tin thêm** (gập): `customer_name`, `tax_id`, `company_tax_id`, `territory`, `selling_price_list`, `po_no`,
  `po_date`, địa chỉ khách, người liên hệ, địa chỉ công ty (các ô chụp từ khách hàng là chỉ đọc).

Tab Thanh toán:

- **Điều khoản**: `payment_terms_template` và bảng `payment_schedule` (mục 1.5), ẩn khi Trả hàng. Bảng lịch cột Điều
  khoản, Hạn thanh toán, Tỷ lệ %, Số tiền, Hình thức, và khi đã duyệt thêm Đã trả, Còn lại; đợt quá hạn còn tiền có chữ
  "Quá hạn" đỏ. Chi tiết dòng: Diễn giải, chiết khấu trả sớm và hạn hưởng (hiện khi có chiết khấu), các ô chép từ điều
  khoản (chỉ đọc).
- **Tiền trả trước**: `allocate_advances_automatically` (Tự cấn tiền trả trước), `only_include_allocated_payments` (hiện
  khi bật tự cấn), nút "Lấy tiền trả trước" (khi tắt tự cấn) và bảng `advances` (mục 1.4): Chứng từ thanh toán, Ghi chú,
  Số tiền trả trước (chỉ đọc), Số cấn trừ (sửa được). Bảng không thêm dòng tay; dòng chỉ đến từ nút Lấy hoặc tự cấn.
- Khi đã duyệt: bảng "Các lần thanh toán" chỉ đọc lấy từ sổ công nợ (chứng từ, ngày, số tiền), mỗi dòng mở ngăn.

Hoá đơn mua khác hoá đơn bán ở các ô sau (mục 1.7 đến 1.10):

- Đầu: `supplier`, `bill_no`, `bill_date` (Số, Ngày hoá đơn nhà cung cấp, đứng ngay sau nhà cung cấp vì kế toán nhập từ
  hoá đơn giấy), Loại hoá đơn chỉ có Mua và Trả hàng.
- **Trả ngay** (`is_paid`): công tắc trong nhóm Đầu; bật thì hiện `mode_of_payment`, `cash_bank_account` (lọc Tiền mặt,
  Ngân hàng, gốc Tài sản), `paid_amount`, và tab Thanh toán ẩn nhóm Điều khoản. Nhóm Xoá nợ (`write_off_amount`; tài
  khoản và trung tâm chi phí xoá nợ hiện khi số tiền khác 0).
- Dòng hàng: Tài khoản chi phí thay tài khoản doanh thu.
- Dòng thuế: thêm cột Tính thuế cho, Cộng hay trừ; khối tổng thêm Thuế và phí cộng thêm, Thuế và phí trừ bớt.
- Kế toán: `credit_to` (Phải trả, nút lá).
- **Tạm giữ** (sau khi duyệt, không áp cho trả hàng): ⋯ có "Tạm giữ thanh toán" mở hộp hai ô `release_date` (sau hôm
  nay) và `hold_comment`; đang giữ thì đầu ngăn có chữ "Tạm giữ đến 30/11/2026" và ⋯ có "Bỏ tạm giữ", "Đổi ngày mở".

### Hành vi phía trình duyệt

Theo `sales_invoice.js`, `purchase_invoice.js`, `taxes_and_totals.js`:

- **Bộ lọc ô chọn**: `debit_to` công dụng Phải thu, nút lá; `credit_to` Phải trả, nút lá; tài khoản doanh thu gốc Doanh
  thu, nút lá; tài khoản chi phí gốc Chi phí (hoặc tài sản khi là hàng nhập kho, giai đoạn Kho); trung tâm chi phí nút lá;
  `return_against` hoá đơn đã duyệt, không phải trả hàng, cùng khách (nhà cung cấp); `taxes_and_charges` mẫu của công ty;
  mặt hàng còn dùng.
- **Chọn khách hàng** (nhà cung cấp): gọi server lấy chi tiết đối tượng rồi điền `customer_name`, `tax_id`, `debit_to`
  (tài khoản riêng của khách, không có thì công ty), `selling_price_list`, `payment_terms_template`, `territory`, địa chỉ,
  liên hệ; tính lại hạn thanh toán. Đối tượng đang bị chặn (`on_hold`, `is_frozen`) thì báo ngay dưới ô. Đổi khách khi đã
  có dòng hàng thì đơn giá theo bảng giá mới được lấy lại.
- **Chọn mặt hàng khi chưa chọn đối tượng**: báo "Chọn khách hàng trước" và không thêm dòng, như ERPNext.
- **Chọn mặt hàng**: gọi server lấy chi tiết mặt hàng rồi điền tên, mô tả, đơn vị, số lượng 1, đơn giá theo bảng giá,
  tài khoản doanh thu (chi phí), trung tâm chi phí, mẫu thuế theo mặt hàng (thứ tự mặt hàng, nhóm hàng, công ty). Khi bật
  `add_taxes_from_item_tax_template`, tài khoản thuế của mẫu theo mặt hàng chưa có trong bảng thuế thì thêm dòng thuế.
- **Thêm dòng hàng ở hoá đơn mua**: dòng mới chép tài khoản chi phí và trung tâm chi phí của dòng đầu.
- **Đổi trung tâm chi phí ở đầu hoá đơn**: chép xuống mọi dòng hàng.
- **Sửa số lượng, đơn giá, chiết khấu, dòng thuế, chiết khấu thêm**: tính lại toàn bộ ngay trong trình duyệt bằng cùng
  hàm tính của server; sửa đơn giá tay thì xoá chiết khấu và cộng thêm theo `taxes_and_totals`. Không đợi server.
- **Chọn mẫu thuế**: thay bảng thuế bằng dòng của mẫu (hỏi trước nếu bảng đang có dòng sửa tay).
- **Đổi ngày hạch toán** (hoặc `bill_date` ở hoá đơn mua): tính lại hạn thanh toán và lịch từ mẫu điều khoản.
- **Chọn mẫu điều khoản**: dựng lại lịch thanh toán từ mẫu và tổng làm tròn.
- **Sửa hạn thanh toán tay**: lịch một dòng thì sửa luôn hạn của dòng ấy; lịch nhiều dòng thì hỏi "Xoá mẫu điều khoản
  và lịch thanh toán để dùng hạn này?" như ERPNext.
- **Tổng thay đổi khi đã có lịch**: số tiền các đợt tính lại theo tỷ lệ.
- **Bật Trả ngay** (mua): xoá mẫu điều khoản và lịch; `paid_amount` mặc định bằng số còn phải trả; chọn hình thức thanh
  toán thì điền tài khoản tiền mặc định của hình thức.
- **Tự cấn tiền trả trước**: bật thì gọi server lấy khoản trả trước theo thứ tự cũ trước và điền bảng; tắt thì giữ bảng.

### Thao tác

Nút chính theo trạng thái: Nháp là bước quy trình (ghi sổ khi sang Đã duyệt); Đã duyệt còn nợ là "Ghi nhận thanh toán"
(mở chứng từ thanh toán mới, mục 6); Đã trả thì không có nút chính. Menu ⋯: Tạo hoá đơn trả hàng (mở hoá đơn trả hàng
mới chép dòng gốc với số lượng âm, khoá dòng gốc), Tạo hoá đơn điều chỉnh tăng (bán), Gỡ đối trừ (khi có thanh toán đã
cấn, mục 7), Tạm giữ (mua), Nhân bản, Sửa, Huỷ.

### Hạn mức công nợ

Hoá đơn bán vượt hạn mức thì server từ chối khi ghi sổ. Hộp lỗi ghi công nợ hiện tại, hoá đơn này, hạn mức, phần vượt.
Người có vai trò `credit_controller` thấy thêm nút "Vẫn ghi sổ"; người khác thấy câu "Nhờ người có vai trò … ghi sổ". Cột
phải khối Đối tượng hiện "Hạn mức còn lại" khi khách có hạn mức.

### Bố cục điện thoại

Dòng hàng là thẻ: tên mặt hàng, số lượng × đơn giá, thành tiền; chạm thẻ là mở chi tiết dòng (tấm từ đáy). Thuế là danh
sách thẻ gọn. Khối Tổng nằm cuối tab, còn **Tổng thanh toán** luôn hiện ở dải trên `SaveBar` khi Nháp, chạm để mở khối
tổng đầy đủ.

### Trạng thái

- Rỗng: hoá đơn mới chưa có dòng thì bảng dòng có "Chọn khách hàng rồi thêm mặt hàng".
- Lỗi thường gặp có chữ riêng: thiếu tài khoản doanh thu ở dòng (chỉ ra mặt hàng nào chưa khai tài khoản và nút mở mặt
  hàng), tổng lịch thanh toán khác tổng hoá đơn, số hoá đơn nhà cung cấp trùng (ghi số hoá đơn đã có, mở được).
- Quyền: như khung chứng từ; nút "Ghi nhận thanh toán" chỉ hiện khi người xem tạo được chứng từ thanh toán.

## 6. Chứng từ thanh toán

### Mục đích

Ghi tiền thu của khách, tiền chi cho nhà cung cấp và chuyển tiền giữa các tài khoản tiền của công ty; phân bổ tiền vào
hoá đơn; phần chưa phân bổ thành tiền trả trước.

### Danh sách

Cột: Số, Trạng thái, Kiểu (Thu, Chi, Chuyển nội bộ, ba nhãn chữ trung tính), Ngày, Đối tượng, Số tiền, Chưa phân bổ, Số
chứng từ ngân hàng. Nút chính "Tạo chứng từ thanh toán" có menu ba kiểu.

### Nhóm ô

Đủ ô giai đoạn 1 của mục 3.1 đến 3.4 bảng trường sổ và thanh toán:

- **Kiểu**: `payment_type` là điều khiển phân đoạn Thu tiền, Chi tiền, Chuyển nội bộ; `posting_date`; `mode_of_payment`.
- **Đối tượng** (ẩn khi Chuyển nội bộ): `party_type` phân đoạn Khách hàng, Nhà cung cấp; `party`; `party_name` chỉ đọc;
  `party_bank_account`.
- **Tiền**: `bank_account` (tài khoản ngân hàng công ty, khi Thu, Chi); `paid_from` và `paid_to` (bắt buộc, hiện theo
  `depends_on` của bảng trường); `paid_from_bank_account`, `paid_to_bank_account` chỉ đọc khi Chuyển nội bộ;
  `paid_amount` nhãn "Số tiền" (một tiền tệ nên `received_amount` luôn bằng và ẩn); `reference_no`, `reference_date`
  (bắt buộc khi một trong hai tài khoản là Ngân hàng; dấu sao hiện ngay khi điều kiện đúng); `cost_center`.
- **Phân bổ** (`references`, mục 3.2): bảng cột Loại, Chứng từ, Hạn, Tổng, Còn nợ, Phân bổ (sửa được), ⋮. Chi tiết dòng:
  Đợt thanh toán (`payment_term`, bắt buộc khi hoá đơn có lịch nhiều đợt và cài đặt phân bổ theo đợt), Còn nợ của đợt,
  Số hoá đơn nhà cung cấp, Tài khoản công nợ, chiết khấu trả sớm (chỉ đọc). Dưới bảng: nút "Lấy chứng từ còn nợ"; ba số
  Tổng đã phân bổ, Chưa phân bổ, Chênh lệch.
- **Khấu trừ** (`deductions`, mục 3.3): bảng Tài khoản, Trung tâm chi phí, Số tiền, Diễn giải; nút "Xoá sổ phần chênh".
  Nhóm gập khi trống.
- **Thuế** (hiện khi có đối tượng; gập): mẫu thuế bán hoặc mua theo loại đối tượng, bảng `taxes` (mục 3.4) cùng khuôn
  bảng thuế mục 2, thêm cột Đã gộp trong số tiền.
- **Diễn giải**: `custom_remarks` (công tắc tự nhập); `remarks` chỉ đọc khi tắt (server tự sinh).
- **Khác**: `is_opening` (hiện khi công ty ghi trả trước vào tài khoản riêng).

```text
1440, phần chính
┌ Kiểu [Thu tiền|Chi tiền|Chuyển nội bộ]  Ngày [27/11/2026]  Hình thức [Chuyển khoản ▾] ┐
│ Đối tượng [Khách hàng|Nhà cung cấp]  [Đại lý cà phê Kim Ngân ▾]                       │
│ Từ tài khoản [1311 Phải thu KH ▾]   Vào tài khoản [1121 Tiền gửi VND ▾]              │
│ Số tiền [ 50.000.000 ]   Số UNC [ 0458 ]  Ngày UNC [27/11/2026]                       │
├ Phân bổ ──────────────────────────────────────────────── [Lấy chứng từ còn nợ] ─────┤
│ Loại       Chứng từ        Hạn          Tổng        Còn nợ      Phân bổ             │
│ Hoá đơn    HĐ-2026-00316   18/12/2026   33.000.000  23.000.000  [23.000.000]     ⋮  │
│ Hoá đơn    HĐ-2026-00341   05/01/2027   40.000.000  40.000.000  [27.000.000]     ⋮  │
│                         Đã phân bổ 50.000.000   Chưa phân bổ 0   Chênh lệch 0      │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

### Hành vi phía trình duyệt

Theo `payment_entry.js`:

- **Đổi kiểu**: Thu đặt loại đối tượng Khách hàng, Chi đặt Nhà cung cấp; Chuyển nội bộ xoá đối tượng, tài khoản và bảng
  phân bổ.
- **Chọn hình thức thanh toán**: điền tài khoản tiền mặc định của hình thức vào phía tiền (`paid_to` khi Thu,
  `paid_from` khi Chi).
- **Đổi loại đối tượng**: xoá đối tượng và mọi ô phía sau.
- **Chọn đối tượng**: gọi server lấy chi tiết đối tượng, điền tài khoản công nợ (phía đối tượng), `party_name`, tài khoản
  ngân hàng của đối tượng, tài khoản ngân hàng công ty mặc định và tài khoản tiền nếu trống; xoá bảng phân bổ.
- **Bộ lọc**: `paid_from` khi Thu là Phải thu, khi Chi và Chuyển nội bộ là Tiền mặt, Ngân hàng; `paid_to` ngược lại; nút
  lá. Cột Loại của dòng phân bổ chỉ cho loại hợp với đối tượng (khách: hoá đơn bán, phiếu kế toán; nhà cung cấp: hoá đơn
  mua, phiếu kế toán). Cột Chứng từ lọc đã duyệt, cùng đối tượng, còn nợ.
- **Chọn chứng từ ở dòng phân bổ**: điền Hạn, Tổng, Còn nợ, Tài khoản; Phân bổ mặc định bằng phần chưa phân bổ còn lại,
  không quá Còn nợ.
- **Sửa Số tiền hoặc một ô Phân bổ**: tính lại ngay Đã phân bổ, Chưa phân bổ, Chênh lệch. Chênh lệch khác 0 có màu lỗi và
  chặn ghi sổ.
- **Xoá sổ phần chênh**: thêm dòng khấu trừ bằng phần chênh vào tài khoản xoá nợ và trung tâm chi phí mặc định của công
  ty; không có tài khoản mặc định thì báo và mở Cài đặt kế toán.
- **Ghi nhận thanh toán từ hoá đơn**: chứng từ mới điền sẵn kiểu, đối tượng, tài khoản, một dòng phân bổ là hoá đơn ấy,
  số tiền bằng còn nợ; người dùng chỉ còn chọn tài khoản tiền và số chứng từ ngân hàng.

### Hộp "Lấy chứng từ còn nợ" (hộp `md`)

Ô như hộp của ERPNext: Ngày hạch toán từ (mặc định hôm nay trừ 30 ngày), đến (hôm nay); Hạn từ, đến; Số tiền lớn hơn,
nhỏ hơn; công tắc "Phân bổ số tiền" (mặc định bật: chia số tiền vào chứng từ theo hạn cũ trước). Bấm "Lấy" thì thay bảng
phân bổ. Không có kết quả: "Không có chứng từ còn nợ của {đối tượng} trong khoảng này", hộp giữ nguyên để nới bộ lọc.

### Trạng thái

- Phần chưa phân bổ lớn hơn 0 khi ghi sổ: hộp xác nhận nói phần đó thành tiền trả trước của đối tượng.
- Đối tượng không có chứng từ còn nợ: bảng phân bổ rỗng là bình thường, có chữ "Chưa phân bổ, toàn bộ là tiền trả
  trước".
- Lỗi: số chứng từ ngân hàng thiếu khi có tài khoản ngân hàng; phân bổ vượt còn nợ (server đọc lại còn nợ lúc lưu và báo
  dòng nào đã thay đổi).

## 7. Phiếu kế toán, đảo phiếu, đối trừ, gỡ đối trừ, hoá đơn đầu kỳ, khoá sổ

### 7.1 Phiếu kế toán

Danh sách cột: Số, Trạng thái, Loại phiếu, Ngày, Trả cho / Nhận từ, Tổng số tiền, nhãn "Phiếu đảo" khi là phiếu đảo.

Nhóm ô (đủ ô giai đoạn 1 mục 4.1, 4.2):

- **Đầu**: `voucher_type` (chỉ các loại giai đoạn 1 của bảng trường; loại của giai đoạn sau không hiện), `posting_date`,
  `cheque_no` và `cheque_date` (nhãn "Số, ngày chứng từ ngân hàng"; bắt buộc khi Bút toán ngân hàng), `pay_to_recd_from`,
  `mode_of_payment`, `is_opening`; `write_off_based_on` và `write_off_amount` (chỉ loại Xoá nợ); `bill_no`, `bill_date`,
  `due_date` (gập trong "Thông tin hoá đơn").
- **Dòng** (`accounts`): bảng cột Tài khoản, Loại đối tượng, Đối tượng, Nợ, Có, ⋮. Loại đối tượng và Đối tượng chỉ mở khi
  tài khoản là Phải thu hoặc Phải trả, khi đó bắt buộc; tài khoản khác thì hai ô là gạch ngang. Chi tiết dòng: Trung tâm
  chi phí (bắt buộc với tài khoản doanh thu, chi phí), Tài khoản ngân hàng, Loại và Số chứng từ tham chiếu, Hạn của
  chứng từ tham chiếu (chỉ đọc), Là khoản trả trước, Ghi chú dòng.
- **Chân bảng dính**: Tổng Nợ, Tổng Có, Chênh lệch (màu lỗi khi khác 0).
- **Diễn giải**: `custom_remark`, `remark` (chỉ đọc khi tự sinh); `reversal_of` và `is_system_generated` chỉ đọc, chỉ
  hiện khi có.

Hành vi theo `journal_entry.js`:

- Chọn loại Bút toán ngân hàng hoặc Tiền mặt khi bảng trống: thêm sẵn dòng tài khoản ngân hàng, tiền mặt mặc định của
  công ty.
- Chọn loại Mục mở (bút toán đầu kỳ): đặt `is_opening` Có và có nút "Lấy tài khoản bảng cân đối" điền mọi tài khoản bảng
  cân đối lá vào bảng để nhập số dư.
- Chọn loại Xoá nợ: hiện nút "Lấy hoá đơn còn nợ" theo `write_off_based_on`.
- Ô tài khoản lọc nút lá, đúng công ty. Chọn tài khoản thì điền loại đối tượng theo công dụng (Phải thu là Khách hàng,
  Phải trả là Nhà cung cấp) và tài khoản ngân hàng nếu có.
- Thêm dòng mới: điền sẵn phần chênh vào cột cần để cân (Nợ hay Có).
- Nhập Nợ ở một dòng thì Có của dòng ấy về 0 và ngược lại (server cũng không nhận cả hai).
- Cột Chứng từ tham chiếu lọc chứng từ đã duyệt, còn nợ, đúng tài khoản, đúng đối tượng của dòng. Chọn chứng từ thì điền
  số còn nợ vào cột cần (hoá đơn bán thì Có, hoá đơn mua thì Nợ).
- Tạo mới có ⋯ "Nhập nhanh": hộp `sm` gồm Ngày, Tài khoản Nợ, Tài khoản Có, Số tiền, Diễn giải, tạo phiếu hai dòng.

Phiếu hơn 100 dòng duyệt và huỷ qua hàng đợi (Submission Queue, 12-01): bấm Duyệt hay Huỷ thì máy chủ trả 202, màn hiện
thông báo "Đã xếp hàng", phiếu giữ trạng thái cũ; xong hay lỗi (kể cả lệch Nợ/Có) đều báo trong Hộp thư.

### 7.2 Đảo phiếu

Phiếu đã duyệt, không phải phiếu đảo, chưa có phiếu đảo: ⋯ có "Đảo bút toán". Hộp `sm` hỏi ngày hạch toán của phiếu đảo
(mặc định hôm nay), tạo phiếu Nháp mới đổi Nợ thành Có, `reversal_of` trỏ về phiếu gốc, rồi mở phiếu ấy. Phiếu gốc ở khối
Liên quan có "Phiếu đảo: PKT-…"; phiếu đảo có "Đảo của phiếu: PKT-…". Đã có phiếu đảo thì mục này ẩn.

### 7.3 Đối trừ công nợ

Trang riêng trong phân hệ Kế toán ("Đối trừ công nợ (ghép tiền đã trả vào hoá đơn)"), không phải chứng từ.

```text
1440
┌ Đối trừ công nợ ───────────────────────────────────────────────────────────────────┐
│ [Khách hàng|Nhà cung cấp] [Đối tượng ▾] [TK phải thu 1311 ▾] [TK trả trước ▾]      │
│ ▸ Lọc thêm (ngày, số tiền, giới hạn, trung tâm chi phí, tìm theo số)               │
│                                              [Lấy chứng từ chưa đối trừ]           │
├──────────────────────────────────────┬─────────────────────────────────────────────┤
│ Hoá đơn còn nợ (12)                  │ Thanh toán chưa cấn (3)                     │
│ ☐ HĐ-…316  18/11  33.000.000 23.000.000│ ☐ TT-…238  20/11  Chưa cấn 15.000.000     │
│ ☑ HĐ-…341  05/12  40.000.000 40.000.000│ ☑ TT-…250  25/11  Chưa cấn 40.000.000     │
├──────────────────────────────────────┴─────────────────────────────────────────────┤
│ Đã chọn: hoá đơn 40.000.000   thanh toán 40.000.000   chênh lệch 0        [Ghép]   │
├ Dòng ghép ─────────────────────────────────────────────────────────────────────────┤
│ Hoá đơn      Thanh toán   Số ghép [40.000.000]  Trung tâm chi phí [▾]           ⋮ │
│                                                              [Đối trừ] (nút chính) │
└────────────────────────────────────────────────────────────────────────────────────┘

390: thanh đầu một cột; ba tab [Hoá đơn (12)] [Thanh toán (3)] [Ghép (1)]; dải "Đã chọn …" và nút Ghép dính đáy.
```

Ô đủ giai đoạn 1 mục 5.1 đến 5.4. Hành vi theo `payment_reconciliation.js`:

- Đổi loại đối tượng xoá đối tượng và hai bảng. Chọn đối tượng thì điền tài khoản công nợ và tài khoản trả trước mặc
  định của đối tượng; `default_advance_account` hiện và bắt buộc khi công ty ghi trả trước vào tài khoản riêng.
- Nút chính đổi theo bước như ERPNext: "Lấy chứng từ chưa đối trừ", rồi "Ghép" khi đã chọn ở cả hai bảng, rồi "Đối trừ"
  khi có dòng ghép. Mỗi lúc chỉ một nút chính.
- Hai bảng không thêm, không xoá dòng; chỉ chọn. Dải "Đã chọn" tính tổng và chênh lệch ngay.
- Ghép chia số theo thứ tự cũ trước như ERPNext; Số ghép sửa được nhưng không quá số chưa cấn và số còn nợ. Ghép với
  hoá đơn trả hàng thì hiện thêm ngày hạch toán phiếu ghi có (mặc định hôm nay).
- Giới hạn mặc định 50 hoá đơn, 50 thanh toán; vượt thì cuối bảng ghi "Còn chứng từ khác, tăng giới hạn ở Lọc thêm".
- Đối trừ xong: báo số dòng đã ghép, hai bảng nạp lại.
- Rỗng: "Không có chứng từ chưa đối trừ của {đối tượng}" như ERPNext, kèm gợi ý nới khoảng ngày nếu đang lọc ngày.
- Quyền: cần quyền tạo chứng từ thanh toán (đối trừ sửa liên kết của chứng từ thanh toán, phiếu kế toán).

### 7.4 Gỡ đối trừ

Có ở ⋯ của chứng từ thanh toán và phiếu kế toán đã đối trừ, và của hoá đơn đã được thanh toán. Hộp `md` liệt kê các
khoản đã cấn (Chứng từ, Tài khoản, Số đã cấn) có ô chọn; mở từ hoá đơn thì chỉ liệt kê khoản cấn vào hoá đơn ấy. Nút
"Gỡ đã chọn" có xác nhận. Bản ghi gỡ (Unreconcile Payment) không có màn danh sách riêng; mỗi lần gỡ hiện trong Nhật ký
của cả chứng từ thanh toán và hoá đơn.

### 7.5 Hoá đơn đầu kỳ

Trang "Công nợ đầu kỳ" trong phân hệ Kế toán, theo Opening Invoice Creation Tool:

- Đầu: `invoice_type` phân đoạn Bán, Mua; `create_missing_party` ("Tạo đối tượng nếu chưa có"); `cost_center`.
- Bảng `invoices` (mục 7.2): Đối tượng (bắt buộc khi tắt tạo đối tượng; bật thì cột đổi thành Tên đối tượng), Số hoá
  đơn, Ngày hạch toán, Hạn, Số còn nợ, Ngày hoá đơn nhà cung cấp (chỉ loại Mua); chi tiết dòng: Tài khoản tạm đầu kỳ (công
  dụng Tạm, trống thì lấy của công ty), Tên dòng hàng, Số lượng, Trung tâm chi phí.
- Chân: số hoá đơn, tổng còn nợ. Nút chính "Tạo hoá đơn". Từ 50 hoá đơn chạy qua việc nền, hiện tiến độ; xong hiện danh
  sách hoá đơn đã tạo và dòng lỗi (theo số dòng), dòng lỗi giữ lại trong bảng để sửa và tạo tiếp.
- Đổi loại hoá đơn khi bảng có dòng thì hỏi trước khi xoá bảng.

### 7.6 Kỳ kế toán, phiếu kết chuyển

Giai đoạn 2 theo mục 13 của thiết kế kế toán; bảng trường S3 không có ô giai đoạn 1 cho chúng. Phác: tab Khoá sổ của
Cài đặt kế toán thêm danh sách kỳ kế toán (tên, từ, đến, loại chứng từ bị đóng) và phiếu kết chuyển là một chứng từ có
ngăn như mục 4, nút chính "Kết chuyển", chạy qua việc nền. Không build ở giai đoạn 1.

### 7.7 Ngày khoá sổ

Ô ở tab Khoá sổ (mục 3). Trên chứng từ, chọn ngày hạch toán không quá ngày khoá sổ thì ô ngày báo ngay "Kỳ đã khoá sổ đến
31/10/2026" với người không có vai trò được phép; server vẫn kiểm khi ghi.

## 8. Báo cáo

### Khung chung

```text
1440
┌ Sổ cái chi tiết ───────────────────────────────────────── [Xuất Excel] [⋯] ┐
│ [01/11/2026 – 27/11/2026] [Tài khoản ▾] [Đối tượng ▾] [+ Lọc]  Nhóm [Theo TK ▾] [⚙] │
├────────────────────────────────────────────────────────────────────────────┤
│ Ngày      Chứng từ       Diễn giải            TK đối ứng   Nợ      Có    Số dư │
│ ▾ 1121 Tiền gửi VND                                                         │
│           Đầu kỳ                                                 1.200.000 Nợ│
│ 20/11     TT-2026-00238  Thu tiền Kim Ngân    1311     15.000.000    16.200.000 Nợ│
│           Cộng phát sinh                               15.000.000  0           │
│           Cuối kỳ                                                16.200.000 Nợ│
└────────────────────────────────────────────────────────────────────────────┘
```

- Bộ lọc dùng `FoldingFilterBar`: hai ba bộ lọc chính luôn hiện, còn lại ở "+ Lọc". Bộ lọc đổi thì chạy lại báo cáo, URL
  giữ bộ lọc để gửi được cho người khác.
- "Nhóm theo" là ô chọn ngay trên bảng. Dòng nhóm có mũi tên mở gập, dòng đầu kỳ, cộng phát sinh, cuối kỳ của nhóm in
  đậm vừa; dòng tổng cuối báo cáo đậm.
- Bánh răng chọn cột như `DataTable`. Số tiền căn phải, tiêu đề cột ghi "(VND)".
- Bấm dòng chứng từ: mở chứng từ trong ngăn kéo đè lên báo cáo, đóng ngăn là về đúng vị trí cuộn.
- "Xuất Excel" xuất đúng bộ lọc và nhóm đang xem, giữ dòng nhóm và dòng tổng, chạy qua việc xuất Excel chung
  ([import-export](../../.agents/rules/import-export.md)); báo cáo lớn chạy nền và báo trong Hộp thư.
- Điện thoại: bộ lọc là một nút "Lọc (3)" mở tấm từ đáy; bảng thành thẻ theo nhóm: đầu nhóm là tài khoản hoặc đối tượng
  với số cuối kỳ, mỗi thẻ con là một chứng từ (ngày, số, diễn giải, Nợ hoặc Có, số dư). Không cuộn ngang bảng rộng như
  ERPNext.
- Đang tải: xương bảng; báo cáo chạy hơn 2 giây thì hiện chữ "Đang tổng hợp …" và nút Huỷ.
- Rỗng: "Không có bút toán trong khoảng này" kèm bộ lọc đang bật; trước khi có sổ cái (B4) mọi báo cáo nói "Chưa có bút
  toán nào".
- Quyền: `accounting.reports.view`; thiếu thì trang báo không có quyền. Mở chứng từ theo phạm vi của người xem.

### 8.1 Sổ cái chi tiết

Theo General Ledger. Lọc: từ ngày, đến ngày (mặc định từ đầu tháng trước tới hôm nay như ERPNext), tài khoản (chọn
nhiều, chọn nút nhóm là lấy cả nhánh), số chứng từ, loại đối tượng và đối tượng, trung tâm chi phí, hiện chứng từ đã huỷ.
Nhóm theo: Không nhóm, Tài khoản, Đối tượng, Chứng từ (gộp). Cột: Ngày, Tài khoản, Nợ, Có, Số dư, Loại chứng từ, Số
chứng từ, Tài khoản đối ứng, Loại đối tượng, Đối tượng, Trung tâm chi phí, Diễn giải, Chứng từ được thanh toán, Số hoá đơn
nhà cung cấp; năm cột cuối ẩn mặc định. Đầu kỳ, cộng phát sinh, cuối kỳ theo nhóm.

### 8.2 Bảng cân đối số phát sinh

Theo Trial Balance. Lọc: năm tài chính, từ ngày, đến ngày (trong năm), trung tâm chi phí, hiện tài khoản số 0, hiện số
ròng (một cột Nợ hoặc Có thay hai cột). Cột: Số tài khoản, Tên, Đầu kỳ Nợ, Đầu kỳ Có, Phát sinh Nợ, Phát sinh Có, Cuối kỳ
Nợ, Cuối kỳ Có. Dạng cây theo hệ thống tài khoản, mở gập như mẫu Odoo; mặc định mở tới cấp 2 (tài khoản cấp 1 Thông tư
99). Dòng Tổng cuối; tổng Nợ khác tổng Có ở cột nào thì cột ấy có dấu cảnh báo. Bấm một tài khoản lá mở Sổ cái chi tiết
của tài khoản đó cùng khoảng ngày.

### 8.3 Tuổi nợ phải thu, tuổi nợ phải trả

Theo Accounts Receivable và Accounts Payable, mỗi báo cáo có hai dạng chọn ở đầu: **Chi tiết** (từng chứng từ) và **Tổng
hợp** (từng đối tượng, như bản Summary).

- Lọc chính: ngày báo cáo (mặc định hôm nay), đối tượng, tính tuổi theo (ngày hạch toán, ngày đến hạn; phải trả thêm ngày
  hoá đơn nhà cung cấp). Lọc thêm: khoảng tuổi (mặc định từ Cài đặt kế toán, 30, 60, 90, 120), nhóm khách hoặc nhóm nhà
  cung cấp (gồm nhánh), khu vực, mẫu điều khoản, trung tâm chi phí, tài khoản công nợ, theo đợt thanh toán, nhóm theo đối
  tượng.
- Trên bảng là thanh tuổi nợ: một thanh ngang chia theo khoảng tuổi, mỗi khoảng ghi số tiền; bấm một khoảng thì lọc bảng
  theo khoảng đó. Màu các khoảng đi theo bảng màu biểu đồ (từ nhạt tới đậm theo tuổi), không dùng màu trạng thái.
- Cột Chi tiết: Ngày, Đối tượng, Loại chứng từ, Số chứng từ, Hạn, Số tiền hoá đơn, Đã trả, Giảm trừ, Còn nợ, các cột
  khoảng tuổi, Tuổi (ngày), Trung tâm chi phí. Cột Tổng hợp: Đối tượng, Trả trước, Số tiền hoá đơn, Đã trả, Giảm trừ, Còn
  nợ, các cột khoảng tuổi, Hạn mức (phải thu), Nhóm, Khu vực.
- Bấm một đối tượng ở dạng Tổng hợp thì sang dạng Chi tiết lọc đối tượng đó.

### 8.4 Sổ chi tiết công nợ

Sổ cái chi tiết đặt sẵn: đối tượng là bộ lọc chính (bắt buộc chọn loại; đối tượng để trống là mọi đối tượng), nhóm theo
đối tượng, tài khoản lọc sẵn tài khoản Phải thu hoặc Phải trả. Cột: Ngày, Số chứng từ, Diễn giải, Tài khoản đối ứng, Hạn,
Phát sinh Nợ, Phát sinh Có, Số dư Nợ, Số dư Có; đầu kỳ, cộng, cuối kỳ mỗi đối tượng. Ngăn khách hàng, nhà cung cấp có liên
kết "Sổ chi tiết công nợ" mở báo cáo lọc sẵn đối tượng đó.

### 8.5 Bảng kê hoá đơn theo thuế suất

Hai báo cáo Bán ra và Mua vào (một trang, điều khiển phân đoạn ở đầu). Lọc: kỳ (tháng hoặc quý, chọn nhanh), đối tượng,
trung tâm chi phí. Nhóm cố định theo nhóm thuế suất: Không chịu thuế, Không kê khai tính nộp, 0 %, 5 %, 8 %, 10 %, thuế
suất khác; hai nhóm đầu nhận biết qua đánh dấu trên mẫu thuế theo mặt hàng (ô `vatKind` đã có). Cột: STT, Số hoá đơn, Ngày
hoá đơn, Tên người mua (người bán), Mã số thuế, Doanh số chưa thuế, Thuế GTGT, Ghi chú. Mỗi nhóm có dòng cộng; cuối có tổng
doanh số và tổng thuế. Một hoá đơn có nhiều thuế suất thì hiện ở nhiều nhóm, mỗi nhóm phần của nó (lấy từ thuế theo từng
dòng hàng). Hoá đơn trả hàng hiện số âm trong kỳ của nó.

## 9. Phân hệ, menu, trang chủ phân hệ

### Menu

- **Kế toán** (tông xanh lá, đã có): Hoá đơn bán, Hoá đơn mua, Chứng từ thanh toán, Phiếu kế toán, Đối trừ công nợ, Công
  nợ đầu kỳ, Báo cáo; các danh mục (Hệ thống tài khoản, Trung tâm chi phí, Năm tài chính, Mẫu thuế bán, Mẫu thuế mua, Thuế
  theo mặt hàng, Điều khoản thanh toán, Mẫu điều khoản, Ngân hàng, Tài khoản ngân hàng, Hình thức thanh toán) nằm trên
  trang chủ phân hệ như các phân hệ danh mục hiện nay.
- **Bán hàng** (cam): thêm Hoá đơn bán. **Mua hàng** (xanh dương): thêm Hoá đơn mua.
- Hoá đơn bán và hoá đơn mua mỗi loại một route duy nhất, thuộc phân hệ Kế toán; mục ở Bán hàng, Mua hàng là liên kết tới
  cùng route, như ERPNext để hoá đơn bán ở cả hai workspace. Nếu `navigation` không cho một trang có hai mục menu thì trang
  chủ Bán hàng, Mua hàng hiện thẻ dẫn tới route, không tạo route thứ hai.
- Cài đặt kế toán và Khoá sổ ở System settings như hiện nay; không thêm mục quản trị vào thanh bên.

### Trang chủ phân hệ Kế toán

```text
1440
┌ Kế toán ───────────────────────────────────────────────────────────────────────┐
│ [Phải thu 1,2 tỷ] [Phải trả 840 tr] [Tiền và ngân hàng 3,2 tỷ] [HĐ quá hạn 7]  │ StatStrip
├───────────────────────────────────────────────┬────────────────────────────────┤
│ Chứng từ                                      │ Mới cập nhật                   │
│  Hoá đơn bán  Hoá đơn mua  Thanh toán  Phiếu  │  HĐ-…341 Trả một phần  2 giờ   │
│ Công cụ                                       │  TT-…250 Đã duyệt     3 giờ    │
│  Đối trừ công nợ  Công nợ đầu kỳ              │                                │
│ Báo cáo                       [Tìm báo cáo]   │                                │
│  Sổ kế toán: Sổ cái chi tiết, Bảng CĐSPS      │                                │
│  Công nợ: Tuổi nợ phải thu, Tuổi nợ phải trả, │                                │
│           Sổ chi tiết công nợ                 │                                │
│  Thuế: Bảng kê bán ra, Bảng kê mua vào        │                                │
│ Danh mục                                      │                                │
│  Hệ thống tài khoản  Trung tâm chi phí  …     │                                │
└───────────────────────────────────────────────┴────────────────────────────────┘
1024: như trên, cột Mới cập nhật hẹp lại.  768 và 390: một cột; StatStrip hai số mỗi hàng (390: cuộn ngang được).
```

- StatStrip chỉ có ở đây (trang tổng hợp); số lấy từ sổ (B4, B9). Chưa có sổ thì StatStrip ẩn. Người không có quyền báo
  cáo không thấy StatStrip và khu Báo cáo.
- Khu Báo cáo nhóm theo đề mục như MISA, ô tìm lọc tên báo cáo.
- Mỗi thẻ chỉ hiện khi người xem có quyền mở trang đó.
- Trang chủ `authz: 'skip'` như các phân hệ hiện có.
- Trang chủ Bán hàng thêm thẻ Hoá đơn bán vào khu Chứng từ; Mua hàng thêm Hoá đơn mua. Mua hàng có StatStrip "Phải trả
  đến hạn" khi đã có sổ.

## Chia việc build

Mỗi nhóm một phiên, ngữ cảnh dưới khoảng 150k. Mỗi nhóm tự thêm mục menu, chữ trong `client/locales/`, quyền trang và test
của phần mình. Sau mỗi nhóm có một lượt kiểm trên trình duyệt ở bốn bề rộng (bước H của kế hoạch).

| Nhóm | Gồm                                                                                                                                                                                           | Phụ thuộc                                                                                       |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| U1   | Khung cây (mục 1): dạng Cây trên danh sách, đi từng cấp ở điện thoại, tìm theo tổ tiên, thêm con, chuyển nhánh, chuyển nhóm; áp cho sáu danh mục cây; hộp tạo tài khoản, trung tâm chi phí    | B1, B2 (đã xong). Cột số dư bật khi B4 có API số dư; trước đó ẩn                                |
| U2   | `LinesEditor` (mục 2) thay `PriceLinesEditor`; áp vào mẫu thuế bán, mẫu thuế mua, thuế theo mặt hàng, mẫu điều khoản, hình thức thanh toán                                                    | Xong 2026-11-28 (chi tiết dòng mở ngay dưới dòng, không mở hộp thoại; xem accounting-plan.md)   |
| U3   | (xong 2026-11-28) Ô kế toán dạng một dòng thành ô thường và chữ thừa hưởng: khách hàng (trả lại ô hạn mức), nhóm khách, nhà cung cấp, nhóm nhà cung cấp, mặt hàng, nhóm hàng; bảng thuế của mặt hàng, nhóm hàng | U2, B3b                                                                                         |
| U4   | (xong 2026-11-28) Cài đặt kế toán (mục 3): xếp lại tab Công ty và Thiết lập, tab Khoá sổ, xem trước nạp hệ thống tài khoản và lỗi theo dòng                                                                     | B2 (đã xong) cộng API xem trước nạp; kiểm khoá sổ khi ghi ở B8                                  |
| U5   | (xong 2026-11-28) Khung chứng từ (mục 4): danh sách, ngăn, tab Bút toán và xem trước, xác nhận ghi sổ, huỷ; phiếu kế toán và đảo phiếu (7.1, 7.2)                                                               | B4, B5, U2                                                                                      |
| U6   | (xong 2026-11-28) Hoá đơn bán, hoá đơn mua, trả hàng, điều chỉnh tăng (mục 5): dòng hàng, thuế, tổng, lịch thanh toán, tiền trả trước, trạng thái thanh toán, tạm giữ; menu Bán hàng, Mua hàng                  | B6; tiền trả trước cần B7; hộp hạn mức cần B8; U5. Hàm tính tiền của B6 phải dùng được ở client |
| U7   | (xong 2026-11-28) Chứng từ thanh toán (mục 6), "Ghi nhận thanh toán" từ hoá đơn, đối trừ công nợ (7.3), gỡ đối trừ (7.4)                                                                                        | B7, U5, U6                                                                                      |
| U8   | (xong 2026-11-28) Công nợ đầu kỳ (7.5), báo ngày khoá sổ trên ô ngày (7.7), hộp vượt hạn mức nếu U6 chưa làm                                                                                                    | B8, U6                                                                                          |
| U9   | (xong 2026-11-28) Khung báo cáo (mục 8), Sổ cái chi tiết, Sổ chi tiết công nợ, Bảng cân đối số phát sinh, Xuất Excel                                                                                            | B9, U5                                                                                          |
| U10  | (xong 2026-11-28) Tuổi nợ phải thu, phải trả (hai dạng, thanh tuổi nợ), bảng kê theo thuế suất; trang chủ phân hệ Kế toán đầy đủ (StatStrip, khu Báo cáo)                                                       | B9, U9                                                                                          |

U1 đến U4 làm được ngay, song song với B4 đến B6. Cần từ phía server, ghi vào lời giao của bước B tương ứng: số dư theo nút
cây (B4), API xem trước nạp hệ thống tài khoản (U4 tự thêm hoặc B2 bổ sung), bút toán xem trước của chứng từ nháp (B4), chi
tiết đối tượng và chi tiết mặt hàng để tự điền (B6), hàm tính tiền và thuế đặt trong một package nội bộ để client và server
cùng gọi (B6), lấy chứng từ còn nợ và tiền trả trước (B7), API đối trừ và gỡ (B7), việc nền cho hoá đơn đầu kỳ và phiếu
lớn (B5, B8), các báo cáo có nhóm, tổng, xuất Excel (B9).

## Chỗ cần chủ dự án chọn

Chỉ những gì ERPNext không trả lời được. Điều phối đã chốt ngày 2026-11-27 (chủ dự án: bám ERPNext, không hỏi lại những gì
tự quyết được): mục 1 dùng đúng năm màu gợi ý; mục 2 hiện số hiệu ở cột riêng bên trái tên cho tài khoản và trung tâm chi
phí (ERPNext cũng ghép số vào tên); mục 3 dùng các cột ở mục 8.5, vì bảng kê bán ra, mua vào không còn là mẫu bắt buộc;
mục 4 theo ERPNext (sổ cái lọc theo đối tượng), chưa làm dạng in S31-DN.

1. **Màu năm trạng thái thanh toán của hoá đơn.** Luật bảng màu: mỗi trạng thái một màu tươi chưa dùng. Gợi ý: Chưa trả
   xanh dương `#3b82f6`, Trả một phần xanh lơ `#06b6d4`, Đã trả xanh chanh `#84cc16`, Trả hàng tím hồng `#d946ef`, Đã có
   trả hàng hổ phách `#f59e0b`. Hổ phách gần vàng của Đang duyệt, xanh chanh gần xanh lá của Hoàn tất; nếu muốn cách xa
   hơn thì cần chọn lại. Chữ "Tạm giữ" của hoá đơn mua đề xuất là chữ đánh dấu như "Quá hạn" (màu hồng của Tạm dừng),
   không phải trạng thái.
2. **Số hiệu tài khoản trong ô chọn.** Luật hiện tại: ô chọn chỉ hiện tên, không ghép mã. Kế toán Việt Nam gọi tài khoản
   bằng số (131, 3331) và ERPNext ghép số vào tên. Đề xuất hiện số ở cột riêng bên trái tên trong ô chọn tài khoản và
   trung tâm chi phí có số; các danh mục khác giữ luật cũ.
3. **Mẫu bảng kê theo thuế suất.** ERPNext không có báo cáo này. Cột đề xuất ở mục 8.5 theo bảng kê bán ra, mua vào quen
   dùng; nếu chủ dự án muốn bám một mẫu biểu cụ thể (ví dụ phụ lục tờ khai đang dùng) thì cần nói mẫu nào.
4. **Sổ chi tiết công nợ theo mẫu S31-DN hay theo ERPNext.** Mục 8.4 lấy sổ cái lọc theo đối tượng của ERPNext, đặt tên
   cột theo thói quen Việt Nam. Mẫu S31-DN của chế độ kế toán có thêm cột thời hạn được chiết khấu và in theo từng tài
   khoản; muốn đúng mẫu ấy thì báo, U9 làm thêm dạng in.

### Đợt R4-4 (2026-11-29): hoàn thiện sau việc 2 và 3

Sửa các lỗi điều phối thấy trên ảnh việc 2 và 3; luật nằm ở `components.md`, mục "Round R4-4". Hai test đỏ (`home-dashboard`: ô Users ghi "disabled accounts", không phải "locked"; `client-routes`: danh sách ghim thiếu các trang Kế toán, Bán hàng, Mua hàng). Trang chủ Kế toán bỏ ô "Hoá đơn bán quá hạn" (đã có ở "Cần chú ý"); ba nút tạo nhanh một cột ở 390; danh sách thẻ `grid-cols-1` để mô tả không tràn; số của "Cần chú ý" căn sát tiêu đề. Chip "Ngừng dùng" của cây nằm cùng hàng thanh công cụ. Thanh bên: "N mục" cùng cỡ chữ với nhãn, trạng thái gập nhớ qua `localStorage`. Ô chọn của thẻ nằm trong hàng của mã. Bỏ "…" ở placeholder và nhãn ba locale (`tests/project/locale-no-ellipsis.test.ts`). Form sửa ở 390: ẩn "Tóm tắt" khi đang sửa, khách hàng gập "Liên hệ và địa chỉ" (khách hàng 1,55 xuống 1,13; mặt hàng 1,45 xuống 1,35; bảng giá 1,47 xuống 1,38). Bảng giá xem: bỏ "Số dòng giá", bỏ "VND" từng dòng, chia trang 12 dòng, ô tìm từ 10 dòng. Hộp xoá: nơi dùng là liên kết tới danh sách đã lọc. Lời mời: cột email và thời hạn xuống dòng thay vì cắt. Danh sách danh mục ở 1440, 1024, 768 vừa chỗ khi không có cột đã lưu (66 lần đo, 22 danh sách × 3 bề rộng); cái cuộn ngang thấy trên ảnh là do tài khoản thử có cột đã lưu (`me/tableSettings/catalogs.item`).
