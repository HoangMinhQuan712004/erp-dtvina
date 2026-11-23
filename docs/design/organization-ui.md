# Trang Tổ chức: đề xuất làm lại giao diện

Trạng thái: đề xuất ngày 2026-11-24, chưa chốt, chưa làm. Mô hình dữ liệu và luật nghiệp vụ không đổi, vẫn theo
[organization.md](organization.md) và mục Tổ chức của [access-redesign.md](access-redesign.md). Tài liệu này chỉ đổi cách
trình bày và thao tác, và theo khuôn chung ở [roles-page-ui.md](roles-page-ui.md#4-khuôn-chung-danh-sách-và-chi-tiết)
(biến thể "Dạng cây").

Prototype bấm được, chạy offline, dữ liệu giả sinh bằng code: `storage/ui-workflow/organization/prototype.html` (không
nằm trong git). Ảnh hiện trạng `cur-*.png`, ảnh prototype `proto-<khổ>-<trạng thái>.png`, ảnh đo `measure-1440-*.png`,
ảnh tham khảo `ref-*.png` và `erpnext-*.png`, cùng thư mục.

## 1. Chẩn đoán

Đo trên app đang chạy (dữ liệu dev 14 đơn vị) ở 1440 và 390, tài khoản có quyền sửa.

**Khung trang tốn chỗ và cuộn chung.** Tiêu đề lớn, mô tả và ba tab Cây, Sơ đồ, Bảng chiếm khoảng 230px trước khi tới nội
dung. Cả trang cuộn một khối, nên khi cuộn danh sách thành viên thì ô tìm của cây và đầu đơn vị trôi mất. Ở 390, dòng
thành viên đầu tiên nằm ở khoảng 880px, dưới mép màn hình.

**Cây không chịu được dữ liệu lớn.** Mỗi dòng cao 44 tới 84px, hai ba hàng: tên, mã, "Trưởng: X", avatar chữ cái của
trưởng, số người. 14 đơn vị đã dài 1174px; 500 đơn vị sẽ là hàng chục màn hình. Tên trưởng hiện hai lần trong một dòng.
Ô tìm chỉ lọc theo tên đơn vị, không tìm được người.

**Một thông tin hiện ở nhiều chỗ.** Trưởng hiện ở 5 chỗ (dòng cây hai lần, đầu đơn vị, Tổng quan, bảng thành viên).
Người điều phối hiện ở 3 chỗ, cách nhận việc ở 2, đơn vị con ở cả cây và tab Tổng quan. Bốn ô số ở Tổng quan nhắc lại số
đã có trên cây.

**Thành viên khó thao tác.** Form thêm (Người cần thêm, Chức danh, Thêm, ô "đơn vị chính" kèm lời giải thích dài) luôn
mở, đẩy bảng xuống khoảng 240px. Bảng 10 dòng một trang, tên bị cắt, email nằm dưới tên, cột "Tài khoản: Hoạt động" lúc
nào cũng xanh. Cột đơn vị chính ghi "Phụ" mà không nói đơn vị chính là đâu. Muốn đặt một người ngoài đơn vị làm trưởng
phải thêm họ làm thành viên, đặt trưởng, rồi gỡ thành viên (khoảng 10 bấm). Công tắc "gồm đơn vị bên dưới" chỉ hiện khi
đơn vị có con, và server trả về toàn bộ danh sách không giới hạn (`GET /org/units/:id/members`), trái luật danh sách
có giới hạn của [architecture.md](architecture.md).

**Nhận việc rời rạc.** Bốn thẻ radio lớn, nút Lưu nằm giữa trang, danh sách bước gửi việc về nằm dưới mép màn hình.

**Lọc nằm sai chỗ.** "Chưa có trưởng" và "Chưa có người" chỉ có ở dạng Bảng, qua menu Lọc nhiều bước. Dạng Sơ đồ vẽ cả
cây, với 500 đơn vị thì không đọc được.

## 2. Nguyên tắc

1. Cây là bộ điều hướng, không phải nơi đọc thông tin: mỗi dòng một hàng, chỉ tên, một con số và một dấu cảnh báo.
2. Mỗi thông tin một chỗ. Trưởng, phó, điều phối là một Vị trí trong bảng thành viên, không lặp ở đầu trang hay ô số.
3. Một ô tìm cho cả đơn vị và người. Đơn vị đã lưu trữ cũng tìm được.
4. Mọi danh sách có giới hạn và phân trang ở server; trang chịu được 500 đơn vị, 5.000 người, đơn vị vài trăm người.
5. Thao tác hay làm nằm trên dòng (menu ⋯ cuối dòng) hoặc nút chính của tab, lưu ngay kèm Hoàn tác, đúng bảng "Ghi" của
   khuôn chung.
6. Màn cảm ứng và điện thoại dùng được như máy tính: vùng chạm 44px, không thao tác nào chỉ có khi rê chuột.

## 3. Hai hướng, đề xuất hướng A

**Hướng A, cây bên trái và chi tiết bên phải** (prototype làm theo hướng này). Cây là ListPane của khuôn chung, chi tiết
một đơn vị là DetailPane với bốn tab. Hợp với việc thường ngày: tìm một đơn vị hay một người rồi sửa tại đó. Dùng lại
toàn bộ thành phần khuôn chung đã có ở `client/components/list-detail/`.

**Hướng B, một bảng cây toàn trang và ngăn bên phải.** Mọi đơn vị là dòng của một bảng có cột (trưởng, số người, cách
nhận, trạng thái), mở một đơn vị thì ra ngăn chi tiết. Mạnh khi rà soát hàng loạt (so cột giữa các đơn vị, lọc rồi chọn
nhiều). Yếu khi sửa thành viên: ngăn bên phải hẹp cho một bảng vài trăm người, và ở 768 trở xuống ngăn che hết bảng.

Đề xuất A. Điểm mạnh của B được giữ trong tab Đơn vị con chế độ "Mọi cấp" (bảng có cột, lọc, chọn nhiều, chuyển và lưu
trữ hàng loạt), mở ở đơn vị gốc là thấy cả tổ chức.

## 4. Bố cục

```text
┌─ shell: ☰ Cài đặt hệ thống › Tổ chức ─────────────────────────────────────────────────── 🔔 ND ┐
├────────────────────────────────┬────────────────────────────────────────────────────────────────┤
│ [Tìm đơn vị, người…] ⚲ ⋯ +     │ ▣ Phòng Chăm sóc khách hàng                  ⓘ  ⋯              │ DetailHeader dính
│ 3/12 đơn vị khớp      ↑ ↓      │   PD.KD.PCSKH  Tổng công ty › Khối Kinh doanh                  │
│ ▾ ▣ Tổng công ty       3914    │   Thành viên 264  Đơn vị con 4  Nhận việc  Sơ đồ               │ DetailTabs
│   ▾ ▣ Khối Kinh doanh   820    │ ────────────────────────────────────────────────────────────── │
│     ▸ ▣ Phòng CSKH ⚠    264    │ [Tìm…] [Tất cả 264|Trưởng, phó, điều phối 9|…]                 │ TabToolbar
│     ▸ ▣ …                      │ [Gồm cả đơn vị bên dưới]              [+ Thêm người]           │
│                                │ bảng thành viên, dòng 40px, 50 dòng/trang, cuộn riêng          │ TabBody
│ ────────────────────────────── │                                                                │
│ ◌ Người chưa có đơn vị   64    │                                                                │
└────────────────────────────────┴────────────────────────────────────────────────────────────────┘
  ListPane 272px, kéo rộng 240–440px   DetailPane: phần còn lại
```

Trang không cuộn chung; cây và thân tab tự cuộn. Không còn tiêu đề trang lớn và ba tab Cây, Sơ đồ, Bảng: Bảng thành tab
Đơn vị con, Sơ đồ thành tab của từng đơn vị. Tab và đơn vị đang mở ghi trên URL.

## 5. Từng màn

### Cây (ListPane)

- Dòng 32px (44px trên màn cảm ứng): mũi tên mở, ô màu nhận diện 20px, tên một dòng cắt "…", ⚠ khi chưa có trưởng, một
  con số canh phải là số người ở đơn vị và mọi cấp dưới (tooltip ghi thêm số người trực tiếp). Thụt 12px mỗi cấp, nên cấp
  7 vẫn còn chỗ cho tên ở 272px. Đơn vị lưu trữ chữ mờ kèm biểu tượng hộp.
- Ô tìm không dấu, khớp tên, mã và tên người. Đơn vị khớp được tô đậm, các nhánh chứa nó tự mở, các nhánh khác ẩn; dòng
  "3/12 đơn vị khớp" kèm ↑ ↓ (và phím ↑ ↓, Enter) để nhảy giữa các kết quả. Người khớp hiện thành nhóm "Người" dưới các
  đơn vị: tên, đơn vị chính, chip Vị trí. Bấm một người mở hồ sơ người dạng sheet.
- Nút ⚲ mở bộ lọc: Hiện đơn vị đã lưu trữ; Chỉ đơn vị chưa có trưởng; Chỉ đơn vị chưa có người. Lọc dùng cùng cơ chế tô
  và nhảy như tìm, nên thấy ngay đơn vị nằm ở nhánh nào. Chấm số trên nút khi có lọc bật.
- Nút ⋯: Mở cấp 1, Mở tới cấp 2, Mở hết, Thu gọn hết. Nút + tạo đơn vị con của đơn vị đang chọn.
- Chân cây, sau đường kẻ: "Người chưa có đơn vị" kèm số. Mở ra là bảng những người đó, chọn nhiều rồi "Thêm vào đơn vị…".
- Kéo thả đơn vị để đổi cấp trên vẫn giữ trên chuột, nhưng không là cách duy nhất: ⋯ › Chuyển cấp trên… làm được trên mọi
  thiết bị.

### Đầu chi tiết (DetailHeader)

Ô màu 32px, tên, nhãn "Đã lưu trữ" hoặc "Hết hiệu lực" (khi một cấp trên bị lưu trữ), nút Khôi phục khi đơn vị đang lưu
trữ. Hàng dưới: mã và đường dẫn cấp trên, mỗi cấp bấm được. ⓘ mở popover: mã, đường dẫn đầy đủ, vai trò nhận qua đơn vị
này, ngày tạo. ⋯: Sửa thông tin, Thêm đơn vị con, Chuyển cấp trên…, Lưu trữ… hoặc Khôi phục, Xoá (tắt kèm lý do khi đơn
vị đã từng được dùng).

Không có tab Tổng quan. Những gì nó từng có đều đã có chỗ khác: trưởng, phó, điều phối ở bảng thành viên; đơn vị con ở cây
và tab Đơn vị con; cách nhận việc ở tab Nhận việc; số người trên tab.

### Tab Thành viên (mặc định)

- Bảng theo `DataTable`, dòng 40px, cột: người (avatar, tên, email nhạt cùng dòng), Vị trí (chip Trưởng, Phó, Điều phối;
  Thành viên là chữ nhạt, không chip), Chức danh, Đơn vị chính (✓ khi là đơn vị này, tên đơn vị khi khác), ⋯. Khi bật "Gồm
  cả đơn vị bên dưới" thêm cột Đơn vị.
- Người giữ vị trí lên đầu theo thứ tự Trưởng, Phó, Điều phối, rồi theo tên. Trưởng không là thành viên vẫn hiện, Vị trí
  ghi "Trưởng (không là thành viên)".
- Thanh công cụ: tìm trong đơn vị; nút gộp có số Tất cả, Trưởng, phó, điều phối, Kiêm nhiệm (đơn vị này không là đơn vị
  chính của họ), Không là thành viên; công tắc "Gồm cả đơn vị bên dưới" (luôn hiện, tắt kèm ⓘ khi không có đơn vị con);
  nút "Thêm người". Dưới thanh công cụ một dòng nhỏ: vai trò mà thành viên nhận qua đơn vị này, bấm được tới trang Vai trò.
- 50 dòng một trang, phân trang ở server.
- ⋯ cuối dòng: Đặt làm trưởng, Đặt làm phó hoặc Bỏ phó, Thêm điều phối hoặc Bỏ điều phối, Đặt đơn vị này làm đơn vị
  chính, Sửa chức danh, Chuyển sang đơn vị khác…, Gỡ khỏi đơn vị; với trưởng không là thành viên thì "Thêm làm thành
  viên". Đổi trưởng hỏi lại một lần ("A thay B làm trưởng"); các việc còn lại lưu ngay kèm Hoàn tác.
- Chọn nhiều dòng thì hiện thanh hàng loạt: Chuyển sang đơn vị khác…, Sửa chức danh, Gỡ khỏi đơn vị.

### Hộp "Thêm người"

Hai cách chọn: tìm và chọn từng người (chọn nhiều, mỗi người một chip), hoặc "Dán danh sách" username hay email mỗi dòng
một người; dòng không khớp được báo đỏ, dòng trùng hay đã là thành viên được báo vàng. Tuỳ chọn đi kèm trong cùng hộp:
Vị trí (Thành viên, Trưởng, Phó, Điều phối) và ô "Cũng là thành viên" khi chọn vị trí khác Thành viên; Chức danh; "Đặt
làm đơn vị chính", kèm ghi chú những ai sẽ đổi đơn vị chính từ đâu sang đây. Cuối hộp ghi vai trò mà những người này sẽ
nhận. Nút "Thêm 5 người" (hoặc "Đặt làm trưởng"), lưu khi bấm, toast Hoàn tác.

Một hộp này thay cả form thêm luôn mở lẫn đường vòng "thêm thành viên rồi đặt trưởng rồi gỡ".

### Hồ sơ người (sheet)

Mở từ kết quả tìm hay tên trong bảng. Dùng lại component Đơn vị của hồ sơ người dùng (`user-units.tsx`): danh sách đơn vị
của người đó, mỗi dòng có Vị trí và Chức danh, radio chọn đơn vị chính (lưu ngay, Hoàn tác), thêm và gỡ đơn vị. Link "Mở
hồ sơ đầy đủ" sang trang Người dùng. Từ 1024px là ngăn bên phải, dưới đó là bottom sheet.

### Tab Đơn vị con

Nút gộp Trực tiếp và Mọi cấp; chip lọc Chưa có trưởng, Chưa có người, Đã lưu trữ (chip có số 0 thì ẩn). Bảng: đơn vị (ô
màu, tên, đường dẫn khi xem Mọi cấp), trưởng, số người, cách nhận việc, trạng thái, ⋯. Chọn nhiều để Chuyển cấp trên… hay
Lưu trữ… hàng loạt. Nút "Đơn vị con" tạo mới. Mọi cấp ở đơn vị gốc là bảng toàn tổ chức, thay dạng Bảng cũ.

### Tab Nhận việc

Một câu nói cách đang dùng ("Việc gửi về được người điều phối chia cho từng người") kèm nút "Đổi cách nhận" mở hộp thoại
bốn lựa chọn, lưu khi bấm Lưu. Bên dưới, không phải cuộn, là bảng "Các bước gửi việc về đây": loại chứng từ, bước, quy
trình, link tới nơi sửa.

### Tab Sơ đồ

Chỉ vẽ cục bộ: cấp trên, đơn vị đang mở và các đơn vị con trực tiếp, tối đa 24 ô; quá thì ghi "+n đơn vị nữa" và link
sang tab Đơn vị con. Bấm một ô là mở đơn vị đó. Không vẽ cả cây 500 đơn vị.

### Hộp thoại

- Chuyển cấp trên…: ô chọn đơn vị tìm không dấu kèm đường dẫn (`/org/unitOptions`), tự loại chính nó và các đơn vị dưới
  nó, hiện đường dẫn mới trước khi bấm Chuyển.
- Lưu trữ…: nói trước ảnh hưởng bằng số: bao nhiêu đơn vị bên dưới hết hiệu lực theo, bao nhiêu người có đơn vị chính ở
  đây, bao nhiêu bước đang gửi việc về, vai trò gán tại đơn vị này. Không chặn, chỉ báo.
- Tạo đơn vị và Sửa thông tin: tên, mã gợi ý từ tên (kiểm trùng ngay khi gõ), cấp trên, màu nhận diện. Trưởng và phó đặt
  ở bảng thành viên, không ở form.

### Trạng thái

Đang tải là khung xương đúng bố cục (dòng cây, đầu, dòng bảng). Trống là một dòng kèm nút ("Đơn vị chưa có ai. Thêm
người"). Tìm không thấy là một dòng kèm "Xoá tìm". Không có quyền sửa thì nút vẫn hiện nhưng tắt, kèm ⓘ.

## 6. Dữ liệu lớn

Prototype sinh 436 đơn vị, sâu 7 cấp, 3.914 người, 64 đơn vị lưu trữ (khoảng 15%), 64 người chưa có đơn vị; 8% người
kiêm thêm một đơn vị; khoảng 12% trưởng lấy từ cấp trên, không là thành viên; tên dài; Khối Chi nhánh có 40 tỉnh; một
phòng 264 người, một tổ 142 người.

- Cây: tải một lần cả danh sách đơn vị như hiện nay (`GET /org/units`, 500 dòng nhẹ). Chỉ vẽ các nhánh đang mở; mặc định
  mở tới cấp 2 và nhánh chứa đơn vị đang chọn. Với 500 đơn vị mở hết là khoảng 16.000px ở 32px/dòng, vẫn chấp nhận được
  khi đã có tìm và nhảy kết quả; không cần cuộn ảo.
- Thành viên: trang 50 dòng ở server, tìm, lọc Vị trí, số theo từng Vị trí trả cùng trang đầu. "Gồm cả đơn vị bên dưới"
  ở đơn vị gốc là cả 5.000 người, vẫn phân trang.
- Tìm người: endpoint riêng, giới hạn 20 kết quả, mỗi người kèm đơn vị và Vị trí.
- Dán danh sách: server đối chiếu tối đa 200 dòng một lần.
- Sơ đồ: tối đa 24 ô.
- Tab Đơn vị con Mọi cấp: lọc và chia trang trên danh sách đơn vị đã có ở client (500 dòng), 100 dòng một trang.

## 7. Điện thoại và máy tính bảng

| Khổ       | Cách hiện                                                                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1440      | hai vùng, cây 272px kéo rộng được tới 440px                                                                                                                              |
| 1024–1279 | hai vùng, cây 240px                                                                                                                                                      |
| 768–1023  | một vùng; tên đơn vị ở đầu chi tiết là nút "▣ Phòng X ▾" mở cây dạng ngăn bên trái; vùng chạm 40px, ⋯ cuối dòng luôn hiện                                                |
| dưới 768  | hai màn: màn cây (toàn màn, dòng 44px) và màn đơn vị (nút ‹ về cây). Bảng thành viên thành thẻ hai hàng; hộp thoại, menu ⋯ và hồ sơ người là bottom sheet; nút + nổi góc |

Ảnh: `proto-1024-*.png`, `proto-768-*.png`, `proto-390-*.png` (10 trạng thái mỗi khổ).

## 8. Số đo trước và sau

Sau: bấm thật trên prototype ở 1440×900 bằng script (`measure.mjs`), gõ chữ không tính bấm; mọi việc đều 0 lần cuộn.
Trước: đếm trên app đang chạy, việc ghi "ước" là suy ra cho 500 đơn vị.

| Việc                                       | Trước                                        | Sau                                     |
| ------------------------------------------ | -------------------------------------------- | --------------------------------------- |
| Tìm một đơn vị, thấy nằm đâu               | 2 bấm (ước thêm 2–3 lần cuộn ở 500 đơn vị)   | 2                                       |
| Tìm một người: đơn vị nào, Vị trí gì       | không làm được ở trang này; qua Người dùng 4 | 1 (2 để xem đủ mọi đơn vị của họ)       |
| Xem trưởng, phó, điều phối                 | 1, điện thoại cần thêm 1 lần cuộn            | 1                                       |
| Thêm 5 người vào đơn vị                    | khoảng 9                                     | 7 chọn từng người, 3 dán danh sách      |
| Đổi trưởng, người mới đã là thành viên     | 5                                            | 4                                       |
| Đổi trưởng, người mới không là thành viên  | khoảng 10                                    | 5 (4 nếu họ cũng là thành viên)         |
| Đổi đơn vị chính của một người             | từ 4                                         | 3                                       |
| Chuyển một đơn vị sang cấp trên khác       | 5                                            | 4                                       |
| Lưu trữ / khôi phục đơn vị                 | 3 / 3                                        | 3 / 3, khôi phục tìm được ngay từ ô tìm |
| Xem cách nhận việc và các bước gửi việc về | 2 bấm, 1 lần cuộn                            | 2 (1 nếu đơn vị đang mở), 0 lần cuộn    |
| Liệt kê đơn vị chưa có trưởng              | khoảng 4 bấm và phải sang dạng Bảng          | 2                                       |

Các việc đổi trưởng và thêm người tính từ lúc đơn vị đã mở; chọn đơn vị trên cây thêm 1 bấm ở cả trước và sau.

## 9. Đổi khuôn chung đề xuất

Khuôn chung hợp với Tổ chức ở mọi phần chi tiết (DetailHeader, DetailTabs, TabToolbar, TabBody, cách lưu, các khổ). Bốn
chỗ cần thêm vào khuôn, chỉ áp cho biến thể Dạng cây; Vai trò và Người dùng không đổi:

1. Dòng cây 32px thay 40px (44px trên màn cảm ứng như cũ). Cây cần nhìn được nhiều cấp cùng lúc; ô màu 20px thay 24px.
2. ListPane kéo rộng được (240–440px, nhớ theo người dùng), vì tên đơn vị dài ở cấp sâu.
3. Đầu ListPane thêm nút ⋯ (mở, thu gọn theo cấp) cạnh Lọc và Tạo.
4. DetailHeader hiện mã và đường dẫn ở hàng dưới tên. Khuôn đang để mã trong Sửa thông tin; với đơn vị, mã cố định là thứ
   người ta tìm và nói với nhau, còn đường dẫn là cách duy nhất biết đơn vị nằm đâu khi mở từ tìm kiếm.

Chân ListPane đã có trong khuôn ("mục đặc biệt sau một đường kẻ"), dùng cho "Người chưa có đơn vị".

## 10. Kế hoạch làm

Đã đối chiếu với `server/routes/organization.ts`, `server/routes/assignment.ts`, `server/routes/permissions.ts` và
[.agents/rules/organization.md](../../.agents/rules/organization.md).

**Server, phải thêm hoặc sửa** (dịch vụ ở `server/providers/`, route ở `server/routes/organization.ts`, mỗi route có
test đã đăng nhập, chưa đăng nhập và không đủ quyền):

1. `GET /org/units/:unitId/members` có giới hạn: `limit` (tối đa 100), `cursor` hoặc `offset`, `q`, `position`
   (head, deputy, dispatcher, secondary, nonMember), `scope=subtree`; đọc limit+1 trả `hasMore`; trang đầu trả thêm số
   theo từng Vị trí; dòng có `position` và tên đơn vị chính. Chỉ `unit-members.tsx` đọc route này (các chỗ khác chỉ
   POST), nên đổi cùng lúc với trang.
2. `GET /org/people?q=` cho người có quyền đọc Tổ chức: tối đa 20 người, mỗi người kèm đơn vị, Vị trí, đơn vị chính.
   `/org/userOptions` hiện cần quyền sửa nên không dùng được cho việc này.
3. `POST /org/units/:unitId/members/transfer` {userIds, targetId, primary}: chuyển nguyên tử sang đơn vị khác, giữ chức
   danh, một dòng nhật ký mỗi người.
4. `POST /org/members/resolve` {lines}: đối chiếu tối đa 200 username hoặc email, trả khớp, không khớp, trùng.
5. `GET /org/units/:unitId/archiveImpact`: số đơn vị bên dưới, số người có đơn vị chính ở đây, số bước gửi việc về, vai
   trò gán tại đơn vị.
6. Đặt trưởng không là thành viên: `PATCH /org/units/:unitId` {headId} đã làm được, không cần thêm.

**Client** (`client/pages/settings/organization/`):

| File                                                                  | Việc                                                                                                  |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `index.tsx`                                                           | viết lại trên `ListDetail`; bỏ tiêu đề lớn và ba dạng Cây, Sơ đồ, Bảng; URL giữ đơn vị, tab, tìm, lọc |
| `unit-tree.tsx`                                                       | dòng 32px, tìm đơn vị và người, nhảy kết quả, lọc, mở theo cấp, chân "Người chưa có đơn vị"           |
| `unit-detail.tsx`, `detail-parts.tsx`                                 | DetailHeader mới (mã, đường dẫn, ⓘ, ⋯, Khôi phục), bốn tab                                            |
| `unit-overview.tsx`                                                   | bỏ                                                                                                    |
| `unit-members.tsx`, `membership.tsx`                                  | bảng phân trang server, Vị trí, nút gộp, menu dòng, hàng loạt; bỏ form thêm luôn mở                   |
| `user-picker.tsx`                                                     | hộp "Thêm người" với chọn nhiều và Dán danh sách, Vị trí, Chức danh, đơn vị chính                     |
| `unit-table.tsx`                                                      | thành tab Đơn vị con (Trực tiếp, Mọi cấp, chip lọc, hàng loạt)                                        |
| `unit-intake.tsx`                                                     | một câu và hộp "Đổi cách nhận"; bảng bước ngay dưới                                                   |
| `org-chart.tsx`                                                       | chỉ vẽ cục bộ, tối đa 24 ô                                                                            |
| `unit-actions.tsx`, `unit-menu.tsx`, `unit-form.tsx`, `unit-edit.tsx` | menu ⋯, hộp Chuyển cấp trên, Lưu trữ có số ảnh hưởng, form không còn trưởng và phó                    |
| `unit-drawer.tsx`                                                     | hồ sơ người dạng sheet, dùng lại `user-units.tsx`                                                     |
| `client/components/list-detail/`                                      | bốn điểm ở mục 9                                                                                      |
| `client/locales/en-US.ts`, `zh-CN.ts`                                 | chuỗi mới, theo bảng Từ ngữ                                                                           |

Test: route mới ở `tests/server/`; trang ở `tests/client/` từ `page-harness.test.tsx` (tìm người, thêm người dán danh
sách, đổi trưởng không là thành viên, Hoàn tác); Playwright ở 1440 và 390 cho tìm, thêm, đổi trưởng.

Thứ tự: server 1 và 2 trước (trang mới cần chúng), khuôn chung (mục 9) song song; rồi cây và Thành viên; rồi các tab
còn lại và hộp thoại.

## 11. Cần chủ dự án quyết

1. Hướng A hay hướng B (mục 3). Đề xuất A.
2. Bỏ tab Tổng quan và sơ đồ toàn cây; sơ đồ chỉ còn cục bộ. Nếu cần in sơ đồ cả tổ chức thì làm riêng như một báo cáo.
3. Khi thêm trưởng, phó hay điều phối từ ngoài đơn vị, ô "Cũng là thành viên" mặc định bật hay tắt. Prototype để bật.
4. Người chỉ có quyền đọc Tổ chức có được tìm người và thấy email không (endpoint 2).
5. Bốn điểm đổi khuôn chung ở mục 9.

## 12. Tham khảo

Đã mở và chụp trong phiên thiết kế này:

- Odoo 18, tài liệu Departments: kanban, danh sách có đường dẫn cấp trên và màu, dạng cây phân cấp có Fold và Unfold.
- d3-org-chart: sơ đồ có số cấp dưới trên mỗi ô, mở từng nhánh.
- OrgChart JS (BALKAN): sơ đồ có tìm và thu gọn nhánh.
- Ant Design Tree: cây có tìm (bản demo tĩnh; gõ vào ô tìm qua script không ăn), cây có đường kẻ, cây cuộn ảo.
- Microsoft Entra, Administrative units: danh sách có tìm và "Add filters".
- Google Workspace, trang trợ giúp Organizational units: sơ đồ đơn vị và mục dành cho tổ chức lớn.
- Dribbble: Afternow (sơ đồ có "+8" ở nhánh thu gọn, thẻ chi tiết bên cạnh), WOW ERP (sơ đồ có ngăn sửa bên phải),
  Fello/Deel (sơ đồ), ROVA HR (tóm tắt phòng ban có lọc Trực tiếp và Tất cả), Justin Kwak (danh bạ nhân sự, danh sách và
  hồ sơ bên cạnh).
- ERPNext chạy local: cây Account, Cost Center, Item Group, Territory (dòng khoảng 32px, "Show all including disabled",
  Expand và Collapse). Department, Employee và Organizational Chart trả "Không được phép" với tài khoản demo nên không xem
  được.

Mở không được: trang org chart của HiBob, Factorial, Rippling và Personio đều trả 404.

Học được: cây dày một hàng mỗi dòng là chuẩn khi số đơn vị lớn; lọc "trực tiếp / mọi cấp" cho đơn vị con; số đếm trên
nhánh thu gọn; sơ đồ chỉ hữu ích khi vẽ cục bộ; danh sách và hồ sơ cạnh nhau cho tra cứu người.
