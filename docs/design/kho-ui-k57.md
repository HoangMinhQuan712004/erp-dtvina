# Kho K5–K7: thiết kế màn hình (18/12/2026)

Mẫu HTML tĩnh ở `docs/design/mockups/kho/`, cùng khung với các mẫu Kho đã duyệt (`kho.css`, `kho.js`, `icons.js`; biểu tượng
bổ sung ở `icons-k57.js`, trích từ `node_modules/lucide-react` bằng `storage/ui-workflow/kho/mau-k57/icons-build.mjs`). Mở thẳng
tệp, thêm `?s=<trạng thái>`; `&shot=1` ẩn bảng chọn trạng thái. Ảnh ở `storage/ui-workflow/kho/mau-k57/<tệp>-<trạng thái>-<khổ>.png`,
chụp bằng `node storage/ui-workflow/kho/mau-k57/shots.mjs <tệp> <khổ,khổ> <trạng thái…>` (khổ 390 và 768 bật chạm).

Đặc tả: `docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md`, `docs/design/kho-fields/k7-chat-luong-chot-ky-tai-san.md`, kể cả mục
"Điều phối đã chốt". Dữ liệu giả xuyên suốt như `kho-ui.md`: công ty rang xay cà phê, TT133, kê khai thường xuyên, hôm nay 18/12/2026.

| Phần | Tệp | Trạng thái (`?s=`) |
| --- | --- | --- |
| 1. Chốt giá theo quý và năm | `chot-ky.html` | `tl-chon`, `tl-khoa`, `tl-an`, `quy`, `quy-chot`, `quy-chay`, `quy-chan`, `quy-loi`, `quy-mo-lai`, `nam`, `rong`, `kkdk-quy`, `gia-tam` |
| 2. Mã vạch | `ma-vach.html` | `mh`, `mh-loi`, `mh-tat`, `phieu`, `phieu-khong-thay`, `phieu-chon`, `tat`, `kiem-ke`, `nhan-hang` |
| 3. Số sê-ri | `se-ri.html` | `mh`, `mh-tat`, `nhap`, `nhap-trong`, `xuat`, `xuat-loi`, `ds`, `ds-rong`, `mot` |
| 4. Lô và hạn dùng | `lo-han-dung.html` | `mh`, `mh-tat`, `nhap`, `xuat`, `xuat-chon`, `xuat-da-dung`, `xuat-het-han`, `huy`, `huy-da-lay`, `ds` |
| 5. Báo cáo truy vết | `truy-vet.html` | `menu`, `menu-tat`, `tv`, `tv-rong`, `tv-loi`, `ton-lo`, `sap-het`, `so-seri` |
| 6. Biến thể | `bien-the.html` | `mau`, `tao-nhieu`, `tao-qua`, `tao-trung`, `bien-the`, `tt`, `tt-loi`, `phieu`, `bao-cao`, `tat` |
| 7. Kiểm tra chất lượng | `chat-luong.html` | `nhan`, `nhan-chan`, `nhan-canh-bao`, `kn-nhap`, `kn`, `kn-dat`, `mau`, `chi-tieu`, `mh`, `bc`, `bc-rong`, `tat` |
| 8. Kho cho tài sản | `tai-san-kho.html` | `sc`, `sc-chi-phi`, `sc-thieu`, `sc-duyet`, `sc-but-toan`, `vh`, `nhan-ts`, `nhan-ts-loi`, `tat` |
| 9. Công tắc | `cong-tac.html` | `tat-ca`, `bat`, `bat-xong`, `tat-chan`, `ke-toan-tat`, `thiet-lap`, `thiet-lap-tat` |

Mảnh dùng chung của các mẫu 2 đến 9 ở `k57.js` (ngăn bản ghi, ô quét, hộp chi tiết dòng, hộp thoại, ô tích, chip số ngày còn hạn)
và `k57.css`. Ngăn bản ghi khổ hẹp tự đưa dòng tổng tiền lên trên tab như `phieu-kho.html`.

Màu (điều phối 18/12/2026): số chênh lệch, cộng hay trừ, dùng màu chữ thường và giữ dấu; đỏ chỉ cho lỗi và hàng đã hết hạn. Chip
trạng thái giữ bảng màu sáng sẵn có ("Không đạt" của phiếu kiểm dùng màu đỏ của trạng thái huỷ vì nó là kết quả hỏng).

## 1. Chốt giá theo quý và năm (k7 mục B)

Quyết định chủ 18/12/2026: kỳ tính bình quân (tháng, quý, năm) chọn một lần, khoá sau lần chốt đầu tiên, không có lệnh đổi. Mẫu
không có nút, liên kết hay hộp thoại đổi kỳ hoặc đổi phương pháp. Mẫu Kho cũ (`thiet-lap.html`) còn liên kết "Đổi từ 01/01/2027"
ở hai ô phương pháp: màn đang chạy đã bỏ (`stockUi.lockedOnce`), mẫu mới vẽ theo màn đang chạy.

### 1a. Ô "Kỳ tính bình quân cuối kỳ" trên Thiết lập kho

Việc người dùng làm: lúc mới dùng, chọn kỳ chốt giá cho các mặt hàng tính bình quân cuối kỳ (hoặc kỳ kết chuyển nếu kiểm kê định
kỳ); về sau chỉ đọc lại kỳ đang dùng.

- `tl-chon` (chưa chốt kỳ nào): ô nằm trong nhóm "Giá vốn", ngay dưới "Cách tính giá xuất mặc định". Ba cách bày ra hết dưới dạng
  ô chọn tròn (không giấu trong danh sách xổ xuống: luật "hỏi ở thiết lập, chọn sẵn một cách", loai-cong-ty.md). Mặc định Tháng.
  Mỗi cách có một dòng nói nó làm gì **với chính số liệu của công ty**: Tháng "tháng 10 và 11/2026 đã hết, chốt được ngay"; Quý
  "quý 4/2026 chốt được từ 01/01/2027, tháng 10, 11, 12 mang giá tạm tới lúc đó"; Năm "mọi báo cáo trong năm mang giá tạm". Dòng
  dưới cùng nói vì sao có ô ("18 mặt hàng tính giá bình quân cuối kỳ") và bao nhiêu dòng xuất đang giá tạm. Gợi ý của ô: "Chọn một
  lần: chốt kỳ đầu tiên xong thì không đổi được." Mẫu vẽ người dùng vừa chọn Quý, thanh lưu hiện sau thay đổi đầu tiên.
- `tl-khoa` (đã chốt ít nhất một kỳ): ô khoá kiểu `LockedValue` (khung nét đứt, ổ khoá) "Quý", dòng dưới "Đã chốt quý 1/2026 nên
  không đổi được". Gợi ý của "Khoá đến ngày" đổi theo kỳ: "Chốt giá một quý cũng khoá cả quý đó."
- `tl-an`: công ty không có mặt hàng nào tính bình quân cuối kỳ và kê khai thường xuyên: ô không được vẽ, không để lại dòng trống
  hay chú thích (k7 B3: ô chỉ có tác dụng khi có bình quân cuối kỳ hoặc kiểm kê định kỳ).
- Người không có quyền sửa: chữ thường, không ô (như các ô khác của trang).

Thứ bậc: nhãn và ba cách là chính; dòng dữ liệu nhỏ, mờ; không hộp cảnh báo màu.

### 1b. Cuối kỳ kho khi kỳ là quý (`quy`)

Việc người dùng làm: biết quý nào cần chốt, chốt sẽ đổi bao nhiêu và đổi vào tháng nào, rồi chốt.

- Dòng đầu trang có thêm chip khoá "Kỳ tính bình quân: Quý" cạnh chip phương pháp; câu giải thích đổi "tháng" thành "quý".
- Thẻ "Chốt giá cuối kỳ" giữ ba con số của bản tháng (mặt hàng tính lại, dòng xuất đang giá tạm kèm khoảng ngày, giá trị xuất dự
  kiến đổi kèm "ghi vào ngày của từng phiếu xuất").
- **Mới so với bản tháng: "Theo tháng"**: ba dòng tháng 7, 8, 9 với thanh độ lớn (màu xám, không phải thanh tiến độ), số dòng xuất,
  số đổi. Lý do: bút toán ghi lại ở ngày từng phiếu (điều phối chốt mục 4), nên báo cáo của từng tháng trong quý đều đổi; người
  dùng cần biết tháng nào đổi nhiều trước khi chốt.
- Nút chính "Chốt quý 3", nút phụ "Xem 642 dòng"; dòng nhắc "Chốt xong, cả quý 3 bị khoá. Còn 2 phiếu kho nháp ngày trong quý 3".
- Bảng "Các quý năm 2026": Quý (khoảng ngày ở dòng phụ), Trạng thái, Mặt hàng, Dòng xuất, Giá trị xuất đổi khi chốt, Người chốt.
  "Mở lại" chỉ ở quý chốt gần nhất và chỉ khi quý sau chưa chốt. Ghi chú: chốt lần lượt từng quý; mở lại là mở cả quý.
- Điện thoại: bảng thành thẻ; "Mở lại quý 2" là liên kết trong thẻ.

Các trạng thái:

- `quy-chot` hộp chốt: tóm tắt (mặt hàng, dòng, giá trị tạm đã ghi, sau khi chốt); bảng "Theo tháng" có giá trị tạm, sau chốt và
  số đổi từng tháng, dòng cộng quý; bút toán ghi lại tách theo tài khoản đối ứng thật; 5 mặt hàng bình quân đổi nhiều nhất (đơn giá
  tạm bình quân, đơn giá quý); hệ số chênh lệch của giá hạch toán tính cho cả quý; hộp vàng "cả quý 3 bị khoá, từ 01/07 đến
  30/09/2026; sổ kho, báo cáo, giá vốn của tháng 7, 8, 9 đổi theo giá quý, bản đã in cần in lại; 2 phiếu nháp không xác nhận được
  nữa". Nút "Chốt quý 3". Điện thoại: tấm đáy, bảng thành thẻ.
- `quy-chay` đang chốt: chip "Đang chốt quý 3", thanh tiến độ 410/642, chạy nền, xong báo ở Hộp thư; khung khoá "Đang chốt nên không
  lập, sửa hay huỷ được phiếu kho ngày từ 01/07 đến 30/09/2026" (khoá ghi cả quý, k7 B4).
- `quy-chan` chưa chốt được: nút chốt mờ, dòng đỏ nói lý do theo `blockers` của server (ví dụ đang tính lại giá kho cho một phiếu
  sửa sau).
- `quy-loi` chốt lỗi: chip đỏ "Chốt quý 3 lỗi"; hộp đỏ bốn cạnh nói mặt hàng nào, ở kho nào, vì sao (mẫu số ≤ 0, k7 B5), và các
  mặt hàng khác chưa bị ghi lại; nút "Xem sổ kho mặt hàng", nút chính "Chốt lại quý 3"; ô Người chốt của dòng quý 3 ghi lý do đỏ.
- `quy-mo-lai` mở lại: hộp xác nhận "Mở lại quý 2/2026?": mở cả quý, không mở riêng một tháng (điều phối chốt mục 10); 598 dòng xuất
  trở về giá tạm, bút toán ghi lại −1.412.000 bị bỏ, ngày khoá sổ kho lùi về 31/03/2026; nhắc chốt lại quý 2 trước quý 3.
- `rong`: chưa có phiếu kho: một khối trống nói kỳ đầu tiên là quý của phiếu kho đầu tiên, nút "Lập phiếu nhập kho" và "Thiết lập kho".

### 1c. Cuối kỳ kho khi kỳ là năm (`nam`)

Việc người dùng làm: trong năm, biết bao nhiêu số đang là giá tạm và khi nào chốt được.

- Thẻ có chip tím "Năm 2026 đang mở"; ba số: mặt hàng tính giá theo kỳ, dòng xuất đang giá tạm (2.211 từ 01/01/2026), "Chốt được từ
  01/01/2027, còn 14 ngày". Dòng xuất giá tạm theo quý (thanh độ lớn). Hộp vàng: báo cáo kho, sổ kho, giá vốn năm 2026 đang theo giá
  tạm; báo cáo tài chính lập trước khi chốt năm ghi "giá vốn theo giá tạm" (k7 B6).
- Bảng "Các năm" (2026 đang mở, 2025 đã chốt, có "Mở lại"). Khi năm đã hết, thẻ thành như bản quý (nút "Chốt năm 2026", hộp chốt
  có "Theo quý" thay "Theo tháng").

### 1d. Kiểm kê định kỳ với kỳ quý (`kkdk-quy`)

Thẻ "Kiểm kê và kết chuyển cuối kỳ" lấy kỳ theo Thiết lập kho: dòng phụ "Quý 3/2026, từ 01/07 đến 30/09/2026. Kỳ lấy theo Thiết lập
kho, không chọn lại ở đây." Bỏ ô chọn loại kỳ đang có trên `period-closing-card.tsx` (k7 B3: đóng chỗ đổi tháng hoặc quý giữa năm).
Ba bước giữ như bản tháng; bảng "Các quý" thay "Các tháng". Chip đầu trang "Kỳ kết chuyển: Quý".

### 1e. Nhãn giá tạm trên báo cáo (`gia-tam`)

Sổ kho giữ chữ "tạm" màu hổ phách sau đơn giá của dòng xuất chưa chốt (đã có ở `so-kho.html`). Hộp thông tin đầu báo cáo nói rõ
theo kỳ: "Kỳ tính là quý: quý 3 chưa chốt, quý 4 đang mở, nên giá vốn từ 01/07/2026 sẽ đổi khi chốt. Quý 2 đã chốt", nút "Cuối kỳ
kho". Dòng của quý đã chốt không có chữ "tạm".

### 1f. Khác ERPNext và vì sao

ERPNext không có bình quân cuối kỳ, giá hạch toán hay chốt giá theo kỳ, nên không có màn tương ứng; mẫu theo k7 mục B và luật (LKT
Điều 12: kỳ tháng, quý, năm; không có nửa năm). Không có lệnh đổi kỳ: quyết định chủ 18/12/2026, khác k7 B7 (đã bỏ).

### 1g. Còn phân vân

- Ô kỳ ở màn "Thiết lập công ty" (thiết lập ban đầu, k7 B3): brief chỉ yêu cầu Thiết lập kho. Khi màn Thiết lập công ty hỏi phương
  pháp tính giá, nên hỏi luôn kỳ, cùng kiểu ba ô chọn tròn ở 1a.
- Thẻ năm đang mở không có "ước tính nếu chốt hôm nay": cần một lần xem trước trên kỳ chưa hết, server hiện chỉ xem trước kỳ đã hết.
  Không vẽ để khỏi thêm luồng; nếu muốn, đó là nút phụ "Xem trước đến hôm nay" trên thẻ.

## 2. Mã vạch (k5-k6 mục 3)

Công tắc "Mã vạch", mặc định tắt. Tắt thì không còn tab Mã vạch ở mặt hàng, không có ô quét ở phiếu (`mh-tat`, `tat`).

### 2a. Tab "Mã vạch" của mặt hàng (`mh`, `mh-loi`)

Việc người dùng làm: khai mã in trên lon, lốc, thùng để quét ra đúng đơn vị.

- Bảng dòng: Mã vạch, Loại mã (EAN-13, GTIN-14, không khai), Đơn vị tính kèm quy đổi ("thùng, 48 lon"). Sửa thẳng trên dòng, thanh
  lưu hiện sau thay đổi đầu tiên.
- Gợi ý từ dữ liệu: đơn vị "lốc" đã có quy đổi nhưng chưa có mã vạch.
- `mh-loi`: hai lỗi nằm ngay dưới ô: số kiểm tra sai ("mã EAN-13 này phải tận cùng bằng 6", tính sẵn chữ số đúng) và mã đã dùng ở
  mặt hàng khác (có tên mặt hàng đó). Hộp đỏ trên bảng nói số dòng sai.
- Điện thoại: thẻ, lỗi đỏ trong thẻ.

### 2b. Ô quét trên phiếu kho (`phieu`, `phieu-khong-thay`, `phieu-chon`)

Việc người dùng làm: cầm máy quét, quét liên tục, không chạm chuột.

- Ô quét to ở đầu bảng dòng, luôn giữ con trỏ; bên phải ghi kho đang quét ("Kho tổng Thủ Đức"). Quét trúng: dòng sáng xanh nhạt
  một nhịp và câu xác nhận nói đã cộng vào dòng nào, nay bao nhiêu ("Đã cộng 1 thùng vào dòng 1, nay 2 thùng"). Mã vạch hiện dưới tên
  mặt hàng trên dòng.
- `phieu-khong-thay`: ô viền đỏ, câu đỏ nói không có mặt hàng, sê-ri hay lô nào mang mã đó; phiếu không đổi, quét mã tiếp theo được
  ngay. Giữ giá trị trong ô để người dùng đọc lại.
- `phieu-chon`: một mã trùng nhiều thứ (mã mặt hàng và số lô SD-26-0041): bảng chọn ngay dưới ô, mũi tên và Enter chọn.
- Điện thoại: ô quét có nút camera.

### 2c. Kiểm kê bằng quét (`kiem-ke`) và phiếu nhận hàng (`nhan-hang`)

- Kiểm kê có ô "Chế độ quét": bật thì không nạp sẵn số sổ sách (người đếm không nhìn số trước), mỗi lần quét cộng 1 đơn vị của mã;
  cột Sổ sách ghi "Tính khi xác nhận".
- Phiếu nhận hàng: quét bao 60 kg cộng vào dòng của đơn mua, câu xác nhận nói còn thiếu bao nhiêu theo đơn; cột phải "Dòng nhận đủ
  1 trên 3".

### 2d. Khác ERPNext và vì sao

ERPNext có ô "Scan Barcode" và bảng Barcodes; mẫu giữ đúng hai thứ đó. Thêm: câu xác nhận sau mỗi lần quét và chọn khi mã trùng
(ERPNext lấy cái đầu tiên), vì người quét không nhìn màn hình từng lần. Không có in tem mã vạch (ngoài đặc tả).

## 3. Số sê-ri (k5-k6 mục 4)

Công tắc "Số sê-ri", mặc định tắt. Dữ liệu: Máy xay cà phê F64E, mã MX-, 7 máy đang có.

### 3a. Mặt hàng (`mh`, `mh-tat`)

- Tab "Số sê-ri 7" liệt kê số đang có, kho, ngày nhập; cột phải có nhóm "Số sê-ri": Có số sê-ri (khoá vì đã có chứng từ), chuỗi
  MX-.##### với số tiếp theo MX-00129, bảo hành 365 ngày, "Tính giá theo từng sê-ri: Không" kèm lý do (chỉ khi cách tính giá là Đích
  danh, câu chốt k5-k6).

### 3b. Nhập (`nhap`, `nhap-trong`)

- Dòng có số sê-ri mở hộp chi tiết dòng (popup 40rem, tấm đáy trên điện thoại): ô nhiều dòng để dán hoặc quét, đếm "3 trên 5";
  dòng nhắc để trống thì máy sinh MX-00129 đến MX-00133. Nút chân "Xoá hết, để máy sinh".
- `nhap-trong`: ô của dòng ghi "Máy sinh 5 số khi xác nhận".

### 3c. Xuất (`xuat`, `xuat-loi`)

- Hộp chi tiết dòng: ô quét ở đầu, danh sách số đang ở kho xuất (nhập sớm trước), ô tích, "Đã chọn 2 trên 2". Số ngưng hoạt động
  không có trong danh sách và có dòng nói vì sao. Chân hộp nói giá xuất theo cách tính giá của mặt hàng.
- `xuat-loi`: quét số đang ở kho khác: câu đỏ nói số đó đang ở đâu.

### 3d. Danh sách và một số sê-ri (`ds`, `ds-rong`, `mot`)

- Danh sách: tab nhanh theo tình trạng có đếm (Đang có, Đã xuất dùng, Ngưng hoạt động), không có nút tạo (số sê-ri sinh từ chứng từ).
  `ds-rong` dẫn về mặt hàng để bật Có số sê-ri.
- Một số: ngăn bản ghi MX-00125, tab "Lịch sử 3" (nhập, chuyển đi trưng bày, chuyển về); ghi chú chặng bán sẽ hiện khi dùng Bán hàng.

### 3e. Khác ERPNext và vì sao

ERPNext dùng "Serial and Batch Bundle" riêng; mẫu không cho người dùng thấy bundle, chọn ngay trong hộp chi tiết dòng (line-details.md).
Không có nút tạo sê-ri bằng tay, như ERPNext.

## 4. Lô và hạn dùng (k5-k6 mục 5)

Công tắc "Hạn dùng", mặc định tắt. Lô là lõi kho (K1c), không tắt theo: `mh-tat` vẫn có tab Lô nhưng không có cột ngày, không chip
còn hạn. Dữ liệu: Sữa đặc có đường 380g, 4 lô, lô SD-26-0032 đã hết hạn 18 ngày.

### 4a. Tab "Lô" của mặt hàng (`mh`)

Việc người dùng làm: biết lô nào sắp hỏng, ở kho nào, làm gì.

- Bảng lô: Lô, Kho, Tồn, Ngày sản xuất, Hạn dùng, Còn (chip: đỏ "Hết hạn N ngày", hổ phách khi còn 30 ngày trở xuống, mờ khi xa),
  Chứng từ nhập.
- Dưới bảng hai việc theo dữ liệu: hộp đỏ lô đã hết hạn còn 24 lon kèm nút "Lập phiếu xuất huỷ"; hộp vàng lô còn 18 ngày với tốc độ
  xuất 30 ngày qua (3 lon một ngày, khoảng 54 lon nữa mới hết) nên chuyển bớt hoặc xuất trước.
- Cột phải nhóm "Lô và hạn dùng": Có số lô (khoá), Tự tạo lô mới, dòng "Lô tiếp theo" kèm link sang Đánh số chứng từ (mẫu lo-han-dung-mh có ô "Chuỗi đặt số lô": lỗi của mẫu, bản dựng không theo, chủ dự án 19/12), Có hạn dùng, Số ngày dùng được
  (bắt buộc khi có hạn dùng) và câu nói hạn được tính thế nào.

### 4b. Nhập (`nhap`)

- Cột Lô (để trống thì máy đặt, dòng phụ ghi số sẽ dùng), Ngày sản xuất, Hạn dùng (để trống thì tự tính, dòng phụ "Tự tính, 365
  ngày"). Mặt hàng không theo lô ghi "Không theo lô".
- Lỗi: hạn dùng trước ngày sản xuất, đỏ dưới ô; hộp đỏ đầu bảng có nút "Đến dòng 2".

### 4c. Xuất: đề xuất lô (`xuat`, `xuat-chon`, `xuat-da-dung`, `xuat-het-han`)

- `xuat`: hộp gợi ý trên bảng: "hạn dùng sớm trước: SD-26-0041 lấy 44 lon và SD-26-0047 lấy 16 lon"; "Dùng đề xuất" tách dòng thành
  hai dòng mỗi dòng một lô, "Tự chọn lô" bỏ qua. Không tự điền (câu chốt: đề xuất, người dùng xác nhận). Dòng hàng đích danh không
  được đề xuất và hộp nói rõ.
- `xuat-chon`: danh sách lô trong ô Lô: lô ở kho khác mờ và có lý do; mỗi lô có hạn, tồn và chip còn hạn; chân danh sách nhắc lô hết
  hạn chỉ chọn được trên phiếu xuất huỷ.
- `xuat-da-dung`: hai dòng mới sáng nhẹ, thanh chân nói vừa tách dòng.
- `xuat-het-han`: phiếu xuất dùng nội bộ chọn lô hết hạn: chặn khi xác nhận, hộp đỏ nói đổi lô hoặc lập phiếu "Xuất huỷ hàng hỏng".

### 4d. Phiếu xuất huỷ (`huy`, `huy-da-lay`)

- Phiếu loại "Xuất huỷ hàng hỏng" trống có nút "Lấy lô hết hạn" (lấy mọi lô hết hạn còn tồn ở kho xuất). Sau khi lấy: 2 dòng, cột
  Hạn dùng có chip đỏ, giá trị xuất ở cột phải.

### 4e. Danh sách lô (`ds`)

Tab nhanh có đếm: Còn tồn, Hết hạn còn tồn, Hết hạn trong 30 ngày, Ngưng dùng, Tất cả. Lô của hàng đích danh mang số phiếu nhập,
không có ngày.

### 4f. Khác ERPNext và vì sao

ERPNext tự chọn lô theo cài đặt "Pick Serial / Batch Based On" khi lập phiếu; mẫu chỉ đề xuất và chờ người dùng bấm (câu chốt
k5-k6). ERPNext chặn lô hết hạn ở mọi phiếu trừ khi lô được đánh dấu; mẫu cho riêng phiếu xuất huỷ (theo brief), xem câu hỏi mở.

## 5. Báo cáo lô và sê-ri (k5-k6 mục 6)

Cần phân hệ Kho. Mỗi báo cáo theo công tắc phần nó dựa vào: Truy vết cần "Truy vết", Sổ sê-ri cần "Số sê-ri", Lô sắp hết hạn cần
"Hạn dùng"; Tồn theo lô luôn có.

- `menu`: bảng Báo cáo mở khi rê vào dòng Báo cáo, ba cột có đầu: Sổ và bảng kê; Tồn và giá (có Tồn theo lô); Lô và sê-ri (Truy vết,
  Lô sắp hết hạn, Sổ sê-ri). `menu-tat`: cột thứ ba biến mất.
- `tv` Truy vết: lọc Lô hoặc số sê-ri, hoặc mặt hàng, Chiều (Về nguồn, Tới nơi dùng, Cả hai). Câu tóm tắt in đậm đầu trang nói đủ đời
  lô: nhập bao nhiêu, từ ai, đi đâu, còn bao nhiêu, hạn. Dưới là chuỗi thẻ: nhà cung cấp, phiếu nhận, kho; nhánh xuôi chuyển kho, kho
  nhận, xuất dùng; bước "Bán cho khách" nét đứt "Hiện ở đây khi bật Bán hàng". Cuối là bảng chứng từ với cột Còn lại. Điện thoại: chuỗi
  dọc, mũi tên xuống.
- `tv-rong`: khối trống dẫn tới lô gần đây có hàng hết hạn. `tv-loi`: quá 500 chứng từ: hộp đỏ, rồi các lô còn tồn để chọn nhanh.
- `ton-lo` Tồn theo lô: nhóm theo mặt hàng (dòng nhóm có cộng), Đầu kỳ, Nhập, Xuất, Cuối kỳ; cột Hạn dùng và Còn chỉ khi bật Hạn dùng;
  "Ẩn lô hết hàng" bật sẵn.
- `sap-het` Lô sắp hết hạn: mặc định đến hôm nay cộng 30 ngày; ba ô số (đã hết hạn còn tồn, hết trong 30 ngày, 31 đến 90 ngày) có giá
  trị; cột "Nên làm": lô hết hạn có nút "Lập phiếu xuất huỷ", lô còn hạn có câu tính từ tốc độ xuất ("hết sau khoảng 15 ngày: kịp
  trước hạn nếu xuất lô này trước").
- `so-seri` Sổ sê-ri: theo mặt hàng, câu tóm tắt số máy, bảng chứng từ gộp số theo phiếu.

Khác ERPNext: ERPNext có Batch-Wise Balance History, Serial No Ledger, Serial and Batch Traceability; mẫu giữ đủ cột, thêm câu tóm tắt
và cột "Nên làm" vì chủ dự án từ chối báo cáo chỉ dàn lại dữ liệu.

## 6. Biến thể (k5-k6 mục 7)

Công tắc "Biến thể", mặc định tắt; chỉ "theo thuộc tính" (câu chốt 5). Dữ liệu: Cà phê rang xay Mộc, thuộc tính Trọng lượng gói (số,
250 đến 1000 bước 250) và Kiểu xay (NH, PH, ES), 6 trên 9 tổ hợp.

- `mau` Mặt hàng mẫu: hộp xanh nói mẫu không có tồn, không chọn được trên chứng từ. Tab "Biến thể 6" là lưới hai chiều: hàng là trọng
  lượng, cột là kiểu xay; ô có biến thể ghi mã, tồn, xuất 30 ngày; ô chưa có ghi "Chưa tạo" và liên kết tạo đúng tổ hợp đó. Gợi ý từ
  dữ liệu: CF-MOC-500-PH còn khoảng 6 ngày, nút "Lập yêu cầu mua hàng". Cột phải: Có biến thể (khoá), Biến thể theo Thuộc tính, hai
  thuộc tính, cách đặt mã. Nút chính "Tạo biến thể". Điện thoại: lưới thành thẻ theo tổ hợp.
- `tao-nhieu`: hộp chọn giá trị mỗi thuộc tính bằng chip có ô tích; xem trước 9 mã, 3 mã mới tô màu nhấn; nút "Tạo 3 biến thể"; nói
  rõ trường nào chép, trường nào không.
- `tao-qua`: 12 x 5 x 10 = 600 tổ hợp: hộp đỏ, nút tạo mờ.
- `tao-trung`: tạo một biến thể trùng tổ hợp: hộp vàng và nút "Mở CF-MOC-500-PH".
- `bien-the`: ngăn bản ghi biến thể: "Biến thể của" là liên kết về mẫu; thuộc tính khoá; nhóm "Từ mẫu"; chip các biến thể cùng mẫu.
- `tt`, `tt-loi`: thuộc tính Kiểu xay: bảng Giá trị, Viết tắt, Biến thể dùng; lỗi viết tắt trùng; "Giá trị số" khoá khi đã dùng.
- `phieu`: gõ "Mộc" trên dòng phiếu: mẫu hiện làm đầu nhóm không chọn được, các biến thể thụt vào có tồn.
- `bao-cao`: Báo cáo chi tiết biến thể dạng cây, một cột mỗi thuộc tính, thêm Xuất 30 ngày và "Đủ bán" (ngày).
- `tat`: không có ô Có biến thể, tab Biến thể, Thuộc tính, báo cáo.

Khác ERPNext: ERPNext liệt kê biến thể thành danh sách; lưới thuộc tính cho thấy ngay tổ hợp còn thiếu. "Đơn bán đang mở" của báo cáo
chờ Bán hàng.

## 7. Kiểm tra chất lượng (k7 mục A)

Công tắc "Kiểm tra chất lượng", mặc định tắt. Số lượng bị loại không vào kho (điều phối chốt mục 1).

- `nhan` Phiếu nhận hàng: cột "Kiểm chất lượng" trên dòng: mã phiếu kiểm và chip Đạt; "Chưa kiểm" với nút "Tạo phiếu kiểm" (mở phiếu
  kiểm điền sẵn); "Không cần kiểm" cho mặt hàng không bật cờ. Gợi ý từ dữ liệu: 2 trong 6 lần nhận cacao gần nhất không đạt. Cột phải
  nhóm "Kiểm chất lượng" đếm dòng và nhắc thiết lập đang dùng.
- `nhan-chan`: thiết lập "Chặn" khi không đạt: hộp đỏ và nút "Bỏ dòng 2". `nhan-canh-bao`: "Cảnh báo": hộp vàng, ghi 40 kg bị loại.
- `kn-nhap`, `kn`, `kn-dat` Phiếu kiểm: bảng chỉ tiêu (Chuẩn, Mẫu 1 đến 5, Kết quả tự tính), mẫu ngoài khoảng tô đỏ, chỉ tiêu cảm quan
  gõ chữ. Đã duyệt thì chỉ đọc. Hộp đỏ nói chỉ tiêu nào hỏng và ảnh hưởng tới phiếu nhận. Cột phải: mẫu kiểm, cỡ mẫu, "Tự chọn kết
  quả", người kiểm, người xác nhận. Điện thoại: mỗi chỉ tiêu một thẻ với năm ô số.
- `mau` Mẫu kiểm, `chi-tieu` danh mục Chỉ tiêu (tab nhanh theo Nhóm chỉ tiêu).
- `mh` Mặt hàng: nhóm "Kiểm tra chất lượng" (Kiểm khi nhập, Kiểm khi xuất, Mẫu kiểm), tab "Phiếu kiểm 6" có lý do không đạt và gợi ý
  theo nhà cung cấp.
- `bc` Tóm tắt kiểm tra chất lượng: bộ lọc và cột đúng ERPNext, vòng tròn Đạt/Không đạt. `bc-rong` nói có mấy mặt hàng đang bật kiểm.
- `tat`: phiếu nhận không có cột kiểm.

Khác ERPNext: ERPNext để nút "Quality Inspection" trong menu phiếu; mẫu đặt thẳng trên dòng vì một phiếu nhận có nhiều dòng phải kiểm.
Không có kho bị loại (điều phối chốt).

Đã làm (K57c, 19/12/2026): phiếu nhận, hoá đơn mua và phiếu kho có cột và hộp chặn; phiếu giao hàng và hoá đơn bán để Bán hàng đợt 2 và 3
(chỗ nối ghi ở k7 mục A8). Báo cáo `bc` có vòng tròn Đạt/Không đạt và "Xuất Excel" (cơ chế xuất chung, báo cáo `quality`); chưa có bộ
lọc "Người kiểm" trên màn hình (API đã nhận `inspectedBy`).

## 8. Kho cho tài sản (k7 mục C)

Công tắc "Kho cho tài sản" trong Tài sản, mặc định tắt, chỉ có khi bật Kho, Tài sản và Kế toán. Công ty mẫu theo TT133.

- `sc` Sửa chữa tài sản: tab mới "Vật tư đã dùng" cạnh "Hoá đơn sửa chữa": vật tư, kho, số lượng với tồn, giá vốn tạm, thành tiền,
  "Tài khoản ghi Nợ". Vốn hoá bật thì tài khoản khoá ở 2413 Sửa chữa lớn TSCĐ (TT99 sẽ là 2414). Cột phải: chi phí hoá đơn, vật tư
  kho, tổng.
- `sc-chi-phi`: vốn hoá tắt: mỗi dòng bắt buộc chọn tài khoản, không có mặc định; danh sách 627, 641, 642, 242, 2413 có câu "lần trước
  chọn 627".
- `sc-thieu`: thiếu tồn: chặn duyệt, nói kho khác còn bao nhiêu, nút "Lập phiếu chuyển kho 1 cái".
- `sc-duyet`, `sc-but-toan`: hộp xanh nói phiếu xuất kho do hệ thống lập, chỉ huỷ qua phiếu sửa chữa; tab Bút toán: Nợ 2413/Có 152,
  rồi Nợ 211/Có 2413 khi vốn hoá; cộng Nợ bằng cộng Có.
- `vh` Vốn hoá tài sản: ba bảng nguồn (Vật tư kho, Dịch vụ, Tài sản gộp vào), nguyên giá đích ở cột phải, bút toán khi duyệt.
- `nhan-ts`, `nhan-ts-loi` Phiếu nhận hàng có dòng tài sản: chip "Tài sản cố định", Nhóm tài sản, Vị trí, "2 thẻ nháp lập khi xác
  nhận"; hộp xanh nói không vào sổ kho và ghi Nợ 211/Có 331 tạm (điều phối chốt mục 7); lỗi thiếu vị trí.
- `tat`: không có tab Vật tư đã dùng; tổng chỉ gồm hoá đơn.

Khác ERPNext: tài khoản vật tư theo chế độ kế toán (điều phối chốt mục 6); không có luồng 242 riêng (mục 5).

## 9. Công tắc (`cong-tac.html`)

- `tat-ca` Phân hệ và tính năng: cùng kiểu thẻ đang chạy. Thẻ Kho mở "Mục trong Kho": Nhóm hàng và sáu mục mới (Mã vạch, Số sê-ri,
  Hạn dùng, Truy vết, Biến thể, Kiểm tra chất lượng), tất cả "Đang tắt", mỗi mục một câu nói bật lên thì có gì; Hạn dùng có dòng dữ
  liệu "14 mặt hàng đang theo lô, 9 thuộc nhóm Thực phẩm". Dòng chú thích: lô là lõi, cách tính giá và kỳ chọn ở Thiết lập kho. Thẻ
  Tài sản có "Kho cho tài sản" với "Cần Kho và Kế toán".
- `bat`: hộp bật liệt kê những gì sẽ hiện và câu "14 lô đang có tồn sẽ chưa có hạn dùng" (không tự điền). `bat-xong`: hộp xanh, nút
  "Mở Thiết lập kho".
- `tat-chan`: tắt Số sê-ri khi đang có dữ liệu: hộp chặn liệt kê số đang trong kho, phiếu nháp, mặt hàng, có liên kết; nút "Đã hiểu".
- `ke-toan-tat`: Kế toán tắt kéo Tài sản tắt; "Kho cho tài sản" không hiện.
- `thiet-lap` Thiết lập kho khi bật: Tính giá (cách tính và kỳ đều khoá, khớp phần 1), Lô, rồi năm nhóm mới, mỗi nhóm ghi "Theo tính
  năng …": Mã vạch (hiện ô quét, quét trùng thì cộng dồn), Lô và hạn dùng (đề xuất theo hạn hoặc nhập trước, số ngày báo trước),
  Số sê-ri, Biến thể (ba ô của Cài đặt biến thể), Kiểm tra chất lượng (hai ô Chặn/Cảnh báo, cho kiểm sau). `thiet-lap-tat`: chỉ hai
  nhóm lõi và một dòng dẫn tới Phân hệ và tính năng.

## 10. Còn phân vân (phần 2 đến 9)

- Lô hết hạn: brief cho xuất riêng ở phiếu xuất huỷ; ERPNext cho mọi phiếu xuất hoặc chuyển kho nếu không chặn. Mẫu theo brief; chuyển
  kho lô hết hạn (đem về kho hàng hỏng) hiện bị chặn, nên hỏi có cho không.
- Chỗ của trang Số sê-ri, Lô, Phiếu kiểm trong trình đơn Kho: mẫu để Lô và Số sê-ri ở danh mục (cạnh Mặt hàng), Phiếu kiểm cạnh Phiếu
  kho, Mẫu kiểm, Chỉ tiêu, Thuộc tính ở Thiết lập; trình đơn Kho chưa vẽ lại.
- Tắt một tính năng khi đang có dữ liệu: mẫu chặn (vẽ cho Số sê-ri). Đặc tả không nói rõ có chặn hay chỉ ẩn; cần chốt cho cả sáu mục.
- Phiếu nhận hàng nằm ở Mua hàng; mẫu vẽ trong khung Kho cho gọn, cột và hộp giữ nguyên khi dựng ở trang Mua hàng.
- Không xem thêm mẫu web hay ERPNext trong đợt này: dùng lại ảnh cũ ở `storage/ui-workflow/kho/refs/` và đặc tả đã đối chiếu ERPNext.

## Điều phối đã duyệt (18/12/2026)

Mẫu chín phần được duyệt. Trả lời năm câu:

1. Lô hết hạn: cho cả phiếu xuất huỷ lẫn **chuyển kho** (đem về kho hàng hỏng), như ERPNext chỉ chặn ở chứng từ bán và xuất dùng.
   Chặn ở xuất dùng nội bộ, giao hàng, trả hàng mua.
2. Tắt khi đang có dữ liệu: Mã vạch, Truy vết, Kiểm tra chất lượng tắt được (ẩn, dữ liệu giữ). Số sê-ri, Lô và hạn dùng, Biến thể
   chặn tắt khi còn dữ liệu đang dùng (sê-ri hoặc lô có hạn còn tồn; mặt hàng mẫu còn biến thể đang dùng). Kho cho tài sản chặn khi
   còn phiếu sửa chữa hoặc vốn hoá nháp. Hộp chặn vẽ như mẫu Số sê-ri, nêu số lượng và liên kết tới danh sách.
3. Trình đơn Kho: "Lô" và "Số sê-ri" là mục chính sau "Mặt hàng"; "Phiếu kiểm" là mục chính sau "Kiểm kê"; "Mẫu kiểm", "Chỉ tiêu
   kiểm", "Thuộc tính mặt hàng" nằm trong nhóm "Thiết lập". Mỗi mục chỉ hiện khi công tắc của nó bật. Không gập, không số đếm.
4. Có: kỳ tính bình quân hỏi ngay ở màn Thiết lập công ty, thuộc đợt 8 của loai-cong-ty-plan.md.
5. Không thêm ô "ước tính nếu chốt hôm nay": ERPNext không có, không tự thêm.

Ghi chú cho phiên dựng: tài khoản vốn hoá sửa chữa theo chế độ (TT99 Nợ 2414, TT133 Nợ 2413), mẫu chỉ vẽ TT133. Số chênh lệch màu
chữ thường, giữ dấu.
