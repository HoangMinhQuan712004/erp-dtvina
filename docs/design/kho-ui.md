# Kho: thiết kế màn hình (KD, 15/12/2026)

> **Phạm vi (chủ dự án 2026-12-22):** bố cục trong tệp này chỉ đúng cho bản đủ. Dự án đóng `fullEntry` theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md) và các mẫu ghi ở đó, ở cả màn nhập lẫn màn xem. Luồng, trạng thái và luật nghiệp vụ đúng cho cả hai bản.

Mẫu HTML tĩnh ở `docs/design/mockups/kho/`. Mở thẳng file trong trình duyệt. Thêm `?s=<trạng thái>` để chọn trạng thái,
`&t=dark` để xem nền tối. Góc phải dưới có bảng chọn trạng thái; ảnh chụp dùng `&shot=1` để ẩn bảng đó. Ảnh chụp ở
`storage/ui-workflow/kho/mau/<màn>-<trạng thái>-<khổ>.png`. Ảnh tham khảo (ERPNext và 6 mẫu web) ở
`storage/ui-workflow/kho/refs/`.

Dữ liệu giả xuyên suốt: một công ty rang xay và bán cà phê, chế độ TT133, kê khai thường xuyên, tách tài khoản kho theo
loại hàng (152, 153, 155, 156). Có năm kho: Kho tổng Thủ Đức, Kho xưởng rang Bình Dương, Cửa hàng Lê Lợi, Cửa hàng Thảo
Điền và Kho đang đi đường. Cùng một con số khớp giữa các màn. Ví dụ, Cà phê nhân Arabica ở Kho tổng có sổ sách 200 kg,
đếm được 198,5 kg, giá trị 36.206.400 đ. Số này giống nhau ở Kiểm kê, Sổ kho, Tồn kho và Mặt hàng, và lớp tồn FIFO tính ra
đúng số đó.

Khung dùng chung:

- `kho.css`: token, khung app, bảng, ngăn bản ghi, hộp thoại, thẻ điện thoại.
- `kho.js`: khung app, đầu ngăn, tab, định dạng số.
- `icons.js`: biểu tượng lucide trích từ `node_modules`.

Ngôn ngữ hình ảnh theo `record-layout.html` và `line-details.html`.

| Màn                        | File             | Trạng thái (`?s=`)                                                                                                                       |
| -------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Phiếu kho                  | `phieu-kho.html` | `list`, `empty`, `xuat-nhap`, `xuat-dong`, `xuat-sokho`, `xuat-lo`, `nhap-nhap`, `chuyen`, `chuyen-lienket`, `chuyen-nhatky`, `nhap-huy` |
| Kiểm kê                    | `kiem-ke.html`   | `dem`, `dem-lech`, `lay-hang`, `dau-ky`, `duyet`, `dem-kkdk`                                                                             |
| Sổ kho                     | `so-kho.html`    | `the` (một mặt hàng ở một kho), `all`                                                                                                    |
| Tồn kho                    | `ton-kho.html`   | `item`                                                                                                                                   |
| Trang chủ Kho              | `trang-chu.html` | `mac-dinh`, `hover`, `moi`                                                                                                               |
| Mặt hàng                   | `mat-hang.html`  | `ton`, `k2`, `sua`, `book`, `moi`, `moi99`, `doi`                                                                                        |
| Kho                        | `kho.html`       | `ton`, `menu`, `nhom`                                                                                                                    |
| Thiết lập kho, Cuối kỳ kho | `thiet-lap.html` | `form`, `ban-le`, `ky`, `chot`, `chay`, `kkdk`, `kkdk-thieu`, `kkdk99`                                                                   |

**Phần K5.** Mức tồn tối thiểu, số đặt thêm, "Đủ dùng", cảnh báo dưới mức và dòng "Đặt mức tối thiểu cho kho khác" thuộc
K5 (đặt hàng lại). Bản dựng K2 không có các phần đó; mẫu `mat-hang.html?s=k2` vẽ tab Tồn kho của bản K2. Ở các màn khác,
chỗ nào ghi "(K5)" dưới đây là phần chỉ hiện khi K5 làm xong.

## 1. Phiếu kho

**Đến để làm gì.** Ghi hàng vào kho, lấy hàng ra khỏi kho, hoặc chuyển hàng giữa hai kho mà không qua hoá đơn. Tìm lại một
phiếu đã lập. Xem phiếu chuyển nào còn hàng đang đi đường.

**Danh sách.**

- Thẻ lọc nhanh: Tất cả, Nhập kho, Xuất kho, Chuyển kho.
- Thanh công cụ: tìm, Lọc, nút bật "Đã huỷ" (mặc định ẩn phiếu đã huỷ, chân bảng ghi "ẩn 1 phiếu đã huỷ"), Bộ lọc đã lưu,
  Xuất Excel.
- Cột Số có diễn giải ở dòng phụ.
- Cột Trạng thái có thêm gợi ý tính từ dữ liệu: "Thiếu tồn 1 dòng" (đỏ) cho phiếu nháp sẽ bị chặn, "Đi đường 7 ngày" (vàng)
  cho phiếu chuyển chưa nhận đủ.
- Cột Kho ghi "từ → đến".
- Trên điện thoại, danh sách thành thẻ.
- Danh sách trống có hai lối bắt đầu: "Nhập tồn đầu kỳ" (mở phiếu kiểm kê mục đích Tồn đầu kỳ) và "Lập phiếu nhập kho".

**Lập phiếu xuất** (`xuat-nhap`):

1. Bấm Thêm. Phiếu mở ở trạng thái nháp, ô nào cũng sửa thẳng được, không có bước "Sửa".
2. Chọn Loại phiếu, ví dụ "Xuất dùng nội bộ". Loại phiếu quyết mục đích (nhập, xuất, chuyển), tài khoản đối ứng mặc định
   và tiền tố số phiếu.
3. Chọn Kho xuất ở dải ô đầu phiếu.
4. Thêm dòng. Chọn mặt hàng xong là cột "Tồn ở kho xuất" và "Đơn giá vốn" hiện ngay. Gõ số lượng thì Thành tiền tính ngay.
   - Đơn giá của mặt hàng tính bình quân cuối kỳ có nhãn "tạm".
   - Dòng nào lấy hàng ở kho khác kho đầu phiếu thì có thẻ tên kho dưới tên mặt hàng.
5. Dòng vượt tồn bị viền đỏ và ghi "48, thiếu 12". Hộp lỗi trên bảng có nút "Mở dòng 2".
6. Mở chi tiết dòng (`xuat-dong`): hộp 40rem, trên điện thoại là tấm đáy.
   - Phần "Sửa được": kho, số lượng (lỗi ghi rõ "Kho tổng Thủ Đức còn 48 kg"), tài khoản đối ứng, trung tâm chi phí.
   - Phần "Tồn của mặt hàng ở các kho": cho biết kho nào còn hàng để đổi kho.
   - Phần "Thông tin": nhóm hàng, cách tính giá, tài khoản kho.
7. Cột thuộc tính bên phải:
   - Giá trị xuất, kèm "Theo giá vốn lúc 10:42…" vì máy tính lại khi xác nhận;
   - Kế toán: tài khoản đối ứng, trung tâm chi phí, dự án; tài khoản kho ghi "theo mặt hàng";
   - Người.
8. Tab Sổ kho và Bút toán xem trước được ngay khi còn nháp (`xuat-sokho`). Hộp vàng ghi rõ chưa có gì được ghi.
9. Lưu nháp bằng Ctrl S. Xác nhận bằng nút chính.

**Phiếu nhập** (`nhap-nhap`):

- Đơn giá nhập gõ tay.
- Có cột "Chi phí bổ sung". Bảng chi phí bổ sung (cước xe, tài khoản 6421) chia vào các dòng nhập theo giá trị.
- Dòng giá 0 có hộp giải thích cờ "Cho phép giá vốn 0".
- Có công tắc "Phiếu đầu kỳ".
- Đối ứng 711.

**Phiếu chuyển hai bước** (`chuyen`):

- Chip "Đã duyệt" và "Nhận một phần". Nút chính là "Nhận hàng".
- Cột "Đã nhận ở Lê Lợi" ghi Đủ, một phần, hoặc Chưa nhận.
- Hộp thông tin ghi phiếu này không sinh bút toán vì mọi kho cùng tài khoản 156.
- Cột phải: giá trị đã nhận, thanh tiến độ, phần còn đi đường.
- Tab Liên kết (`chuyen-lienket`): phiếu nhận hàng đã lập và chứng từ gốc.
- Tab Nhật ký (`chuyen-nhatky`): lọc theo thời gian, loại thay đổi, người; mỗi thay đổi ghi cũ → mới.

**Xuất mặt hàng tính giá đích danh** (`xuat-lo`, PXK-2026-00043 ở Kho xưởng rang Bình Dương):

- Bảng dòng có thêm cột "Lô nhập". Mặt hàng tính cách khác thì ô này ghi "Không theo lô" mờ.
- Bấm ô lô mở danh sách ngay trong bảng: số phiếu nhập, ngày nhập, số còn của lô, đơn giá lô. Lô đã hết không có trong danh
  sách; lô đã chọn ở dòng khác vẫn chọn được nếu còn hàng.
- Một dòng một lô. Cần lấy hai lô thì thêm dòng (mẫu: Geisha 5 kg lô PNK-2026-00098 và 2 kg lô PNK-2026-00113).
- Số lượng vượt số còn của lô thì báo lỗi ngay ở ô, không cho lô âm.
- Đơn giá vốn của dòng là đơn giá lô, không có nhãn "tạm". Cột "Tồn ở kho xuất" ghi thêm "còn của lô".
- Chân danh sách lô: "Chọn đúng lô đã nhập. Một dòng một lô; cần lấy nhiều lô thì thêm dòng. Không xuất quá số còn của lô."
- Trên điện thoại, thẻ dòng có ô Lô nhập cao 44px, mở tấm đáy chọn lô.

**Danh sách ở 1440 và 1024.** Mọi cột vừa khổ, không cuộn ngang. Diễn giải xuống dòng, không cắt "…". Chip trạng thái và
gợi ý xuống dòng trong ô.

**Phiếu đã huỷ** (`nhap-huy`):

- Chip "Đã huỷ". Nút chính "Sửa đổi" tạo bản sửa đổi.
- Hộp ghi sổ kho và bút toán đã ghi đảo ngày nào, kèm lý do huỷ.
- Dòng hàng chỉ đọc.

**Trạng thái phải mở khi kiểm:**

- Danh sách và danh sách trống.
- Phiếu xuất nháp có dòng thiếu tồn, ở 1440, 1024 và 390.
- Chi tiết dòng 2, ở 1440 (hộp) và 390 (tấm đáy).
- Tab Sổ kho xem trước.
- Phiếu nhập có chi phí bổ sung.
- Phiếu chuyển đã nhận một phần, cùng tab Liên kết và Nhật ký.
- Phiếu đã huỷ.

**Khác ERPNext và vì sao.**

- ERPNext Stock Entry có hơn mười mục đích, phần lớn cho sản xuất và gia công. K2 chỉ có nhập, xuất, chuyển và chuyển hai
  bước, theo `kho-plan.md`. Ô "Loại phiếu" giữ như Stock Entry Type nên sau này thêm loại được.
- ERPNext chỉ hiện tồn và đơn giá trong form chi tiết dòng, và báo thiếu tồn lúc Submit. Ở đây cột tồn và đơn giá có sẵn
  trong bảng, thiếu tồn báo ngay khi gõ, vì người lập phiếu cần biết trước khi bấm xác nhận.
- ERPNext "End Transit" đổi tên thành "Nhận hàng". Trạng thái nhận một phần là chip tính từ phần trăm đã chuyển.
- ERPNext chỉ xem sổ kho và bút toán sau khi Submit. Ở đây xem trước được khi còn nháp.
- Trạng thái dùng tên chung của app: Nháp, Đã duyệt, Đã huỷ (record-layout luật 33). ERPNext gọi là Draft, Submitted,
  Cancelled; brief gọi là "đã ghi sổ".
- Số phiếu theo mục đích (PNK, PXK, PCK). ERPNext dùng một dãy MAT-STE.
- Tab Liên kết: Connections của ERPNext ở Stock Entry chỉ có Stock Reservation, nên tab này hiện phiếu nhận hàng và chứng từ
  gốc, là thứ người dùng cần lần theo.

## 2. Kiểm kê

**Đến để làm gì.** Đếm hàng thực tế và ghi phần thừa thiếu vào sổ, hoặc nhập tồn đầu kỳ khi bắt đầu dùng phần mềm.

**Các bước kiểm kê** (`dem`):

1. Tạo phiếu, mục đích "Kiểm kê". Chọn kho và thời điểm kiểm.
2. Bấm "Lấy hàng từ kho" (`lay-hang`): chọn kho, thời điểm, nhóm hàng, mặt hàng, và có bỏ qua hàng đang hết tồn hay không.
   Nút ghi "Lấy 52 mặt hàng". Máy điền tồn sổ và đơn giá.
3. Nếu có phiếu kho nháp của kho đó trước thời điểm kiểm, hộp vàng báo chúng không được tính vào tồn sổ, kèm nút "Xem 2 phiếu".
4. Gõ số đếm vào cột Số đếm. Chênh lệch số lượng và giá trị tính ngay.
   - Khớp thì chữ "Khớp" màu xanh.
   - Thừa hoặc thiếu thì có dấu + hoặc −.
   - Để trống nghĩa là "Giữ số sổ".
5. Thẻ lọc "Tất cả 52, Chưa đếm 14, Lệch 5, Khớp 33" giúp đếm tiếp chỗ còn dở. `dem-lech` là trạng thái đang lọc dòng lệch.
6. Cột phải:
   - Tổng thừa, tổng thiếu, chênh lệch ròng;
   - Tiến độ đếm 38/52;
   - Bút toán khi xác nhận, tách hai dòng: "Thiếu: Nợ 1381, Có tài khoản kho" và "Thừa: Nợ tài khoản kho, Có 3381";
   - Kế toán: "Tài khoản cho hàng thiếu" (mặc định 1381) và "Tài khoản cho hàng thừa" (mặc định 3381), lấy từ Thiết lập kho.
     Ghi chú dưới hai ô: "Chưa rõ nguyên nhân thì để 1381 và 3381, xử lý sau bằng chứng từ kế toán."
7. Xác nhận. Phiếu đã duyệt (`duyet`) chỉ còn các dòng có thay đổi. Hộp ghi 47 dòng khớp đã bỏ. Có nút "In biên bản".

**Tồn đầu kỳ** (`dau-ky`):

- Mục đích "Tồn đầu kỳ", đối ứng 33882 "Tài khoản tạm đầu kỳ".
- Dòng của mặt hàng đã có phát sinh ở kho đó bị báo lỗi ngay ("đã có phát sinh từ 03/12").
- Gợi ý dán từ Excel.

**Công ty kiểm kê định kỳ** (`dem-kkdk`): phiếu kiểm kê cuối kỳ vẫn đếm như trên, nhưng không ghi bút toán thừa thiếu.

- Cột phải không có nhóm "Bút toán khi xác nhận".
- Nhóm Kế toán chỉ còn dòng chữ "Số đếm dùng cho kết chuyển cuối kỳ, không ghi bút toán thừa thiếu".
- Tab Bút toán đếm 0.
- Số đếm đi vào bước 2 của Cuối kỳ kho (mục 8).

**Trạng thái phải mở:**

- Phiếu đang đếm, ở 1440, 1024 và 390.
- Đang lọc dòng lệch.
- Hộp lấy hàng.
- Tồn đầu kỳ có dòng lỗi.
- Phiếu đã duyệt.
- Đang đếm ở công ty kiểm kê định kỳ, ở 1440 và 390.

**Khác ERPNext và vì sao.**

- ERPNext Stock Reconciliation bắt gõ số lượng ở mọi dòng và chỉ tính chênh lệch khi lưu. Ở đây chênh lệch hiện ngay và có
  tiến độ đếm, vì kiểm kê thật kéo dài nhiều giờ và người đếm cần biết còn bao nhiêu dòng.
- Ô trống là "Giữ số sổ", ứng với việc ERPNext bỏ dòng không đổi khi Submit. Hai cách cho cùng kết quả, cách này đỡ phải gõ
  lại số sổ.
- Lỗi "mặt hàng đã có phát sinh" của Opening Stock hiện trên dòng ngay. ERPNext chỉ báo khi lưu.

## 3. Sổ kho

**Đến để làm gì.** Lần lại từng lần hàng vào ra. Đối chiếu với thủ kho (thẻ kho). Tìm vì sao tồn hay giá vốn lệch.

**Các bước:**

1. Chọn khoảng ngày, kho và mặt hàng ở thanh lọc. Có Lọc, Báo cáo đã lưu, Xuất Excel và ⋯.
2. Nếu chọn đúng một mặt hàng ở một kho (`the`), báo cáo thành thẻ kho:
   - nút "In thẻ kho";
   - chip cách tính giá và tài khoản kho;
   - hai ô số Nhập và Xuất trong kỳ;
   - dòng tồn đầu kỳ, mỗi chứng từ một dòng (nhập, xuất, tồn, đơn giá vốn, giá trị thay đổi, giá trị tồn), và dòng tồn
     cuối kỳ.
3. Nếu chọn nhiều (`all`), mỗi dòng có thêm kho và mặt hàng.
   - Dòng dùng đơn giá tạm có nhãn "tạm".
   - Hộp thông tin nói đơn giá tạm sẽ tính lại khi chốt tháng, kèm nút sang Cuối kỳ kho.
   - Phân trang bằng số ("1–50 trên 1.284 dòng").

**Trạng thái phải mở:** `the` và `all`, ở 1440 và 390.

**Khác ERPNext.** ERPNext Stock Ledger có khoảng 25 cột. Ở đây chỉ giữ các cột để đối chiếu; cột khác bật lại được qua cài
đặt cột của DataTable. Dạng thẻ kho khi chọn một mặt hàng ở một kho là của mẫu sổ Việt Nam. ERPNext không có đơn giá tạm
vì không có bình quân cuối kỳ.

## 4. Tồn kho

**Đến để làm gì.** Biết hàng nào còn bao nhiêu, ở kho nào, đáng bao nhiêu tiền. Thấy hàng sắp hết.

**Các bước:**

1. Chọn ngày "Tồn đến", kho, nhóm hàng. Hai thẻ xem: Theo mặt hàng và Theo kho.
2. Dải 4 ô số, mỗi ô bấm được để lọc:
   - giá trị tồn;
   - số mặt hàng ở mấy kho;
   - số mặt hàng dưới mức tối thiểu (đỏ);
   - số mặt hàng đang tính đơn giá tạm (vàng).
3. Bảng cây:
   - dòng mặt hàng ghi tổng và "N kho";
   - mở ra thì mỗi kho một dòng con (biểu tượng kho, thụt vào), với tồn, giá trị, đơn giá bình quân và mức tối thiểu của
     chính kho đó;
   - dòng mặt hàng đang gập có kho dưới mức thì ghi "1 kho dưới mức".
4. Bấm một dòng kho thì mở Sổ kho của đúng mặt hàng ở kho đó.

**Trạng thái phải mở:** `item` ở 1440 và 390.

**Khác ERPNext.**

- ERPNext Stock Balance là bảng phẳng mỗi cặp mặt hàng và kho một dòng, khoảng 20 cột tồn đầu, nhập, xuất, tồn cuối. Ở đây
  là cây mặt hàng rồi đến kho, vì câu hỏi đầu tiên là "hàng này còn bao nhiêu", câu sau mới là "ở đâu".
- Số nhập xuất trong kỳ xem ở Sổ kho.
- Mức tối thiểu theo từng kho, giống Item Reorder của ERPNext. Ô số "dưới mức tối thiểu", cột mức tối thiểu và chữ "1 kho
  dưới mức" là phần K5.

## 5. Trang chủ Kho

**Đến để làm gì.** Biết hôm nay kho có việc gì phải xử lý, và đi tới trang cần dùng.

**Bố cục.** Theo `client/pages/subsystem-home/overview.tsx` (luật 2026-12-11): sơ đồ quy trình bên trái, cột 340px bên phải
cho "Cần chú ý" và "Mới cập nhật". Hẹp hơn 920px thì sơ đồ chiếm cả hàng. Trên điện thoại, "Cần chú ý" lên đầu.

- **Sơ đồ** theo hướng B: ô bằng nhau, biểu tượng một hàng, mũi tên vuông góc.
  - Thẻ "Nhập, xuất và tồn kho": Phiếu kho và Kiểm kê → Sổ kho → Tồn kho → Cuối kỳ kho. Ô Cuối kỳ kho viền gạch vì là việc
    theo kỳ.
  - Thẻ "Danh mục của kho": Nhóm hàng, Đơn vị tính → Mặt hàng; Mặt hàng và Kho → Phiếu kho.
- **Cần chú ý**, mỗi dòng một số đếm màu và một câu tính từ dữ liệu:
  - 7 mặt hàng dưới mức tồn tối thiểu;
  - 2 phiếu chuyển còn đi đường, lâu nhất 7 ngày;
  - tháng 11 chưa chốt giá bình quân;
  - 4 phiếu nháp chưa xác nhận;
  - giá trị kho lệch sổ cái tài khoản 152 là 1.250.000 đ. Cách tính như báo cáo Stock and Account Value Comparison của
    ERPNext.
- **Mới cập nhật**: năm phiếu vừa đổi, có chip trạng thái.
- **Giá trị tồn kho**: một thẻ với số lớn 28px, "142 mặt hàng ở 5 kho", so với cuối tháng trước, và thanh ngang theo nhóm
  hàng có kèm tài khoản kho.
- Công ty mới (`moi`):
  - "Cần chú ý" chỉ còn "Kho chưa có tồn đầu kỳ" và "Chưa chọn cách tính giá mặc định";
  - "Mới cập nhật" ghi chưa có phiếu nào;
  - không có thẻ giá trị.

**Trạng thái phải mở:** `mac-dinh` ở 1440, 1024 và 390; `hover` (rê chuột vào Sổ kho); `moi`.

**Khác ERPNext và khác brief.**

- Workspace Stock của ERPNext có ba ô số (Total Stock Value, Total Warehouses, Total Active Items), biểu đồ giá trị theo kho,
  lối tắt và danh sách báo cáo.
- Luật trang tổng quan của chủ dự án (12-11) cấm dải ô số, danh sách trang và nút tạo. Vì vậy ba ô số của brief gộp thành
  một thẻ "Giá trị tồn kho": một số chính và một dòng phụ, biểu đồ theo nhóm hàng nằm trong thẻ đó.
- Điều phối quyết giữ thẻ này. Công ty kiểm kê định kỳ thì số giá trị giữa kỳ ghi "tạm tính" (k1-phuong-phap 4.8), vì
  giá trị xuất chỉ có sau kết chuyển.
- Dòng "7 mặt hàng dưới mức tồn tối thiểu" là phần K5.

## 6. Mặt hàng (phần kho)

**Đến để làm gì.** Xem một mặt hàng còn ở đâu, đủ dùng bao lâu. Đặt mức tối thiểu. Chọn cách tính giá khi tạo mặt hàng mới.

**Tab Tồn kho** (`ton`):

- **Bảng "Tồn theo kho"**: tồn, giá trị, đơn giá bình quân, mức tối thiểu, số đặt thêm, và "Đủ dùng" (khoảng 7 ngày, tính
  từ lượng xuất 15 ngày qua).
  - Mức tối thiểu và số đặt thêm là ô sửa thẳng.
  - Sửa một ô thì thanh lưu hiện ra: "1 thay đổi", Bỏ thay đổi Esc, Lưu Ctrl S (`sua`).
  - Dòng thêm: "Đặt mức tối thiểu cho kho khác".
- **Gợi ý tính từ dữ liệu**: Kho tổng còn khoảng 2 ngày là chạm mức 150 kg. Kho xưởng rang đang dư 135 kg so với mức của nó.
- **Bảng "Còn trong tồn theo từng lần nhập"**: chỉ hiện với Nhập trước, xuất trước. Dòng được lấy ra trước tô nền.
- **Cột phải, nhóm Kho:**
  - Quản lý tồn kho: khoá khi đã có dòng sổ, ghi "Đã có 128 dòng sổ kho";
  - Cách tính giá: khoá, có lối "Đổi từ 01/01/2027";
  - Kho mặc định;
  - Đơn giá dự phòng;
  - Ngừng dùng từ.
- **Cột phải, nhóm Kế toán**: tài khoản kho chỉ đọc, ghi rõ lấy theo nhóm hàng.

Phần K5 của tab này: cột mức tối thiểu, số đặt thêm, "Đủ dùng", gợi ý chạm mức, dòng "Đặt mức tối thiểu cho kho khác" và
trạng thái `sua`.

**Bản dựng K2** (`k2`): cùng tab Tồn kho nhưng không có phần K5. Bảng "Tồn theo kho" còn tồn, giá trị, đơn giá bình quân và
"Phát sinh cuối". Không có hộp gợi ý.

**Giá hạch toán** (`book`, Cà phê nhân Catimor Sơn La, CF-CAT-03, tài khoản 152, bản K2 không có phần K5):

- Bảng "Tồn theo kho" trong tháng ghi giá trị theo giá hạch toán 182.000 (172 kg, 31.304.000); chốt tháng mới nhân hệ số.
- Bảng nhỏ "Giá hạch toán": Hiệu lực từ, Đơn giá, Ghi chú. Mức đang dùng tô nền, ghi "Đang dùng cho phiếu xuất tháng 12".
- Dòng trống để gõ thẳng mức mới, nút "Thêm giá hạch toán". Ràng buộc: ngày hiệu lực không ở tương lai và phải sau mức trước.
- Nhóm "Hệ số chênh lệch các tháng đã chốt": tháng 11 1,0123; tháng 10 0,9971. Ghi chú dẫn TT133 Điều 24 khoản 1 điểm d.
- Bảng chỉ hiện với mặt hàng tính giá hạch toán (chỉ 152 và 155). Mặt hàng chi phí chuẩn (chỉ TT99) dùng cùng bảng, tên
  "Chi phí chuẩn", không có nhóm hệ số; mẫu không vẽ riêng vì chỉ khác tên.

**Mặt hàng mới** (`moi` cho TT133 hàng hoá 156, `moi99` cho TT99 thành phẩm 155):

- Ô Cách tính giá mở danh sách. Dòng đầu là "Theo công ty: Bình quân cuối kỳ", nghĩa là để trống thì lấy cách của công ty.
- Danh sách chỉ có cách hợp lệ với chế độ và tài khoản kho của mặt hàng (k1-phuong-phap 1.2). Cách không hợp lệ ẩn hẳn,
  chân danh sách ghi lý do:
  - TT133 hàng hoá: Đích danh, Bình quân sau mỗi lần nhập, Bình quân cuối kỳ, Nhập trước xuất trước, Giá bán lẻ. Chân: "Giá
    hạch toán chỉ dùng cho nguyên vật liệu 152 và thành phẩm 155. Thông tư 133 không có chi phí chuẩn. Không có Nhập sau,
    xuất trước."
  - TT99 thành phẩm: thêm Chi phí chuẩn và Giá hạch toán; Giá bán lẻ ghi dòng phụ "dùng cho ngành bán lẻ". Chân: không có
    Nhập sau, xuất trước.
  - TT133 mặt hàng không phải 156 thì Giá bán lẻ ẩn, chân ghi "Giá bán lẻ chỉ dùng cho hàng hoá 156 theo TT133".
- Công ty kiểm kê định kỳ: Bình quân sau mỗi lần nhập, Chi phí chuẩn, Giá hạch toán cũng ẩn (chỉ dùng với kê khai thường
  xuyên, k1-phuong-phap 4.10).

**Đổi cách tính giá** (`doi`):

- Hộp có "Áp dụng từ 01/01/2027" (khoá vào đầu năm tài chính) và cách mới.
- Phần "Khi đổi": đến hết năm vẫn tính cách cũ; tồn cuối năm thành tồn đầu theo cách mới, giữ nguyên giá trị.
- Nút "Đặt lịch đổi". Lệnh vào Nhật ký và huỷ được trước ngày áp dụng.

**Trạng thái phải mở:** `ton`, `k2`, `book`, `moi`, `moi99` ở 1440 và 390; `sua`; `doi` (tấm đáy ở 390).

**Khác ERPNext.**

- Tab Inventory của ERPNext là một dãy ô (is_stock_item, valuation_method, valuation_rate, end_of_life, bảng reorder theo kho,
  hạn dùng, lô, serial…), còn tồn theo kho nằm ở biểu đồ Stock Levels phần Connections.
- Ở đây tồn theo kho và mức tối thiểu gộp vào một bảng, vì người đặt mức tối thiểu cần thấy tồn và tốc độ xuất ngay bên cạnh.
- ERPNext có LIFO và chặn hẳn việc đổi phương pháp khi đã có dòng sổ. Ở đây danh sách theo Thông tư, và lệnh đổi theo k1 mục
  10 điểm 2 (đổi từ đầu kỳ mới, chờ KL).
- Ô lô, serial, hạn dùng, mã vạch thuộc K5, K6. Chưa vẽ.

## 7. Kho

**Đến để làm gì.** Xem một kho đang giữ gì và đáng bao nhiêu. Biết hàng nào của kho này sắp hết. Biết kho ghi vào tài khoản
nào.

**Một kho** (`ton`):

- Đầu ngăn: loại kho, kho cha, địa chỉ.
- Tab Tồn kho:
  - tìm mặt hàng trong kho; thẻ lọc "Dưới mức tối thiểu 3" (K5) và "Hàng hết tồn";
  - hộp gợi ý (K5): 3 mặt hàng dưới mức, và Kho tổng Thủ Đức đang có đủ cả 3 (nêu số tồn từng món). Chỉ là chữ, không có
    nút lập phiếu chuyển;
  - bảng: mặt hàng (nhóm ở dòng phụ), tồn, giá trị, đơn giá bình quân, mức tối thiểu, phát sinh cuối;
  - bấm dòng mở Sổ kho.
- Cột phải:
  - Tồn kho: giá trị, số mặt hàng, số dưới mức;
  - Kho: loại kho, kho cha, kho đang đi đường mặc định, "Là kho nhóm" (khoá vì đã có tồn);
  - Kế toán: tài khoản kho;
  - Liên hệ;
  - Người.
- Ô Tài khoản kho ghi tài khoản **đang dùng thật**. Công ty này tách theo loại hàng nên ghi "theo mặt hàng (152, 153, 155,
  156)", kèm thứ tự tra khi tắt cách đó: kho, kho cha, công ty.

**Menu ⋯** (`menu`): "Ngừng dùng kho" và "Xoá kho" mờ, ghi lý do (còn 38 mặt hàng có tồn; đã có 1.204 dòng sổ).

**Kho nhóm** (`nhom`): tab Kho con, mỗi kho con có số mặt hàng, giá trị và số dưới mức. Dòng thêm: "Thêm kho con".

**Trạng thái phải mở:** `ton` ở 1440 và 390, `menu`, `nhom`.

**Khác ERPNext.**

- Form Warehouse của ERPNext chỉ có ô và cây kho. Tồn phải mở báo cáo khác. Ở đây tồn là tab chính của kho.
- ERPNext báo lỗi khi lưu nếu tắt kho còn tồn. Ở đây lệnh bị mờ sẵn, kèm lý do.

## 8. Thiết lập kho và Cuối kỳ kho

**Thiết lập kho** (`form`) là trang form theo kit Settings forms: thẻ nhóm, nhãn bên trái, ô 26rem bên phải.
(2026-12-16, dọn theo nguyên tắc 16 của vong-3-day-dan.md: phương pháp kế toán hàng tồn kho là một ô khoá kèm lối "Đổi từ…" thay cho hai
ô chọn không bấm được; bỏ dòng "Kỳ tính bình quân" vì không đổi được; gợi ý chỉ còn ở ô dễ hiểu sai.)

- **Giá vốn:**
  - Phương pháp kế toán hàng tồn kho (kê khai thường xuyên hoặc kiểm kê định kỳ): ô khoá cả năm, có lối
    "Đổi từ 01/01/2027" (k1 10c).
  - Cách tính giá mặc định: khoá vì đã có dòng sổ, đổi từ đầu năm sau.
  - Kỳ tính bình quân: tháng.
  - Cho xuất âm kho.
  - Tài khoản kho theo loại hàng.
  - Tài khoản kho mặc định 156.
  - Tài khoản cho hàng thiếu khi kiểm kê 1381, tài khoản cho hàng thừa khi kiểm kê 3381 (mặc định của phiếu kiểm kê).
- **Khoá sổ kho:** khoá đến ngày; luôn khoá các ngày cũ hơn N ngày; vai trò được ghi vào ngày đã khoá; vai trò được ghi lùi
  ngày.
- **Chuyển kho:** không cho kho xuất trùng kho nhận; kho đang đi đường mặc định.
- **Mặt hàng:** cách đặt mã, nhóm hàng mặc định, đơn vị tính mặc định, kho mặc định.

**Tỷ lệ lợi nhuận biên** (`ban-le`, Kho › Thiết lập › Tỷ lệ lợi nhuận biên): chỉ có khi công ty có mặt hàng tính giá bán lẻ
(mẫu: 6 mặt hàng).

- Bảng sửa thẳng: Kho (hoặc kho nhóm), Nhóm hàng (trống là mọi nhóm), Tỷ lệ %, Bảng giá bán, Hiệu lực từ, Ghi chú. Dòng
  trống cuối bảng để gõ mức mới; nút "Thêm tỷ lệ", tỷ lệ từ 0 đến dưới 100.
- Hộp hướng dẫn ghi rõ "Luật không quy định cách tìm tỷ lệ, phần mềm làm như sau": giá xuất = giá bán chưa thuế × (1 − tỷ
  lệ); tìm dòng đúng kho và nhóm hàng, rồi dòng mọi nhóm của kho đó, rồi lên kho cha; trong các dòng hợp, lấy hiệu lực gần
  nhất không sau ngày ghi sổ. Bảng giá để trống thì lấy giá bán chuẩn của mặt hàng; không có giá thì phiếu không ghi sổ được.
- Thẻ "Ví dụ từ dữ liệu hiện có": Sữa đặc xuất ở Cửa hàng Thảo Điền, khớp dòng 3 (25%), giá bán 28.000, giá xuất 21.000.
- Trên điện thoại, mỗi tỷ lệ là một thẻ.

**Cuối kỳ kho**, trang riêng trong menu Kho. Đầu trang ghi phương pháp kế toán hàng tồn kho của công ty. Trang chỉ có MỘT thẻ
việc chính, theo phương pháp đó.

**Kê khai thường xuyên** (`ky`): thẻ "Chốt giá cuối kỳ", gộp mọi mặt hàng tính giá theo kỳ (bình quân cuối kỳ, giá hạch toán,
chi phí chuẩn).

- 21 mặt hàng tính lại (18 bình quân cuối kỳ, 3 giá hạch toán), 214 dòng xuất đang giá tạm, giá trị xuất dự kiến đổi
  +1.842.000.
- Nút "Chốt tháng 11" và "Xem 214 dòng"; dòng nhắc còn 3 phiếu nháp trong tháng 11.
- Bảng các tháng: Tháng, Trạng thái, Mặt hàng, Dòng xuất, "Giá trị xuất đổi khi chốt", Người chốt. Ghi chú dưới bảng: "Phải
  chốt lần lượt từng tháng. Chốt ghi lại bút toán của từng phiếu xuất với đúng tài khoản đối ứng của phiếu đó, chỉ đổi số
  tiền."

**Hộp chốt** (`chot`):

- Số mặt hàng và số dòng tính lại; giá trị xuất tạm đã ghi 612.450.000, sau chốt 614.292.000.
- "Bình quân cuối kỳ, đổi nhiều nhất": 5 trên 18 mặt hàng, đơn giá tạm, đơn giá kỳ, giá trị xuất đổi.
- "Hệ số chênh lệch" cho 3 mặt hàng giá hạch toán: giá hạch toán (tồn đầu + nhập), giá thực tế (tồn đầu + nhập), hệ số
  (Catimor 1,0123; Blend Sáng 0,9917; cacao 1,0300). Ghi chú công thức theo TT133 Điều 24 khoản 1 điểm d.
- "Bút toán ghi lại" tách Nợ theo tài khoản đối ứng thật của dòng xuất, Có theo tài khoản kho, mỗi dòng ghi từ những dòng
  xuất nào: 154/152 868.000 (96 dòng), 632/155 540.000 (58), 641/155 72.000 (6), 632/156 320.000 (49), 642/152 42.000 (5).
  Cộng 1.842.000, 214 dòng.
- Hộp vàng: chốt xong tháng 11 bị khoá; 3 phiếu nháp sẽ không xác nhận được nữa.

**Đang chốt** (`chay`): chip "Đang chốt", thanh tiến độ 138/214, chạy nền, xong báo ở Hộp thư.

**Kiểm kê định kỳ, TT133** (`kkdk`): thẻ "Kiểm kê và kết chuyển cuối kỳ", ba bước trong một thẻ. Không có thẻ chốt giá.
Phiếu xuất trong tháng vẫn ghi số lượng vào sổ kho (k1-phuong-phap 4.6), giá trị có sau kết chuyển.

1. **Kiểm kê.** Đủ thì ghi "5 trên 5 kho đã có phiếu kiểm kê cuối kỳ ngày 30/11/2026, đủ 64 cặp kho và mặt hàng".
2. **Tính giá trị xuất theo mặt hàng.** Bảng: tồn đầu, nhập, tồn cuối theo kiểm kê, xuất = đầu + nhập − cuối, "Thất thoát chưa
   có phiếu" (xuất theo công thức trừ xuất đã có phiếu). Mỗi ô có giá trị và số lượng ở dòng phụ. Cộng xuất 98.660.000, thất
   thoát 286.000.
3. **Chia giá trị xuất theo tài khoản đối ứng** (Q10). Máy đề xuất theo phiếu xuất trong tháng; phần thất thoát vào tài
   khoản mặc định của loại hàng. Tài khoản và số tiền sửa thẳng trong bảng; dòng cộng báo "Khớp giá trị xuất ở bước 2". Ghi
   chú "Luật không quy định cách chia…, phần mềm đề xuất…".
   - Bút toán sẽ ghi ngày 30/11/2026 (4.4): Nợ 611/Có 152 27.980.000; Nợ 611/Có 156 26.004.000; Nợ 152/Có 611 22.555.000;
     Nợ 156/Có 611 24.419.000; Nợ 632/Có 611 41.285.000; Nợ 631/Có 611 57.375.000. Dòng dưới: 611 hết số dư (Nợ = Có =
     145.634.000).

- Nút duy nhất "Kết chuyển tháng 11".
- Bảng các tháng đổi cột: Tháng, Trạng thái, Kho đã kiểm kê, Giá trị xuất, Thất thoát chưa có phiếu, Người kết chuyển.

**Thiếu kiểm kê** (`kkdk-thieu`): bước 1 có hộp vàng "Còn 6 cặp kho và mặt hàng chưa có phiếu kiểm kê cuối kỳ đã xác nhận"
(cặp nào có tồn đầu kỳ hoặc có phát sinh trong tháng), nút "Xem 6 cặp", bảng 3 cặp đầu với lý do. Bước 2, 3 ghi "Có số khi
bước 1 xong". Nút "Kết chuyển tháng 11" khoá, bên cạnh ghi lý do.

**Bút toán TT99** (`kkdk99`, ảnh nhỏ): TT99 không có 611, 631. Nhập trong kỳ đã ghi 152, 156; cuối kỳ ghi một lần các bút
toán xuất (4.5, Q9): Nợ 632/Có 156 41.285.000; Nợ 621/Có 152 57.352.000; Nợ 632/Có 152 23.000.

**Trạng thái phải mở:** `form`, `ban-le`, `ky`, `chot`, `chay`, `kkdk`, `kkdk-thieu`, `kkdk99` ở 1440 và 390.

**Khác ERPNext.**

- Stock Settings của ERPNext có khoảng 40 ô trên nhiều tab, phần lớn cho lô, serial, giữ hàng, kiểm tra chất lượng (K4–K7).
  Ở đây chỉ vẽ ô của K1, K2. Ô của đợt sau thêm vào nhóm tương ứng khi đợt đó làm.
- Ô thuộc Công ty (phương pháp mặc định, tài khoản mặc định, tách tài khoản theo loại hàng) gộp vào trang này để người
  dùng không phải tìm ở hai nơi.
- ERPNext không có bình quân cuối kỳ, giá hạch toán, giá bán lẻ hay kiểm kê định kỳ nên không có màn Cuối kỳ kho và Tỷ lệ
  lợi nhuận biên. Hai màn này theo k1-phuong-phap mục 3 và 4.

## Quyết định của điều phối

1. Giữ thẻ "Giá trị tồn kho" ở trang chủ. Công ty kiểm kê định kỳ thì số giữa kỳ ghi "tạm tính" (k1-phuong-phap 4.8).
2. Giữ tên trạng thái "Đã duyệt".
3. Giữ số phiếu PNK, PXK, PCK, KK: 01-VT và 02-VT là hai mẫu riêng, mỗi mẫu một "Số:".
4. Kiểm kê dùng hai tài khoản: hàng thiếu mặc định 1381, hàng thừa mặc định 3381; ghi chú "Chưa rõ nguyên nhân thì để 1381
   và 3381, xử lý sau bằng chứng từ kế toán". Cột phải tách bút toán thiếu và thừa. Công ty kiểm kê định kỳ không ghi bút
   toán thừa thiếu. Đã sửa ở Kiểm kê và Thiết lập kho.
5. Giữ nhóm "Tồn của mặt hàng ở các kho" trong chi tiết dòng phiếu xuất.
6. Giữ phần mức tối thiểu, đặt thêm, đủ dùng, cảnh báo, dòng thêm, nhưng đánh dấu K5 (mục "Phần K5" đầu file). Thêm ảnh tab
   Tồn kho của Mặt hàng bản K2 (`k2`).
7. Giữ chữ "Kho tổng đang có đủ", không thêm nút.
8. Kiểm kê định kỳ theo k1-phuong-phap 4.6, 4.7, 4.10: phiếu xuất vẫn ghi số lượng; Cuối kỳ kho vẽ lại theo mục 8.
9. Giá bán lẻ có màn Tỷ lệ lợi nhuận biên; giá hạch toán và chi phí chuẩn có bảng giá theo ngày hiệu lực ở Mặt hàng; danh
   sách cách tính giá chỉ hiện cách hợp lệ.
10. Đích danh: cột Lô nhập ở phiếu xuất (`xuat-lo`).
11. Đổi cách tính giá và phương pháp kế toán hàng tồn kho từ đầu năm như đã vẽ (Q12, 4.9).
12. Giữ chữ nhãn thanh phân hệ 10px, như app đang dùng 0.625rem (`client/styles.css .app-rail-label`).
