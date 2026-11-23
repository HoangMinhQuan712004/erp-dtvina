# Trang Tổ chức: làm lại giao diện

Trạng thái: chủ dự án chốt ngày 2026-11-24 (mục 3), chưa làm. Mô hình dữ liệu và luật nghiệp vụ không đổi, vẫn theo
[organization.md](organization.md) và mục Tổ chức của [access-redesign.md](access-redesign.md). Tài liệu này đổi cách
trình bày và thao tác, theo khuôn chung ở [roles-page-ui.md](roles-page-ui.md#4-khuôn-chung-danh-sách-và-chi-tiết)
(biến thể "Dạng cây").

Prototype bấm được, chạy offline, dữ liệu giả sinh bằng code: `storage/ui-workflow/organization/prototype.html` (có
trong git theo lệnh chủ dự án; các ảnh và script cạnh nó thì không). Thanh đen trên cùng của prototype có link tới từng
trạng thái. Ảnh hiện trạng `cur-*.png`, ảnh prototype `proto-<khổ>-<trạng thái>.png`, ảnh đo `measure-1440-*.png`, ảnh
tham khảo `ref-*.png` và `erpnext-*.png`, cùng thư mục.

## 1. Chẩn đoán

Đo trên app đang chạy (dữ liệu dev 14 đơn vị) ở 1440 và 390, tài khoản có quyền sửa.

**Khung trang tốn chỗ và cuộn chung.** Tiêu đề lớn, mô tả và ba tab Cây, Sơ đồ, Bảng chiếm khoảng 230px trước khi tới nội
dung. Cả trang cuộn một khối, nên khi cuộn danh sách thành viên thì ô tìm của cây và đầu đơn vị trôi mất. Ở 390, dòng
thành viên đầu tiên nằm ở khoảng 880px, dưới mép màn hình.

**Cây không chịu được dữ liệu lớn.** Mỗi dòng cao 44 tới 84px, hai ba hàng: tên, mã, "Trưởng: X", avatar chữ cái của
trưởng, số người. 14 đơn vị đã dài 1174px; 500 đơn vị sẽ là hàng chục màn hình. Tên trưởng hiện hai lần trong một dòng.
Ô tìm chỉ lọc theo tên đơn vị, không tìm được người.

**Một thông tin hiện ở nhiều chỗ.** Trưởng hiện ở 5 chỗ (dòng cây hai lần, đầu đơn vị, Tổng quan, bảng thành viên).
Người điều phối hiện ở 3 chỗ, cách nhận việc ở 2. Tổng quan hiện tại là bốn ô số nhắc lại số đã có trên cây, rồi các thẻ
Lãnh đạo và Người điều phối lớn; không nói gì về các đơn vị bên dưới, không có việc nào cần xử lý.

**Thành viên khó thao tác.** Form thêm (Người cần thêm, Chức danh, Thêm, ô "đơn vị chính" kèm lời giải thích dài) luôn
mở, đẩy bảng xuống khoảng 240px. Bảng 10 dòng một trang, tên bị cắt, email nằm dưới tên, cột "Tài khoản: Hoạt động" lúc
nào cũng xanh. Cột đơn vị chính ghi "Phụ" mà không nói đơn vị chính là đâu. Muốn đặt một người ngoài đơn vị làm trưởng
phải thêm họ làm thành viên, đặt trưởng, rồi gỡ thành viên (khoảng 10 bấm). Server trả danh sách thành viên không giới
hạn (`GET /org/units/:id/members`), trái luật danh sách có giới hạn của [architecture.md](architecture.md).

**Nhận việc rời rạc.** Bốn thẻ radio lớn, nút Lưu nằm giữa trang, danh sách bước gửi việc về nằm dưới mép màn hình.

**Sơ đồ không có cách đi tới một đơn vị.** Chỉ có Mở hết, Thu gọn hết và nút phóng to. Không tìm, không tô nổi, không
"về đơn vị đang chọn"; khung chi tiết cố định 400px bên phải ăn mất bề ngang. Với 14 đơn vị đã phải kéo; 40 chi nhánh xếp
một hàng ngang sẽ rộng khoảng 9.000px.

**Lọc nằm sai chỗ.** "Chưa có trưởng" và "Chưa có người" chỉ có ở dạng Bảng, qua menu Lọc nhiều bước.

## 2. Nguyên tắc

1. Cây là bộ điều hướng, không phải nơi đọc thông tin: mỗi dòng một hàng, chỉ tên, một con số và một dấu cảnh báo.
2. Mỗi thông tin sửa ở một chỗ. Trưởng, phó, điều phối sửa ở bảng thành viên; Tổng quan chỉ tóm tắt cả nhánh và dẫn tới
   chỗ sửa, không lặp lại bảng.
3. Một ô tìm cho cả đơn vị và người. Đơn vị đã lưu trữ cũng tìm được.
4. Mọi danh sách có giới hạn và phân trang ở server; trang chịu được 500 đơn vị, 5.000 người, đơn vị vài trăm người.
5. Thao tác hay làm nằm trên dòng (menu ⋯ cuối dòng) hoặc nút chính của tab, lưu ngay kèm Hoàn tác, đúng bảng "Ghi" của
   khuôn chung.
6. Màn cảm ứng và điện thoại dùng được như máy tính: vùng chạm 44px, không thao tác nào chỉ có khi rê chuột.

## 3. Đã chốt ngày 2026-11-24

1. Hướng A: cây bên trái, chi tiết đơn vị bên phải. Hướng B (một bảng cây toàn trang, chi tiết trong ngăn bên phải) không
   làm; điểm mạnh của nó (so cột, lọc, chọn nhiều) nằm trong tab Đơn vị con chế độ Mọi cấp.
2. Giữ tab Tổng quan và sơ đồ toàn cây, làm lại cho dữ liệu lớn (mục 5, "Tab Tổng quan" và "Sơ đồ toàn cây").
3. Trong hộp "Thêm người", khi chọn Vị trí Trưởng, Phó hay Điều phối, ô "Cũng là thành viên" bật sẵn.
4. Người chỉ có quyền xem Tổ chức tìm được người và thấy tên, đơn vị, Vị trí; email bị ẩn ở mọi chỗ trên trang (mục 5,
   "Quyền chỉ xem").
5. Bốn thay đổi khuôn chung ở mục 9: dòng cây 32px, kéo được độ rộng cây, nút ⋯ ở đầu cây, mã và đường dẫn ở đầu chi
   tiết.

## 4. Bố cục

```text
┌─ Cài đặt hệ thống › Tổ chức ────────────────────────────────────────────────────────────────────┐
├────────────────────────────────┬────────────────────────────────────────────────────────────────┤
│ [Tìm đơn vị, người…] ⚲ ⋯ +     │ ▣ Phòng Chăm sóc khách hàng          [Sơ đồ]  ⓘ  ⋯             │ DetailHeader dính
│ 3/12 đơn vị khớp      ↑ ↓      │   PD.KD.PCSKH  Tổng công ty › Khối Kinh doanh                  │
│ ▾ ▣ Tổng công ty       3914    │   Tổng quan  Thành viên 264  Đơn vị con 4  Nhận việc           │ DetailTabs
│   ▾ ▣ Khối Kinh doanh   820    │ ────────────────────────────────────────────────────────────── │
│     ▸ ▣ Phòng CSKH ⚠    264    │ Tổng quan: số của cả nhánh, Cần xử lý, Người phụ trách,        │ TabBody
│     ▸ ▣ …                      │ Đơn vị con trực tiếp, Thay đổi gần đây                         │
│                                │ Thành viên: thanh công cụ, bảng 40px/dòng, 50 dòng/trang       │
│ ────────────────────────────── │                                                                │
│ ◌ Người chưa có đơn vị   64    │                                                                │
└────────────────────────────────┴────────────────────────────────────────────────────────────────┘
  ListPane 272px, kéo rộng 240–440px   DetailPane: phần còn lại
```

Trang không cuộn chung; cây và thân tab tự cuộn. Không còn tiêu đề trang lớn và ba dạng Cây, Sơ đồ, Bảng: Bảng thành tab
Đơn vị con; Sơ đồ là một chế độ của cả trang, mở bằng nút "Sơ đồ" ở đầu chi tiết. Đơn vị, tab, chế độ sơ đồ, ô tìm và tô
nổi đều ghi trên URL (`u`, `t`, `v=chart`, `q`, `hl`).

```text
┌─ Sơ đồ toàn cây (thay vùng chi tiết, cây ẩn; nút ▥ hiện lại cây) ───────────────────────────────┐
│ [‹ Về đơn vị] [Tìm đơn vị…] [Chưa có trưởng 42] [Không có người 7]  3/42 ↑↓                     │ thanh công cụ
│                                               [Mở, thu gọn ▾] [▥]                               │
│ ─────────────────────────────────────────────────────────────────────────────────────────────── │
│                  ┌──────────────┐                      ┌────────────────────┐                   │
│                  │ Tổng công ty │                      │ Thẻ đơn vị đang    │                   │ thẻ đơn vị
│                  └──────┬───────┘                      │ chọn: trưởng, phó, │                   │
│    ┌────────┬──────────┴──┬─────────────┐              │ người, Cần xử lý,  │                   │
│  ┌─┴──────┐ ┌┴───────────┐ ┌┴────────────┐             │ [Mở đơn vị] …      │                   │
│  │ Khối … │ │ Khối KD  ⚠3│ │ Khối Chi    │             └────────────────────┘                   │
│  └───+5───┘ └─────+6─────┘ │ nhánh       │                                                      │ +n: mở nhánh
│                            └──────┬──────┘                                                      │
│                            ├ Chi nhánh Hà Nội   ├ …     cột dọc tối đa 10 ô                     │ nhánh đông con
│                            ├ Chi nhánh …        ├ …                                             │
│ ┌ bản đồ nhỏ ┐                               [−] 80% [+] [⤢ vừa khung] [◎]                      │
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
  Kéo để di chuyển, Ctrl + cuộn hoặc hai ngón để phóng to
```

## 5. Từng màn

### Cây (ListPane)

- Dòng 32px (44px trên màn cảm ứng): mũi tên mở, ô màu nhận diện 20px, tên một dòng cắt "…", ⚠ khi chưa có trưởng, một
  con số canh phải là số người ở đơn vị và mọi cấp dưới (tooltip ghi thêm số người trực tiếp). Thụt 12px mỗi cấp, nên cấp
  7 vẫn còn chỗ cho tên ở 272px. Đơn vị lưu trữ chữ mờ kèm biểu tượng hộp.
- Ô tìm không dấu, khớp tên, mã và tên người. Đơn vị khớp được tô đậm, các nhánh chứa nó tự mở, các nhánh khác ẩn; dòng
  "3/12 đơn vị khớp" kèm ↑ ↓ (và phím ↑ ↓, Enter) để nhảy giữa các kết quả. Người khớp hiện thành nhóm "Người" dưới các
  đơn vị: tên, đơn vị chính, chip Vị trí. Bấm một người mở hồ sơ người dạng sheet.
- Nút ⚲ mở bộ lọc: Hiện đơn vị đã lưu trữ; Chỉ đơn vị chưa có trưởng; Chỉ đơn vị chưa có người. Lọc dùng cùng cơ chế tô
  và nhảy như tìm. Chấm số trên nút khi có lọc bật.
- Nút ⋯: Mở cấp 1, Mở tới cấp 2, Mở hết, Thu gọn hết, Sơ đồ toàn cây. Nút + tạo đơn vị con của đơn vị đang chọn.
- Chân cây, sau đường kẻ: "Người chưa có đơn vị" kèm số. Mở ra là bảng những người đó, chọn nhiều rồi "Thêm vào đơn vị…".
- Kéo thả đơn vị để đổi cấp trên vẫn giữ trên chuột, nhưng không là cách duy nhất: ⋯ › Chuyển cấp trên… làm được trên mọi
  thiết bị.

### Đầu chi tiết (DetailHeader)

Ô màu 32px, tên, nhãn "Đã lưu trữ" hoặc "Hết hiệu lực" (khi một cấp trên bị lưu trữ), nút Khôi phục khi đơn vị đang lưu
trữ, nút "Sơ đồ" (mở sơ đồ toàn cây ở đúng đơn vị này). Hàng dưới: mã và đường dẫn cấp trên, mỗi cấp bấm được. ⓘ mở
popover: mã, đường dẫn đầy đủ, vai trò nhận qua đơn vị này, ngày tạo. ⋯: Xem trên sơ đồ, Sửa thông tin, Thêm đơn vị con,
Chuyển cấp trên…, Lưu trữ… hoặc Khôi phục, Xoá (tắt kèm lý do khi đơn vị đã từng được dùng). Trên điện thoại nút Sơ đồ
nằm trong ⋯ để tên đơn vị không bị cắt.

Bốn tab: Tổng quan (mở đầu tiên), Thành viên, Đơn vị con (chỉ khi có con), Nhận việc. Tab đang mở ghi trên URL và giữ khi
đổi đơn vị, nên ai đang làm ở Thành viên thì bấm đơn vị khác vẫn ở Thành viên.

### Tab Tổng quan

Nhìn cả nhánh (đơn vị và mọi cấp dưới) để biết chỗ nào cần sửa, rồi bấm một lần tới đúng chỗ sửa. Không có ô số lớn,
không lặp bảng thành viên.

- Một dòng số: người trong nhánh, trực tiếp (kèm số kiêm nhiệm), đơn vị bên dưới và độ sâu, số đã lưu trữ. Đơn vị không
  có con chỉ ghi số người.
- **Cần xử lý**, khối chính. Mỗi dòng: biểu tượng màu theo mức, câu nói việc, ba tên đầu (", +n"), con số, và nút tô nổi
  trên sơ đồ khi việc đó là của đơn vị. Dòng có số 0 thì ẩn; không còn gì thì một dòng "Không có việc cần xử lý". Các
  việc:

| Việc                                                 | Bấm vào thì tới                                        |
| ---------------------------------------------------- | ------------------------------------------------------ |
| Đơn vị chưa có trưởng                                | Đơn vị con, Mọi cấp, lọc Chưa có trưởng; hoặc sơ đồ    |
| Đơn vị không có người                                | Đơn vị con, Mọi cấp, lọc Không có người; hoặc sơ đồ    |
| Nhận việc kiểu Điều phối nhưng không có ai điều phối | Đơn vị con, Mọi cấp, lọc Không ai điều phối            |
| Có bước gửi việc về nhưng không có ai nhận           | Đơn vị con, Mọi cấp, lọc Có việc gửi về, không ai nhận |
| Đơn vị đã lưu trữ vẫn có bước gửi việc về            | Đơn vị con, Mọi cấp, lọc Lưu trữ còn việc gửi về       |
| Tài khoản đã khoá vẫn là thành viên                  | Thành viên, gồm cả đơn vị bên dưới, lọc Đã khoá        |
| Người chưa có đơn vị (chỉ ở đơn vị gốc)              | mục "Người chưa có đơn vị" ở chân cây                  |

- **Người phụ trách**: Trưởng (kèm chức danh, hoặc "không là thành viên"), Phó, Điều phối ("Trưởng, phó" và người được
  thêm), cách nhận việc và số bước gửi việc về. Tối đa 4 người mỗi dòng, "+n" mở tab Thành viên lọc Trưởng, phó, điều
  phối. Đây là chỗ đọc nhanh; sửa vẫn ở tab Thành viên.
- **Đơn vị con trực tiếp**: mỗi dòng ô màu, tên, ⚠ khi chưa có trưởng, thanh ngang theo số người cả nhánh, con số. Tối đa
  12 dòng, còn lại "xem ở tab Đơn vị con".
- **Thay đổi gần đây**: 6 dòng nhật ký của các đơn vị trong nhánh (giờ, người làm, việc), link "Xem nhật ký" sang Nhật ký
  hệ thống đã lọc sẵn.

Từ 720px bề ngang nội dung là hai cột (Cần xử lý và Đơn vị con bên trái; Người phụ trách và Thay đổi gần đây bên phải),
hẹp hơn thì một cột theo thứ tự đó. Các khối là thẻ viền đủ bốn cạnh.

### Tab Thành viên

- Bảng theo `DataTable`, dòng 40px, cột: người (avatar, tên, nhãn "Đã khoá" khi tài khoản bị khoá), Vị trí (chip Trưởng,
  Phó, Điều phối; Thành viên là chữ nhạt, không chip), Chức danh, Đơn vị chính (✓ khi là đơn vị này, tên đơn vị khi
  khác), ⋯. Email ở tooltip tên. Khi bật "Gồm cả đơn vị bên dưới" thêm cột Đơn vị.
- Người giữ vị trí lên đầu theo thứ tự Trưởng, Phó, Điều phối, rồi theo tên. Trưởng không là thành viên vẫn hiện, kèm chip
  "không là thành viên".
- Thanh công cụ: tìm trong đơn vị; nút gộp có số Tất cả, Trưởng, phó, điều phối, Kiêm nhiệm, Không là thành viên, Tài
  khoản đã khoá (nút có số 0 thì ẩn); công tắc "Gồm cả đơn vị bên dưới"; nút "Thêm người". Dưới thanh công cụ một dòng
  nhỏ: vai trò mà thành viên nhận qua đơn vị này.
- 50 dòng một trang, phân trang ở server.
- ⋯ cuối dòng: Đặt làm trưởng, Thêm làm phó hoặc Thôi làm phó, Thêm điều phối hoặc Thôi điều phối, Đặt làm đơn vị chính,
  Đổi chức danh, Chuyển sang đơn vị khác…, Bỏ khỏi đơn vị; với trưởng không là thành viên thì "Thêm làm thành viên". Đổi
  trưởng hỏi lại một lần ("A thay B làm trưởng"); các việc còn lại lưu ngay kèm Hoàn tác.
- Chọn nhiều dòng thì hiện thanh hàng loạt: Đặt đơn vị chính ở đây, Đổi chức danh, Chuyển sang đơn vị khác…, Bỏ khỏi đơn
  vị.

### Hộp "Thêm người"

Hai cách chọn: tìm và chọn từng người (chọn nhiều, mỗi người một chip), hoặc "Dán danh sách" username hay email mỗi dòng
một người; dòng không khớp được báo, dòng trùng hay đã là thành viên được báo riêng. Tuỳ chọn đi kèm trong cùng hộp: Vị
trí (Thành viên, Trưởng, Phó, Điều phối) và ô "Cũng là thành viên của đơn vị" khi chọn vị trí khác Thành viên, **bật
sẵn**; Chức danh; "Đặt đơn vị này làm đơn vị chính", kèm ghi chú những ai sẽ đổi đơn vị chính từ đâu sang đây. Cuối hộp
ghi vai trò mà những người này sẽ nhận. Nút "Thêm 5 người" (hoặc "Đặt làm trưởng"), lưu khi bấm, toast Hoàn tác.

Một hộp này thay cả form thêm luôn mở lẫn đường vòng "thêm thành viên rồi đặt trưởng rồi gỡ". Muốn trưởng không là thành
viên thì bỏ ô "Cũng là thành viên".

### Hồ sơ người (sheet)

Mở từ kết quả tìm hay tên trong bảng. Dùng lại component Đơn vị của hồ sơ người dùng (`user-units.tsx`): danh sách đơn vị
của người đó, mỗi dòng có Vị trí và Chức danh, radio chọn đơn vị chính (lưu ngay, Hoàn tác), thêm và gỡ đơn vị; thêm mục
"Giữ vị trí ở" cho các đơn vị họ làm trưởng, phó, điều phối mà không là thành viên. Link "Mở hồ sơ" sang trang Người
dùng. Từ 1024px là ngăn bên phải, dưới đó là bottom sheet.

### Tab Đơn vị con

Nút gộp Trực tiếp và Mọi cấp; chip lọc Chưa có trưởng, Không có người, Đã lưu trữ (chip có số 0 thì ẩn), cộng ba chip chỉ
hiện khi đến từ Tổng quan: Không ai điều phối, Có việc gửi về không ai nhận, Lưu trữ còn việc gửi về. Bảng: đơn vị (ô màu,
tên, thụt theo cấp khi xem Mọi cấp, nhãn trạng thái), trưởng, số người, cách nhận việc, ⋯. Chọn nhiều để Chuyển cấp trên…
hay Lưu trữ… hàng loạt. Nút "Đơn vị con" tạo mới. Mọi cấp ở đơn vị gốc là bảng toàn tổ chức, thay dạng Bảng cũ.

### Tab Nhận việc

Cách đang dùng là một chip và một câu giải thích, kèm nút "Đổi cách nhận" mở hộp thoại bốn lựa chọn, lưu khi bấm Lưu.
Người điều phối, người được giao thẳng hay danh sách chia tự động ghi ngay dưới. Bên dưới, không phải cuộn, là bảng "Các
bước gửi việc về đây": quy trình, bước, từ chứng từ tạo chứng từ, link tới nơi sửa.

### Sơ đồ toàn cây

Chế độ của cả trang, thay vùng chi tiết (khuôn chung gọi là `listHidden`). Mở từ nút "Sơ đồ" ở đầu chi tiết, từ ⋯ của
đơn vị, từ ⋯ của cây (ở đơn vị gốc), hoặc từ nút tô nổi ở Cần xử lý. Nút "‹ Về đơn vị" trở lại chi tiết của đơn vị đang
chọn.

- **Ô đơn vị** 208×60px: ô màu, tên một dòng, trưởng (hoặc "Chưa có trưởng" màu cảnh báo), số người cả nhánh. Đơn vị có
  con có nút "+n" ở cạnh dưới để mở, "−" để thu. Ô đang chọn viền màu chính. Thu nhỏ dưới 55% thì ô chỉ còn tên, chữ to
  hơn, để vẫn đọc được khi nhìn toàn cảnh.
- **Mặc định mở 2 cấp** (gốc, các khối và con trực tiếp của khối) và mở thêm đường tới đơn vị đang chọn. "Mở, thu gọn":
  Chỉ cấp cao nhất, Mở 2 cấp, Mở 3 cấp, Mở hết. Mở hay thu một nhánh thì ô vừa bấm đứng yên trên màn, phần còn lại dời
  theo.
- **Bố cục cho nhánh đông con**: nhánh có hơn 12 con, hoặc hơn 3 con mà các con đều đang thu, xếp con thành cột dọc tối
  đa 10 ô, nối bằng một đường dọc bên trái cột. 40 chi nhánh thành 4 cột thay một hàng ngang 9.000px. Các nhánh khác xếp
  ngang như sơ đồ thường.
- **Di chuyển**: kéo nền hoặc kéo trên ô; cuộn chuột là dời; Ctrl + cuộn và hai ngón trên màn cảm ứng là phóng to quanh
  chỗ con trỏ. Góc phải dưới: −, phần trăm (bấm về 100%), +, Vừa khung, ◎ Về đơn vị đang chọn. Góc trái dưới: bản đồ nhỏ
  vẽ mọi ô đang hiện, khung nhìn là hình chữ nhật màu chính, bấm vào chỗ nào thì tới chỗ đó.
- **Tìm**: gõ là sơ đồ mở đường tới đơn vị khớp đầu tiên, dời tới, viền đậm và chọn nó; "1/12 đơn vị khớp" ↑ ↓ (hoặc phím
  ↑ ↓, Enter) đi qua các kết quả. Khi cây đang hiện bên trái thì dùng ô tìm của cây, sơ đồ đi theo.
- **Tô nổi**: chip "Chưa có trưởng n" và "Không có người n". Bật là các ô khớp có viền vàng, các ô khác mờ đi; ô đang thu
  mà bên trong có đơn vị khớp thì mang nhãn vàng "⚠ 3" ở góc, để biết mở nhánh nào. ↑ ↓ đi lần lượt, mở đường và dời tới
  từng đơn vị.
- **Bấm một ô** là chọn đơn vị đó: cây (khi đang hiện) cuộn tới và tô dòng, thẻ đơn vị nổi ở góc phải trên hiện trưởng,
  phó, số người và ba việc Cần xử lý đầu, với nút Mở đơn vị, Thành viên, Đơn vị con. Thẻ đóng được; bấm ô khác thì hiện
  lại.
- Nút ▥ hiện cây bên trái để vừa nhìn sơ đồ vừa đi theo cây; mặc định ẩn để sơ đồ có cả bề ngang.
- Đơn vị lưu trữ chỉ hiện khi bộ lọc của cây bật "Hiện đơn vị đã lưu trữ"; khi đó ô nền xám.

### Hộp thoại

- Chuyển cấp trên…: ô chọn đơn vị tìm không dấu kèm đường dẫn (`/org/unitOptions`), tự loại chính nó và các đơn vị dưới
  nó, hiện đường dẫn mới trước khi bấm Chuyển.
- Lưu trữ…: nói trước ảnh hưởng bằng số: bao nhiêu đơn vị bên dưới hết hiệu lực theo, bao nhiêu người không còn nhận vai
  trò qua các đơn vị này, bao nhiêu bước đang gửi việc về. Không chặn, chỉ báo.
- Tạo đơn vị và Sửa thông tin: tên, mã gợi ý từ tên (kiểm trùng ngay khi gõ), cấp trên, màu nhận diện (chỉ ở cấp khối;
  cấp dưới theo màu khối). Trưởng và phó đặt ở bảng thành viên, không ở form.

### Quyền chỉ xem

Người có quyền xem mà không có quyền sửa Tổ chức (`settings:org.units` read, không có update):

- Thấy cây, Tổng quan, Thành viên, Đơn vị con, Nhận việc, sơ đồ, tìm được người như người sửa.
- Không thấy email ở bất kỳ đâu (tooltip tên, hồ sơ người, kết quả tìm). Server không gửi email cho họ, không chỉ ẩn ở
  giao diện.
- Nút chính (Thêm người, Đơn vị con, +, Đổi cách nhận) hiện nhưng tắt, kèm ⓘ "Bạn chỉ có quyền xem Tổ chức". Không có ô
  chọn dòng, không có ⋯ cuối dòng. ⋯ của đơn vị chỉ còn "Xem trên sơ đồ", các mục sửa tắt. Hồ sơ người không có Thêm, Gỡ,
  radio đơn vị chính tắt, không có link "Mở hồ sơ".

### Trạng thái

Đang tải là khung xương đúng bố cục (dòng cây, đầu, dòng bảng). Trống là một dòng kèm nút ("Đơn vị chưa có ai. Thêm
người"). Tìm không thấy là một dòng kèm "Xoá lọc".

## 6. Dữ liệu lớn

Prototype sinh 436 đơn vị, sâu 7 cấp, 3.914 người, 64 đơn vị lưu trữ (khoảng 15%), 64 người chưa có đơn vị; 8% người
kiêm thêm một đơn vị; khoảng 12% trưởng lấy từ cấp trên, không là thành viên; tên dài; Khối Chi nhánh có 40 tỉnh; một
phòng 265 người, một tổ 142 người; khoảng 1,5% tài khoản đã khoá; 260 dòng nhật ký.

- Cây và sơ đồ: tải một lần cả danh sách đơn vị như hiện nay (`GET /org/units`, 500 dòng nhẹ, đã có trưởng, phó, số
  người, hiệu lực). Cây chỉ vẽ các nhánh đang mở. Sơ đồ tính bố cục ở client từ danh sách đó; mở hết là 436 ô DOM, không
  cần vẽ ảo. "Chưa có trưởng" và "Không có người" tính ở client từ cùng danh sách.
- Thành viên: trang 50 dòng ở server, tìm, lọc Vị trí, số theo từng Vị trí trả cùng trang đầu. "Gồm cả đơn vị bên dưới"
  ở đơn vị gốc là cả 5.000 người, vẫn phân trang.
- Tổng quan: một lần gọi server cho cả nhánh (số, Cần xử lý kèm 3 tên mẫu, 12 đơn vị con, 6 dòng nhật ký). Cách nhận việc,
  bước gửi việc về và tài khoản khoá chỉ server có, nên không tính ở client.
- Tìm người: giới hạn 20 kết quả, mỗi người kèm đơn vị và Vị trí.
- Dán danh sách: server đối chiếu tối đa 200 dòng một lần.
- Tab Đơn vị con Mọi cấp: lọc và chia trang trên danh sách đơn vị đã có ở client, 100 dòng một trang.

## 7. Điện thoại và máy tính bảng

| Khổ       | Trang đơn vị                                                                                                                         | Sơ đồ toàn cây                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| 1440      | hai vùng, cây 272px kéo rộng được tới 440px; Tổng quan hai cột                                                                       | cả bề ngang, cây hiện được bằng ▥; thẻ đơn vị 330px nổi góc phải                        |
| 1024–1279 | hai vùng, cây 240px; Tổng quan một cột khi cây mở rộng                                                                               | như trên                                                                                |
| 768–1023  | một vùng; tên đơn vị ở đầu chi tiết là nút "▣ Phòng X ▾" mở cây dạng ngăn bên trái; vùng chạm 40px, ⋯ cuối dòng luôn hiện            | cả màn, kéo và hai ngón; không có nút hiện cây                                          |
| dưới 768  | hai màn: màn cây (dòng 44px) và màn đơn vị (nút ‹ về cây). Bảng thành viên thành thẻ; hộp thoại, menu và hồ sơ người là bottom sheet | mặc định dạng Danh sách theo cấp (dưới đây); nút "Hình" chuyển sang sơ đồ kéo, hai ngón |

**Sơ đồ trên điện thoại, dạng Danh sách**: hàng đường dẫn (các cấp trên, chạm để lên), thẻ đơn vị đang xem (trưởng, số
người, nút Mở đơn vị và Thành viên cao 44px), rồi "Đơn vị bên dưới (n)" là các thẻ cao 64px: tên, trưởng hoặc "Chưa có
trưởng", số người, số đơn vị con và mũi tên; chạm để đi xuống. Tô nổi Chưa có trưởng hay Không có người thì thẻ khớp viền
vàng và thẻ có đơn vị khớp bên trong mang nhãn số. Gõ tìm thì danh sách thành các đơn vị khớp; chạm một kết quả là đi tới
cấp của nó. Dạng Hình là sơ đồ như máy tính, nút phóng to 44px, thẻ đơn vị thành bottom sheet, không có bản đồ nhỏ.

Ảnh: `proto-1024-*.png`, `proto-768-*.png`, `proto-390-*.png`.

## 8. Số đo trước và sau

Sau: bấm thật trên prototype ở 1440×900 bằng script (`measure.mjs`), gõ chữ không tính bấm; mọi việc đều 0 lần cuộn.
Trước: đếm trên app đang chạy, việc ghi "ước" là suy ra cho 500 đơn vị.

| Việc                                                | Trước                                        | Sau                                     |
| --------------------------------------------------- | -------------------------------------------- | --------------------------------------- |
| Tìm một đơn vị, thấy nằm đâu                        | 2 bấm (ước thêm 2–3 lần cuộn ở 500 đơn vị)   | 2                                       |
| Tìm một người: đơn vị nào, Vị trí gì                | không làm được ở trang này; qua Người dùng 4 | 1 (2 để xem đủ mọi đơn vị của họ)       |
| Xem trưởng, phó, điều phối                          | 1, điện thoại cần thêm 1 lần cuộn            | 1 (ở Tổng quan)                         |
| Thêm 5 người vào đơn vị                             | khoảng 9                                     | 7 chọn từng người, 3 dán danh sách      |
| Đổi trưởng, người mới đã là thành viên              | 5                                            | 3                                       |
| Đổi trưởng, người mới không là thành viên           | khoảng 10                                    | 5 (4 nếu họ cũng là thành viên)         |
| Đổi đơn vị chính của một người                      | từ 4                                         | 3                                       |
| Chuyển một đơn vị sang cấp trên khác                | 5                                            | 4                                       |
| Lưu trữ / khôi phục đơn vị                          | 3 / 3                                        | 3 / 3, khôi phục tìm được ngay từ ô tìm |
| Xem cách nhận việc và các bước gửi việc về          | 2 bấm, 1 lần cuộn                            | 1 khi đơn vị đang mở, 0 lần cuộn        |
| Liệt kê đơn vị chưa có trưởng                       | khoảng 4 bấm và phải sang dạng Bảng          | 2                                       |
| Mở sơ đồ ở đơn vị đang xem                          | 1, rồi tự kéo tìm ô                          | 1, sơ đồ dời tới ô đó                   |
| Tìm một đơn vị trên sơ đồ                           | không có tìm, phải kéo và nhìn               | 1                                       |
| Tô đơn vị chưa có trưởng trên sơ đồ, đi tới cái sau | không làm được                               | 2                                       |
| Bấm một ô: thấy trưởng, rồi mở đơn vị               | 1 để thấy, không có nút mở                   | 2                                       |
| Kéo đi xa rồi về đơn vị đang chọn                   | không có nút, phải kéo lại                   | 1                                       |

Thêm người và đổi trưởng tính từ lúc đơn vị đã mở ở tab Thành viên; đang ở Tổng quan thì thêm 1 bấm. Chọn đơn vị trên
cây thêm 1 bấm ở cả trước và sau.

## 9. Đổi khuôn chung (đã duyệt)

Khuôn chung hợp với Tổ chức ở mọi phần chi tiết (DetailHeader, DetailTabs, TabToolbar, TabBody, cách lưu, các khổ). Bốn
chỗ đổi, chỉ dùng ở biến thể Dạng cây; Vai trò và Người dùng giữ nguyên vì mặc định không đổi:

| Thay đổi                                       | Làm ở đâu                                                                                        | Phiên |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----- |
| Dòng cây 32px (44px cảm ứng), ô màu 20px       | `TreeRow` riêng trong `client/pages/settings/organization/`; `ListRow` 40px của khuôn không đổi  | T-C1  |
| Kéo được độ rộng cây 240–440px, nhớ theo người | prop tuỳ chọn `resizableList` của `ListDetail` (`client/components/list-detail/list-detail.tsx`) | T-C1  |
| Nút ⋯ ở đầu cây                                | prop tuỳ chọn `actions` của `ListPane` (`client/components/list-detail/list-pane.tsx`)           | T-C1  |
| Mã và đường dẫn ở hàng dưới tên                | `description` của `DetailHeader` đã nhận ReactNode; không sửa khuôn                              | T-C1  |

Hai prop là commit nhỏ đầu tiên của T-C1, chỉ thêm, mặc định như cũ, kèm test trong test của `list-detail`, và một câu
trong mục "List and detail pages" của `.agents/rules/components.md`. Làm sau khi phiên A báo xong khuôn, để không sửa cùng
lúc file A đang sửa.

## 10. Kế hoạch làm

Ba phiên code cho Tổ chức. T-S (server) chạy được ngay. T-C1 và T-C2 (client) chạy song song với nhau sau khi khuôn
`client/components/list-detail/` của phiên A đã vào main và phiên A báo xong (các commit "Roles A" đã có trên main từ
`d9548cc`, nhưng A còn đang làm vỏ trang Vai trò nên có thể còn sửa khuôn). Mỗi phiên chỉ sửa file trong phần của mình;
file chung chia theo đoạn ghi rõ dưới đây. Đã đối chiếu với `server/routes/organization.ts`, `server/routes/assignment.ts`,
`server/routes/audit.ts`, `server/routes/permissions.ts` và [.agents/rules/organization.md](../../.agents/rules/organization.md).

### Không giẫm lên phiên khác

- Phiên A (khuôn, vỏ Vai trò) sở hữu `client/components/list-detail/**` và `client/pages/settings/permissions/` phần vỏ.
  T-C1 chỉ thêm hai prop ở mục 9, sau khi A xong.
- Phiên B (ma trận) sở hữu `client/pages/settings/permissions/matrix/**` và `server/routes/permission-modules.ts`. Không
  phiên Tổ chức nào đụng.
- Phiên C (Người dùng) sở hữu `client/pages/settings/user-admin/**`. Các file ở thư mục Tổ chức mà trang khác đang import
  phải giữ nguyên tên và chữ ký export: `membership.tsx` (`useMembershipEditor`, `Membership`, `MembershipEditor`, dùng ở
  `user-admin/units-tab.tsx`), `user-units.tsx` (`UserUnits`), `model.ts` (`orgErrorKey`, `OrgUnitRow`…), `user-picker.tsx`
  (`UserPicker`, dùng ở `permissions/role-assign.tsx`). Được thêm, không đổi tên, không đổi tham số; mỗi lần sửa chạy
  `tests/client/units-tab.test.tsx`.
- Chuỗi giao diện: T-C1 sửa nhóm `org` trong `client/locales/{en-US,zh-CN,vi-VN}.ts`; T-C2 tạo
  `client/locales/org-chart/{en-US,zh-CN,vi-VN}.ts` và chỉ thêm một dòng import và một khoá vào mỗi file locale chính.

### Phiên T-S: server, chạy ngay

Dịch vụ đọc mới ở `server/organization/queries.ts`; ghi mới ở một khối riêng cuối `server/organization/service.ts`; route
ở `server/routes/organization.ts`. Mỗi route có `describeRoute`, `apiValidator`, `ApiError`, test đã đăng nhập, chưa đăng
nhập (401), thiếu quyền (403). Email chỉ trả cho người có `settings:org.units` update (quyết định 4); người chỉ có read
nhận `email: null`.

1. `GET /org/units/:unitId/members` có giới hạn: `limit` (mặc định 50, tối đa 100), `offset`, `q` (không dấu: tên, tên
   đăng nhập, chức danh), `position` (`head`, `deputy`, `dispatcher`, `lead`, `secondary`, `nonMember`, `disabled`),
   `scope=subtree`; đọc limit+1 trả `hasMore`; trang đầu trả thêm `counts` theo từng giá trị `position`; mỗi dòng có
   `positions`, `isMember`, `disabled`, tên đơn vị chính. Chỉ `unit-members.tsx` đọc route này (các chỗ khác chỉ POST),
   nên cách gọi cũ bỏ cùng lúc với trang mới; T-S giữ cách gọi cũ (không tham số thì trả như hiện nay nhưng có giới hạn
   1.000) cho tới khi T-C1 vào main.
2. `GET /org/people?q=` (R): tối đa 20 người, mỗi người kèm đơn vị, Vị trí, đơn vị chính. `/org/userOptions` cần quyền
   sửa nên không dùng được cho người chỉ xem.
3. `POST /org/units/:unitId/members/transfer` {userIds (tối đa 200), targetId} (U): chuyển trong một transaction sang đơn
   vị khác, giữ chức danh, đơn vị chính đi theo nếu đơn vị cũ là đơn vị chính; một dòng nhật ký mỗi người.
4. `POST /org/members/resolve` {lines (tối đa 200)} (U): đối chiếu username hoặc email, trả `matched`, `unknown`,
   `duplicate`, `alreadyMember` (theo `unitId` gửi kèm).
5. `GET /org/units/:unitId/archiveImpact` (U): số đơn vị bên dưới, số người mất vai trò qua đơn vị, số bước gửi việc về
   (`stepsTo` của dịch vụ phân việc), vai trò gán tại đơn vị.
6. `GET /org/units/:unitId/overview` (R), thêm vì Tổng quan được giữ: số của nhánh (người, trực tiếp, kiêm nhiệm, đơn vị
   bên dưới, độ sâu, lưu trữ); `issues` là bảy việc của mục 5 với `count` và 3 mẫu `{ id, title }` hoặc `{ userId, name }`;
   `children` tối đa 12 kèm `total`; `recent` 6 dòng nhật ký Tổ chức của các đơn vị trong nhánh. Cách nhận việc và bước
   gửi việc về đọc qua dịch vụ phân việc (một hàm đọc hàng loạt thêm ở cuối `server/assignment/service.ts` nếu chưa có).
   Nhật ký: nhật ký hiện lọc được một đối tượng (`objectType` + `objectId`) chứ chưa lọc một tập; thêm tham số `objectIds`
   (tối đa 500) vào truy vấn trong `server/audit/service.ts`, kiểm có index trên (`objectType`, `objectId`, thời gian),
   thiếu thì thêm migration mới.
7. Đặt trưởng không là thành viên: `PATCH /org/units/:unitId` {headId} đã làm được, không cần thêm.

File được sửa: `server/organization/queries.ts` (mới), khối cuối `server/organization/service.ts`,
`server/routes/organization.ts`, hàm đọc hàng loạt cuối `server/assignment/service.ts`, tham số `objectIds` trong
`server/audit/service.ts`, migration nếu thiếu index; test mới `tests/server/organization-members-page.test.ts`,
`organization-people.test.ts`, `organization-transfer.test.ts`, `organization-resolve.test.ts`,
`organization-overview.test.ts` (dữ liệu sinh như prototype: 400 đơn vị, 7 cấp), giữ xanh `tests/server/organization*.test.ts`;
`.agents/rules/organization.md` mục Endpoints.

### Đường nối giữa T-C1 và T-C2

T-C2 sở hữu `client/pages/settings/organization/chart/` và `overview/`, cùng `unit-table.tsx` và `unit-intake.tsx`. T-C1
chỉ import từ `chart/index.ts` và `overview/index.ts`. Việc đầu tiên của T-C2 (một commit nhỏ, đẩy sớm) là tạo hai file
index với đúng các props dưới đây và cách làm tạm (gọi lại `org-chart.tsx`, `unit-overview.tsx`, `unit-table.tsx`,
`unit-intake.tsx` hiện có), để T-C1 viết theo ngay từ đầu.

```ts
// client/pages/settings/organization/chart/index.ts (T-C2)
export interface OrgChartProps {
  readonly units: readonly OrgUnitRow[]; // GET /api/org/units, trang đã tải
  readonly selectedId: string | null;
  readonly params: URLSearchParams; // q, hl (noHead | empty)
  readonly go: (patch: Record<string, string | null>) => void; // đổi tham số trên URL
  readonly showArchived: boolean; // theo bộ lọc của cây
  readonly listShown: boolean;
  readonly onToggleList: () => void; // nút ▥; T-C1 bỏ listHidden
  readonly onSelect: (unitId: string) => void; // T-C1 chọn ở cây, vẫn ở sơ đồ
  readonly onOpen: (
    unitId: string,
    tab: 'overview' | 'members' | 'children',
  ) => void;
  readonly onClose: () => void; // "‹ Về đơn vị"
}
export function OrgChart(props: OrgChartProps): ReactElement; // thanh công cụ, khung kéo, bản đồ nhỏ, thẻ đơn vị; dưới 768px dạng Danh sách và Hình
export function chartLayout(
  units: readonly OrgUnitRow[],
  open: ReadonlySet<string>,
): ChartLayout; // hàm thuần, có test

// client/pages/settings/organization/overview/index.ts (T-C2)
export type OverviewGo =
  | {
      readonly tab: 'children';
      readonly filter: 'noHead' | 'empty' | 'noDisp' | 'noRecv' | 'archSteps';
    }
  | {
      readonly tab: 'members';
      readonly position: 'lead' | 'disabled';
      readonly subtree: boolean;
    }
  | { readonly noUnit: true }
  | { readonly chart: 'noHead' | 'empty' };
export interface UnitOverviewProps {
  readonly unitId: string;
  readonly canEdit: boolean;
  readonly onGo: (go: OverviewGo) => void;
  readonly onSelect: (unitId: string) => void;
  readonly onPerson: (userId: string) => void; // T-C1 mở hồ sơ người
}
export function UnitOverview(props: UnitOverviewProps): ReactElement; // gọi GET /org/units/:id/overview
export interface UnitChildrenProps {
  readonly unit: OrgUnitRow;
  readonly units: readonly OrgUnitRow[];
  readonly canEdit: boolean;
  readonly params: URLSearchParams; // all, f
  readonly go: (patch: Record<string, string | null>) => void;
  readonly onSelect: (unitId: string) => void;
  readonly onMove: (unitIds: readonly string[]) => void; // hộp Chuyển cấp trên của T-C1
  readonly onArchive: (unitIds: readonly string[]) => void; // hộp Lưu trữ của T-C1
  readonly onCreate: (parentId: string) => void;
}
export function UnitChildren(props: UnitChildrenProps): ReactElement;
export function UnitIntake(props: {
  readonly unitId: string;
  readonly canEdit: boolean;
}): ReactElement;
```

T-C1 đặt `OrgChart` vào chỗ của DetailPane khi `v=chart` (cây ẩn trừ khi `listShown`), và `UnitOverview`,
`UnitChildren`, `UnitIntake` vào TabBody của ba tab tương ứng. Các hộp thoại (chuyển cấp trên, lưu trữ, tạo đơn vị) là của
T-C1, T-C2 gọi qua callback.

### Phiên T-C1: vỏ trang, cây, Thành viên, hộp thoại

Việc: hai prop khuôn (mục 9); trang viết lại trên `ListDetail` với URL `u`, `t`, `v`, `q`, `hl`; cây (dòng 32px, tìm đơn
vị và người, nhảy kết quả, lọc, ⋯ mở theo cấp, chân "Người chưa có đơn vị"); đầu chi tiết (mã, đường dẫn, Sơ đồ, ⓘ, ⋯,
Khôi phục) và bốn tab; tab Thành viên theo endpoint 1; hộp Thêm người (chọn, dán danh sách theo endpoint 4, Vị trí, "Cũng
là thành viên" bật sẵn); hồ sơ người dạng sheet theo endpoint 2; hộp Chuyển cấp trên, Chuyển sang đơn vị khác (endpoint
3), Lưu trữ (endpoint 5), Tạo và Sửa; quyền chỉ xem; trạng thái tải, trống, lỗi; các khổ.

File được sửa:

- `client/components/list-detail/list-pane.tsx`, `list-detail.tsx`: chỉ hai prop ở mục 9;
- `client/pages/settings/organization/`: `index.tsx`, `routes.ts`, `unit-tree.tsx`, `unit-detail.tsx`,
  `detail-parts.tsx`, `unit-members.tsx`, `membership.tsx`, `user-picker.tsx`, `user-units.tsx`, `unit-drawer.tsx`,
  `unit-actions.tsx`, `unit-menu.tsx`, `unit-form.tsx`, `unit-edit.tsx`, `model.ts` (thêm, không đổi tên),
  `use-media-query.ts` (bỏ khi đã dùng của khuôn), mới `add-people-dialog.tsx`, `tree-row.tsx`;
- nhóm `org` trong `client/locales/{en-US,zh-CN,vi-VN}.ts`;
- `client/pages/settings/page-permission-titles.ts` nếu có trang hay lớp phủ mới;
- test: `tests/client/organization-page.test.tsx` (sửa), mới `tests/client/org-tree.test.tsx`,
  `tests/client/org-add-people.test.tsx`, `tests/client/org-read-only.test.tsx`, test cho hai prop trong test của
  `list-detail`; giữ xanh `tests/client/units-tab.test.tsx`; Playwright mới `tests/playwright/organization-page.spec.ts`
  (1440, 768 cảm ứng, 390: tìm người, thêm người dán danh sách, đổi trưởng không là thành viên, Hoàn tác);
- `.agents/rules/organization.md` mục "Client pages", `.agents/rules/components.md` một câu về hai prop.

### Phiên T-C2: Tổng quan, sơ đồ toàn cây, Đơn vị con, Nhận việc

Việc: đường nối ở trên; sơ đồ toàn cây đủ các ý ở mục 5 (bố cục cột dọc, mở 2 cấp, ô đứng yên khi mở, kéo, phóng to,
bản đồ nhỏ, tìm, tô nổi, thẻ đơn vị, dạng Danh sách và Hình trên điện thoại); Tổng quan theo endpoint 6; tab Đơn vị con
(Trực tiếp, Mọi cấp, chip lọc kể cả ba chip đến từ Tổng quan, hàng loạt qua callback); tab Nhận việc. Sơ đồ dùng React
Flow như `org-chart.tsx` hiện nay (kéo, phóng to, hai ngón, `MiniMap`, `setCenter` có sẵn) nhưng thay bố cục ELK bằng
`chartLayout` của mình, vì ELK không xếp được cột dọc cho nhánh đông con. Giữ kiểu ô và màu theo token, không viền một
cạnh.

Làm sơ đồ, Đơn vị con và Nhận việc trước (không cần API mới); Tổng quan khi T-S có endpoint 6, trước đó để cách làm tạm.

File được sửa:

- mới: `client/pages/settings/organization/chart/**`, `client/pages/settings/organization/overview/**`;
- `unit-table.tsx`, `unit-intake.tsx`; xoá `org-chart.tsx`, `unit-overview.tsx` khi T-C1 không còn import;
- mới `client/locales/org-chart/{en-US,zh-CN,vi-VN}.ts`, cộng một dòng import và một khoá trong mỗi
  `client/locales/{en-US,zh-CN,vi-VN}.ts`;
- test: mới `tests/client/org-chart-layout.test.ts` (40 con thành 4 cột, ô đứng yên khi mở, 436 đơn vị mở hết không chồng
  nhau), `tests/client/org-chart.test.tsx` (tìm, tô nổi, ↑ ↓, chọn ô gọi `onSelect`), `tests/client/org-overview.test.tsx`
  (bảy việc, dòng số 0 ẩn, `onGo` đúng đích), `tests/client/org-children.test.tsx`; Playwright mới
  `tests/playwright/org-chart.spec.ts` (1440, 768 cảm ứng hai ngón, 390 dạng Danh sách);
- mới `.agents/rules/org-chart.md` và một dòng trong bảng Index của `AGENTS.md`.

### Kiểm khi giao

Mỗi phiên chạy kiểm trong phạm vi file của mình, lần lượt qua `flock /tmp/erp2-heavy.lock` (lint file vừa sửa, tsc của gói,
test liên quan, Playwright), không chạy song song tsc, eslint, Playwright. T-S chạy thêm
`tests/server/authorization-assignment-safety.test.ts` nếu đụng khởi tạo quyền. T-C1 và T-C2 kiểm bằng tài khoản chỉ có
quyền xem: không thấy email, nút sửa tắt, gọi thẳng API ghi bị từ chối.

## 11. Tham khảo

Đã mở và chụp trong phiên thiết kế này:

- Odoo 18, tài liệu Departments: kanban, danh sách có đường dẫn cấp trên và màu, dạng cây phân cấp có Fold và Unfold.
- d3-org-chart: sơ đồ có số cấp dưới trên mỗi ô, mở từng nhánh.
- OrgChart JS (BALKAN): sơ đồ có tìm và thu gọn nhánh; trang Demos và demo "tree list layout" (nhánh đông con thành danh
  sách trong một ô).
- GoJS, mẫu "Organizational Chart Diagram with Overview and Search": bản đồ nhỏ có khung nhìn, các con ở cấp cuối xếp dọc
  thay vì trải ngang, ô tìm tô các ô khớp.
- Ant Design Tree: cây có tìm (bản demo tĩnh; gõ vào ô tìm qua script không ăn), cây có đường kẻ, cây cuộn ảo.
- Microsoft Entra, Administrative units: danh sách có tìm và "Add filters".
- Google Workspace, trang trợ giúp Organizational units: sơ đồ đơn vị và mục dành cho tổ chức lớn.
- Dribbble: Afternow (sơ đồ có "+8" ở nhánh thu gọn, thẻ chi tiết bên cạnh), WOW ERP (sơ đồ có ngăn sửa bên phải),
  Fello/Deel (sơ đồ), ROVA HR (tóm tắt phòng ban có lọc Trực tiếp và Tất cả), Justin Kwak (danh bạ nhân sự, danh sách và
  hồ sơ bên cạnh).
- ERPNext chạy local: cây Account, Cost Center, Item Group, Territory (dòng khoảng 32px, "Show all including disabled",
  Expand và Collapse). Department, Employee và Organizational Chart trả "Không được phép" với tài khoản demo nên không xem
  được.

Mở không được: trang org chart của HiBob, Factorial, Rippling, Personio, yFiles (demo orgchart), ChartHop và trang trợ
giúp Org explorer của Microsoft Teams trả 404; Pingboard chặn trình duyệt tự động (403). Mẫu "Incremental tree" của GoJS
mở được nhưng vùng vẽ trống lúc chụp.

Học được: cây dày một hàng mỗi dòng là chuẩn khi số đơn vị lớn; lọc "trực tiếp / mọi cấp" cho đơn vị con; số đếm trên
nhánh thu gọn; sơ đồ lớn cần bản đồ nhỏ, tìm có dời khung nhìn, và cách xếp dọc cho nhánh đông con; danh sách và hồ sơ cạnh
nhau cho tra cứu người.
