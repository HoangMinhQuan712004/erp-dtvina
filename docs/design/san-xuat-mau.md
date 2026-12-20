# Sản xuất lõi: mẫu tĩnh

Mẫu HTML tĩnh cho các màn của Sản xuất lõi theo [san-xuat-ui.md](san-xuat-ui.md), trường theo `san-xuat-fields/dot-0..6`, quyết định theo [san-xuat.md](san-xuat.md) mục 10. Khung, kiểu chữ, mật độ dùng lại mẫu Kho, Mua hàng, Bán hàng đã duyệt (`mockups/kho/kho.css`, `kho.js`, `mockups/mua-hang/mua.css`, `mua.js`, `mockups/ban-hang/ban.css`); phần riêng Sản xuất nằm ở `mockups/san-xuat/sx.css`, `sx.js`, `sx-icons.js` (biểu tượng chép từ lucide-react 0.487.0 của app). Không sửa tệp nào của Bán hàng.

## Cách mở

`docs/design/mockups/san-xuat/<màn>.html?s=<trạng thái>`; thêm `&shot=1` để ẩn thanh chọn trạng thái.

- `&kt=1`: bật Kế toán (mặc định tắt).
- `&tt=133`: công ty theo TT133 (mặc định TT99). Chỉ đổi Giá thành kỳ, bút toán của Nhập thành phẩm và TK trong Thiết lập.

Ảnh: `storage/ui-workflow/san-xuat/mau/<màn>-<trạng thái>[-tt133][-kt]-<khổ>.png`, khổ 1440, 1024, 768 (chạm), 390 (chạm, điện thoại). Chụp lại từ gốc repo: `sh storage/ui-workflow/san-xuat/mau/all.sh 1440,1024,768,390 [tệp ...]` (mỗi tệp tự lấy rồi nhả `/tmp/erp2-heavy.lock`). Ghép tờ xem nhanh: `node storage/ui-workflow/san-xuat/mau/sheet.mjs <ra.png> <cột> <rộng> <ảnh...>`.

## Dữ liệu giả

Công ty TNHH In bao bì Phương Nam, hôm nay thứ Bảy 19/12/2026. Ba kho: Kho nguyên liệu, Kho xưởng in (kho xưởng, cùng TK 152), Kho thành phẩm. Người: Phạm Quốc Huy (quản đốc, lập lệnh và định mức), Lê Văn Tài (thợ Máy in và Máy cán màng), Nguyễn Thị Hoa (tổ dán), Đỗ Minh Thư (thủ kho), Ngô Thanh Bình (kế toán giá thành).

Định mức DM-2026-00012, Hộp quà Tết 25x18x8 cm, cho 1.000 cái, hao hụt thành phẩm 2&nbsp;%: giấy ivory 260 tờ, mực in offset 2,4 kg (ĐVT phụ thùng = 20 kg), màng BOPP 1,5 kg, keo 0,8 kg; công đoạn In offset 60 phút (Máy in Heidelberg 4 màu, 450.000 đ/giờ), Cán màng 40 phút (180.000), Bế 50 phút (220.000), Dán hộp 75 phút (150.000).

Lệnh trung tâm LSX-2026-00045, 5.000 hộp, 14/12 đến 18/12, đã Hoàn thành. Mọi màn khớp số của lệnh này:

| Nguyên liệu | Cần | Đã xuất | Đã dùng | Thừa, trả ở XNL-2026-00066 |
|---|---|---|---|---|
| Giấy ivory | 1.300 tờ | 1.320 (XNL-61) | 1.300 (NTP-38 624, NTP-40 676) | 20 tờ |
| Mực in offset | 12 kg | 20 = 1 thùng (XNL-61 12 kg, Xuất thêm XNL-62 8 kg) | 12 (5,76 + 6,24) | 8 kg |
| Màng BOPP | 7,5 kg | 7,5 | 7,5 | 0 (không có dòng trả) |
| Keo | 4 kg | 4 | 3,6 (1,92 + 1,68, sửa xuống ở NTP-40) | 0,4 kg |

Công đoạn của LSX-45: In đạt 4.960 hỏng 40 (310 phút), Cán 4.940/20 (205), Bế 4.910/30 (260), Dán 4.880/30 (400; ba lượt 2.400, 1.300, 1.180 của Nguyễn Thị Hoa). Nhập NTP-38 2.400 cái ngày 17/12 và NTP-40 2.480 cái cộng hao hụt 120 ngày 18/12.

Lệnh khác: LSX-47 hộp bánh pía 3.000 cái, Dán đạt 1.800, đã nhập 1.800, trễ 1 ngày; LSX-48 hộp quà Tết 3.000 cái, đang in từ 07:30 (CD-191), Cán màng CD-192 đang khoá; LSX-49 chưa bắt đầu, thiếu 20 tờ giấy (tồn 380, đơn mua DMH-2026-00052 về 21/12); LSX-46 tờ rơi 20.000 tờ không công đoạn, đã nhập 12.000; LSX-41 đóng ở 420 trên 500; LSX-50 nháp. Giá thành kỳ 12/2026 dùng đúng các lệnh này, chi phí kỳ 622 = 6.200.000, 627 = 8.100.000 (cố định 3.000.000), công suất bình thường 40 giờ, giờ thực tế 30,65.

## Màn và trạng thái

| Màn (tệp) | Trạng thái `?s=` | Vẽ gì | Ứng với `san-xuat-ui.md` |
|---|---|---|---|
| Định mức (`bom`) | `list`, `mo`, `cong-doan`, `khong-cd`, `nhap` | Danh sách; DM-12 tab Nguyên liệu và tab Công đoạn; DM-11 tờ rơi không công đoạn; nháp DM-15 sao từ DM-12 (giấy 255 tờ, một dòng mới với ô chọn trống) | §1 BOM |
| Lệnh sản xuất (`lenh`) | `list`, `trong`, `loi`, `nhap`, `chua-bat-dau`, `dang-in`, `dang-lam`, `cong-doan`, `tra-khoa`, `khong-cd`, `hoan-thanh`, `nguyen-lieu`, `nvl-dong`, `phieu`, `dong` | Danh sách có câu việc cần làm dưới trạng thái; trống; lỗi tải giữ bộ lọc; nháp LSX-50 (nguyên liệu xem trước có cột tồn và số thiếu); LSX-49 thiếu giấy; LSX-48 công đoạn 1; LSX-47 một phần và trễ; tab Công đoạn; ⋯ mở với "Trả nguyên liệu" khoá kèm lý do; LSX-46 không công đoạn; LSX-45 Hoàn thành; tab Nguyên liệu; dòng mực mở thành hộp nổi với từng phiếu của dòng; Phiếu liên quan; LSX-41 đã đóng | §2: Nháp, Chưa bắt đầu, Đang làm, Hoàn thành, Đóng, có và không công đoạn, lỗi tải, trống; §3 nút khoá |
| Xuất nguyên liệu (`xuat`) | `list`, `binh-thuong`, `thung`, `vuot`, `xuat-them`, `thieu`, `tra-thua`, `tra-vuot` | XNL-61 lúc soạn (14/12); đổi mực sang 1 thùng (dòng phụ "= 20 kg"): bị chặn ngay, dòng đỏ "tối đa 13,2 kg", nút Xác nhận tắt, hộp lỗi chỉ đường (đổi về kg ghi 12; cần cả thùng thì Xuất thêm, hoặc lệnh tiêu hao theo số đã xuất); `vuot` là phiếu thứ hai XNL-68 thêm 2 kg mực sau khi đã xuất 12: mức tính dồn theo lệnh, chỉ còn 1,2 kg; XNL-62 Xuất thêm cho 500 cái (tối đa 10&nbsp;% của 5.000), chỉ giữ dòng mực 8 kg; LSX-49 thiếu tồn; phiếu trả XNL-66 trên máy tính có trần dưới ô; trả 8,6 kg quá trần | §3 đủ bảy trạng thái (trạng thái "lệnh chưa Hoàn thành" ở `lenh?s=tra-khoa`) |
| Phiếu công đoạn (`cong-doan`) | `ds`, `ds-trong`, `ds-tai`, `chua-bat-dau`, `dang-chay`, `ket-thuc`, `khoa`, `mat-mang`, `chi-tiet` | Điện thoại của Lê Văn Tài: thẻ phiếu (Cần, Đã đạt, trạng thái, câu phụ); trống; khung xương lúc tải; CD-191 nút lớn Bắt đầu; đồng hồ lượt và hai nút Tạm dừng, Kết thúc lượt; tấm đáy nhập Số đạt và Hao hụt, ĐVT cột riêng, "Sau lượt này còn 1.838"; CD-192 khoá vì In chưa có số; mất mạng giữ số đã nhập, Thử lại; máy tính: CD-174 đã xong với bảng lượt | §4.1 đủ, cộng một màn đọc trên máy tính |
| Trả nguyên liệu thừa (`tra`) | `binh-thuong`, `so-le`, `vuot-tran`, `xong` | Điện thoại, ba thẻ (giấy, mực, keo), mỗi thẻ một ô "Số lượng trả" điền sẵn bằng số thừa, ĐVT cột riêng, dòng phụ "Thực dùng = đã xuất trừ số trả"; cân mực được 7,6 kg thì thực dùng 12,4 kg, hơn sổ 0,4; trả 8,6 kg quá trần, nút khoá; xác nhận có số | §4.2 |
| Nhập thành phẩm (`nhap-tp`) | `list`, `theo-bom`, `theo-xuat`, `sua`, `vuot-dm`, `cd-chua-xong`, `vuot-lenh`, `hoan-thanh` | NTP-40 điền theo định mức; điền theo số đã xuất (phiếu cuối lấy hết: giấy hơn 20, mực hơn 8, nhãn "Vượt mức"); sửa xuống thực dùng (keo dưới mức 0,4, nhãn xanh); nhánh giả định giấy hỏng thêm 20 tờ (vượt mức, có 632 khi bật Kế toán); LSX-47 nhập 1.200 bị chặn vì Dán mới đạt 1.800; LSX-46 nhập 8.600 vượt 2&nbsp;%; NTP-40 đã xác nhận, lệnh Hoàn thành | §5 đủ bảy trạng thái |
| Giá thành kỳ (`gia-thanh`, chỉ `&kt=1`) | `nhap`, `da-chay`, `thieu`, `dd`, `ghi-so`, `the`, `so`, `dinh-ky`; mỗi cái thêm `&tt=133` | Nháp có nút Chạy giá thành và câu số liệu; bốn thẻ số trên cùng (chi phí kỳ đọc từ sổ, công suất và SXC cố định không phân bổ, giá thành thực tế, điều chỉnh vào thành phẩm); bảng theo lệnh 10 cột (Đầu kỳ, NVL có dòng phụ vượt mức vào 632, Nhân công, SXC, Dở dang cuối kỳ, Giá thành thực tế có dòng phụ giá đơn vị, Nhập kho, ĐVT, Chênh so với tạm tính); cảnh báo hai lệnh thiếu dở dang; hộp nổi nhập dở dang (số lượng, biên bản, công đoạn đã qua, phép tính); đã ghi sổ với tab Bút toán; thẻ S37-DN hoặc S18-DNN theo sản phẩm (bốn dòng của C:651-653); sổ S36-DN hoặc S17-DNN; kiểm kê định kỳ (TT133 qua 631; TT99 hiện cảnh báo chạy như kê khai thường xuyên) | §6 đủ |
| Thiết lập (`thiet-lap`) | `form`, `doi`, `cong-doan`, `tram`, `tram-mo` | Thiết lập Sản xuất bốn nhóm có số liệu ở đầu nhóm; đã đổi hai mục, thanh lưu; danh mục Công đoạn; danh mục Trạm; một trạm | §1 dòng thiết lập, đợt 0 |

Tổng: 8 tệp, 62 trạng thái (Giá thành kỳ chỉ có khi bật Kế toán, tính trong 62); cộng bản bật Kế toán và TT133 là 84 lượt chụp mỗi khổ, 336 ảnh cho bốn khổ.

Tên trạng thái là tiếng Việt không dấu cho dễ duyệt; khi dựng dùng tên trong spec (draft, notStarted, inProcess, completed, closed...).

## Kế toán tắt và bật

Tắt (mặc định): không có Giá thành kỳ trong trình đơn; định mức chỉ có số lượng (không đơn giá, không giá định mức); lệnh không có nhóm Chi phí; nhập thành phẩm chỉ có một dòng "Giá tạm tính" mỗi cái; trạm chỉ có giá giờ tổng.

Bật (`&kt=1`), chỉ phần khác: định mức thêm Đơn giá, Thành tiền và nhóm "Giá định mức"; lệnh thêm cột "Giá trị đã dùng" ở tab Nguyên liệu, "Chi phí thực tế" ở tab Công đoạn, nhóm Chi phí; phiếu công đoạn thêm nhóm Chi phí; phiếu xuất thêm nhóm Kế toán ("cùng TK 152 nên không có bút toán"); nhập thành phẩm tách nguyên liệu trong mức, chế biến, phần vượt vào 632 và nhóm "Bút toán khi xác nhận" (TT99 Nợ 621/Có 152, Nợ 155/Có 154; TT133 Nợ 154/Có 152); trạm thêm thành phần giá giờ và công suất bình thường; Thiết lập thêm TK chi phí chế biến mặc định.

## Khác khuôn Bán hàng và Mua hàng, và vì sao

1. Đầu lệnh có thanh tiến độ to dưới dòng sự kiện ("Đã nhập kho 1.800 trên 3.000 cái, còn 1.200"). Spec §2 yêu cầu ở đầu; số cần làm nằm trong câu này nên không có ô "Số cần làm" riêng ở dòng sự kiện (một số một chỗ).
2. Tab Tổng quan của lệnh có dải công đoạn (mỗi công đoạn một ô viền đủ bốn cạnh: đạt, hao hụt hoặc "còn làm được", trạng thái) thay cho bảng. Bảng đủ cột ở tab Công đoạn. Tổng quan thêm câu việc cần làm (trễ bao nhiêu, làm được thêm bao nhiêu, cần bao lâu theo tốc độ lượt trước) và ba thay đổi gần nhất dẫn tới Nhật ký.
3. Màn xưởng trên điện thoại là trang riêng (không phải ngăn bản ghi), cột hẹp 34rem, nút đáy cao 56px, số to 20px, ô nhập số 56px. Khuôn Bán hàng có trang người giao tương tự (`phieu-giao?s=hom-nay`); Sản xuất dùng cùng cách nhưng nút to hơn vì người xưởng đeo găng, một tay.
4. Bảng phiếu xuất có dòng gợi ý dưới ô số lượng ("Cần 1.300, đã xuất 0 tờ, hơn 20"; quá mức thì chữ đỏ "Vượt mức cho phép: tối đa 13,2 kg"); dòng chọn ĐVT khác ĐVT kho (mực theo thùng) có dòng phụ "= 20 kg" dưới ô ĐVT, không thêm cột. Mua hàng và Bán hàng không có, vì chỉ Sản xuất có mức cho phép theo lệnh.
5. Phiếu nhập thành phẩm có cột "Định mức" và "Chênh" với nhãn "Vượt mức" đỏ, "Dưới mức" xanh. Spec §5.
6. Giá thành kỳ bỏ cột phải: nhóm số đưa lên bốn thẻ trên bảng, Người lập xuống cuối thân, để bảng 10 cột vừa khổ 1440 không cuộn. Các tab Thẻ giá thành, Sổ chi phí, Bút toán cũng một cột. Dưới 48rem bảng thành thẻ.
7. Bàn phím số trong ảnh điện thoại là bàn phím của máy, vẽ để thấy phần màn còn lại; không phải thành phần của app.

## Điểm cần điều phối duyệt

1. Hao hụt ở phiếu công đoạn: ERPNext v17 không có trường hao hụt ở từng lượt (`dot-4` ghi "cần xác minh"). Mẫu nhập "Hao hụt" trong tấm đáy kết thúc lượt rồi cộng vào `processLossQty` của đầu phiếu, không thêm trường lượt. Cần xác nhận cách lưu này.
2. "Tạm dừng" ở phiếu công đoạn: mẫu coi là kết thúc lượt giờ không kèm số (giờ nghỉ không tính), như nút Pause của ERPNext. Kiểm lại hành vi Pause của v17 trước khi dựng.
3. Cân trả ít hơn số thừa theo sổ (mực cân 7,6 kg, sổ 8 kg): phiếu trả chỉ ghi 7,6; 0,4 kg còn nằm ở Kho xưởng in trên sổ đến lần kiểm kê kho xưởng. Mẫu nói câu này dưới thẻ, không thêm bước điều chỉnh (ERPNext không có). Thực dùng thật 12,4 kg không về phiếu nhập thành phẩm đã xác nhận; giá thành kỳ không thấy 0,4 kg này cho tới khi kiểm kê.
4. Dở dang cuối kỳ khi tiêu hao ghi lúc nhập thành phẩm: nguyên liệu của phần còn dở vẫn ở kho xưởng (152), nên dở dang 154 chỉ gồm nhân công và SXC theo sản lượng tương đương. Mẫu tính như vậy và ghi rõ trong hộp nhập dở dang. Cần điều phối xác nhận cách này đúng S37-DN (dở dang có cột NVL bằng 0).
5. Mức hoàn thành % của dở dang: mẫu cho chọn "đã qua công đoạn nào" và tính % theo thời gian định mức (LSX-47 qua 3 trên 4 công đoạn = 300 trên 525 phút = 57&nbsp;%). Spec chỉ ghi "mức hoàn thành % theo công đoạn". Có thể cho gõ thẳng %.
6. Lệnh không công đoạn (tờ rơi) nhận 0 nhân công và 0 SXC khi phân bổ theo giờ công đoạn (điều phối 10). Giá thành tờ rơi chỉ là nguyên liệu. Có cần tiêu thức phụ cho lệnh không công đoạn không.
7. Định mức khi tắt Kế toán ẩn đơn giá và giá định mức (`dot-1` "ẩn khi tắt Kế toán nếu tiền là giá vốn"), nhưng nhập thành phẩm khi tắt vẫn hiện "Giá tạm tính" (spec §5). Mẫu theo đúng hai câu đó; cần xác nhận định mức tắt Kế toán không hiện giá.
8. Giá thành kỳ chạy ngày 31/12/2026 dù hôm nay 19/12 trong bộ dữ liệu; giả định không phát sinh thêm. Không có ý nghĩa nghiệp vụ, chỉ để số khớp.
9. Nhánh `vuot-dm` của Nhập thành phẩm là giả định khác (giấy hỏng thêm 20 tờ); nếu đi nhánh này thì cân trả giấy là 0 chứ không 20. Các màn còn lại theo nhánh `sua`.
10. Tiền tố đánh số trong mẫu (DM, LSX, CD, XNL, NTP, GT) là mẫu mặc định của `san-xuat.md` mục 6; không có ô khuôn số trên màn nào. Số biên bản kiểm kê "BBKK-2026-12-01" trong hộp dở dang là ô gõ tay (không phải chứng từ của app).
11. Danh sách Phiếu công đoạn còn hai tab "Của tôi" (phiếu mình đã ghi lượt hoặc được giao) và "Tất cả"; tab "Trạm của tôi" đã bỏ theo điều phối 19/12 (ERPNext không gắn người với trạm).
12. Thành phần giá giờ của trạm khi bật Kế toán ghi TK 622, 6277, 6274, 6272 (TT99) là ví dụ; TK thật lấy theo `operatingComponentAccountId`, cần đối chiếu với chart trước khi dựng.

## Kiểm đã chạy

Chụp: `sh storage/ui-workflow/san-xuat/mau/all.sh 1440,1024,768,390` (mỗi tệp mẫu một lần khoá `/tmp/erp2-heavy.lock`), 84 lượt mỗi khổ, 336 ảnh ở `storage/ui-workflow/san-xuat/mau/`, khổ 768 và 390 bật cảm ứng. Không ảnh nào trắng; mở lại bảy trang tiêu biểu không có lỗi JS.

Đã xem từng ảnh 1440 và 390 (ghép tờ), xem mẫu 1024 và 768 (lệnh, giá thành, xuất, nhập thành phẩm, phiếu công đoạn có bàn phím số). Lỗi đã sửa sau khi xem:

1. Giá thành kỳ: bảng 13 cột bị cắt ở 1440, mất cột Giá thành thực tế và Chênh. Bỏ cột phải, nhóm số thành bốn thẻ trên bảng, gộp Giá đơn vị và Giá tạm tính thành dòng phụ, Vượt mức thành dòng phụ dưới NVL; còn 10 cột, vừa 1440. Nhãn TK dưới tiêu đề cột trùng lớp `.tk` (ô tích) của khuôn chung, đổi thành `.tka`.
2. Giá thành kỳ trên điện thoại: thẻ ghi "Giá đơn vị, tạm tính 4.423, 3.646" dễ đọc nhầm thành số thập phân, đổi thành "Chênh so với tạm tính". Bảng Sổ chi phí, Thẻ giá thành, Bút toán xuống dòng từng chữ, thêm lớp `.nwa` (không xuống dòng, cuộn ngang); cùng sửa cho hộp nổi dòng mực ở Lệnh.
3. Phiếu xuất: cột "Quy ra ĐVT kho" toàn chữ "Cùng đơn vị" làm tràn bảng; bỏ cột, quy đổi thành dòng phụ "= 20 kg" dưới ô ĐVT. Thẻ điện thoại ghi "vượt 20" cho giấy trong mức 10&nbsp;% trong khi máy tính ghi "hơn 20": thống nhất "hơn" khi trong mức, "vượt" khi quá mức.
4. Lệnh: tab Công đoạn bản bật Kế toán tràn cột Chi phí; gộp Trạm vào dòng phụ dưới tên công đoạn. Danh sách lệnh ghi LSX-49 thiếu 140 tờ, ngăn lệnh ghi thiếu 20: sửa danh sách thành 20 (cần 400, tồn 380).
5. Nhập thành phẩm đã xác nhận trên điện thoại còn hiện ô nhập số: đổi thành số chỉ đọc.
6. Thiết lập: câu ví dụ % không đổi khi ô đổi 2 thành 5 (nay "5&nbsp;% cho nhập tới 21.000"); câu "không có bút toán" ở Kho xưởng hiện cả khi tắt Kế toán, nay chỉ khi bật.
7. Trả nguyên liệu: "12,4 kg hơn sổ 0,4" rớt dòng giữa số và đơn vị; giữ liền.
8. Trước đó: giờ hiện "0 giờ 40 phút", bàn phím số hiện trên máy tính, tấm đáy chưa thành hộp nổi trên máy tính, số trùng ở phiếu công đoạn, dấu % rớt dòng.

Tham khảo web (một lượt tìm, không đăng nhập): mrpeasy.com/?p=4180, apps.odoo.com (odx_mrp_operator_kiosk), ecosire.com (ERPNext shop floor terminal), docs.oracle.com (Shop Floor Execution). Lấy ý: nút to bắt đầu, tạm dừng, kết thúc; bàn phím số; giữ số đã nhập khi mất mạng.

Sửa theo điều phối 19/12/2026, chụp lại bốn khổ cho Lệnh, Xuất, Phiếu công đoạn, Trả, Nhập thành phẩm, Giá thành kỳ, Thiết lập (Định mức không đổi):

1. Màu: số chênh, điều chỉnh, "còn", SXC không phân bổ, phần vượt vào 632, "hơn sổ", "hơn 25 phút", "79&nbsp;%" về màu chữ thường. Chữ trạng thái giữ màu, số đi sau màu thường: "Vượt mức", "Dưới mức" ở cột Chênh của Nhập thành phẩm thành nhãn rồi số; "thiếu", "thừa", "vượt mức" trong dòng phụ chỉ tô chữ. Số đếm trên tab Trễ hạn, Chờ trả nguyên liệu màu thường. Thanh tiến độ ở đầu lệnh và cột Đã nhập kho chỉ dùng `--primary` (lớp `.bar.pri`); trễ hạn báo bằng chữ và ngày.
2. Xuất nguyên thùng: đọc lại ERPNext develop 2026-12-18. `_validate_no_excess_transfer` nay ở `material_transfer.py:488-541` (số cũ 363-422 đã lệch, sửa trong `san-xuat.md` mục 2.1 cùng các số dòng khác của bảng đó). Hàm chỉ chạy khi phiếu không ghi số thành phẩm, tính dồn theo lệnh (cần cộng 10&nbsp;% trừ đã chuyển), bỏ qua khi tiêu hao theo số đã chuyển. Phiếu Xuất thêm ghi số thành phẩm nên không qua hàm này; giới hạn là tổng thành phẩm đã chuyển cộng xuất thêm không quá số lệnh cộng 10&nbsp;% (`work_order.py:712-727`). Mẫu: `thung` bị chặn ngay, nút Xác nhận tắt, câu chỉ đường; `vuot` đổi thành vượt dồn ở phiếu thứ hai; `xuat-them` có ô "Xuất thêm cho 500 cái"; mô tả Xuất thêm trong menu ⋯ của lệnh đổi thành "Cho tối đa 10&nbsp;% số cần làm, tính theo thành phẩm".
3. Phiếu công đoạn: bỏ tab "Trạm của tôi", câu trạng thái trống nói "Của tôi" gồm gì.

Không chạy tsc, vitest; không sửa code app.

## Điều phối duyệt (19/12/2026)

Duyệt mẫu, kèm các sửa sau trước khi giao dựng:

- Màu: số chênh, số điều chỉnh, số "còn" luôn màu chữ thường (Giá thành kỳ "+3.795.373", "0" xanh, "+5.407.753", "701.250"; Trả nguyên liệu "hơn sổ 0,4"; Lệnh "còn 1.200 cái"). Chữ trạng thái ("Vượt mức", "Dưới mức", "Trễ 1 ngày") được có màu, số thì không. Thanh tiến độ của lệnh (đầu lệnh và cột Đã nhập kho) chỉ dùng `--primary`; trễ hạn báo bằng chữ và ngày, không bằng màu thanh.
- Xuất nguyên thùng (`xuat-thung`): 20 kg so với cần 12 kg vượt mức cho phép 10 %, ERPNext chặn ở `_validate_no_excess_transfer` khi tiêu hao theo Định mức. Mẫu đang để Xác nhận đi qua là sai. Vẽ lại cho đúng ERPNext: hoặc trạng thái bị chặn kèm câu chỉ đường (Xuất thêm, hoặc chế độ tiêu hao theo số đã chuyển), hoặc đổi dữ liệu giả sang chế độ "tiêu hao theo số đã chuyển" để không bị chặn. Đọc lại `material_transfer.py:363-422` xem phiếu Xuất thêm có bị kiểm vượt không rồi mới vẽ.

Các điểm cần điều phối (mục trên):

1. Hao hụt từng lượt cộng vào hao hụt đầu phiếu, không thêm trường lượt: chốt.
2. Tạm dừng: theo đúng Pause của ERPNext bản đang chạy ở :8090 (develop 2026-12-18); người dựng kiểm trước khi làm.
3. Cân trả ít hơn sổ: chốt như mẫu, không thêm bước điều chỉnh.
4. Dở dang chỉ gồm nhân công và SXC: giữ cách tính; đợt dựng Giá thành kỳ phải đối chiếu từng dòng TT99 (TK 154, S37-DN) và TT133 trước khi dựng, ghi file:dòng.
5. Mức hoàn thành %: giữ như mẫu (chọn công đoạn đã qua, tính theo thời gian định mức).
6. Lệnh không công đoạn nhận 0 nhân công và SXC: theo ERPNext, không thêm tiêu thức phụ.
7. Định mức khi tắt Kế toán ẩn giá: chốt theo dot-1.
8, 9, 10: chốt như mẫu.
11. Bỏ tab "Trạm của tôi" (ERPNext không gắn người với trạm); danh sách Phiếu công đoạn còn "Của tôi" và "Tất cả".
12. TK thành phần giá giờ đối chiếu chart khi dựng.

Duyệt lần hai (19/12/2026): đạt. Xuất nguyên thùng vẽ đúng ERPNext develop 2026-12-18 (`material_transfer.py:488-541`, `work_order.py:712-727`, đã kiểm). Khi dựng, thanh "Công suất" ở Giá thành kỳ dùng `--primary` như mọi thanh tiến độ.

## Sửa theo quy tắc bảng (19/12/2026, chủ dự án báo bảng Sản xuất vi phạm)

Người dựng các đợt sau làm theo mục này, không theo mẫu ở các chỗ sau:

1. Danh sách Phiếu công đoạn (`cong-doan-ds-*`) ở khổ máy tính là thẻ. Sai: từ 48rem trở lên mọi danh sách là `DataTable` có kẻ cột mảnh, cài đặt cột, kéo độ rộng (record-layout.md 10b); thẻ chỉ dưới 48rem. Cột: Số phiếu, Công đoạn, Lệnh, Mặt hàng, Cần, Đã đạt, ĐVT, Trạm, Trạng thái, Lượt đang chạy. Màn xưởng trên điện thoại (`cong-doan-*-390`) giữ thẻ và nút to.
2. Giá thành kỳ tab Theo lệnh: ô "Dở dang cuối kỳ" ghi "1.200 cái, 57 %", ô giá có "/cái", "tạm tính 3.646/cái". Sai quy tắc 22b (số lượng và ĐVT là hai cột, ô số chỉ có số). Tách thành cột "SL dở dang", "% hoàn thành", "Giá một đơn vị", "Giá tạm tính một đơn vị"; ĐVT là cột riêng đã có.
3. Lệnh tab Nguyên liệu: cột số "Đã trả" ghi chữ "Chưa trả". Ô số chỉ có số; chưa trả thì để trống. Cột ĐVT đứng ngay sau cột số đầu tiên ("Cần"), không dồn về cuối.
4. Mọi bảng dòng (BOM, Xuất nguyên liệu, Nhập thành phẩm, Lệnh) không cắt tên mặt hàng; cột tên nhận phần rộng dư, ô nhập số chỉ rộng vừa số.
5. Chủ dự án chỉ ra (19/12/2026): nhiều bảng trong mẫu thiếu nút "Cấu hình cột" (biểu tượng `Settings2`) ở ô cuối hàng tiêu đề, như bảng dòng của Đơn bán hàng đang có. Áp cho MỌI bảng của Sản xuất, cả bảng trong bản ghi lẫn bảng dòng khi đang sửa: BOM (Nguyên liệu, Công đoạn, Lệnh sản xuất), Lệnh (Nguyên liệu, Công đoạn, Phiếu liên quan), Phiếu công đoạn (lượt), Xuất và Trả nguyên liệu, Nhập thành phẩm, Giá thành kỳ (Theo lệnh, S37-DN, S36-DN, Bút toán), Trạm (phiếu tháng này), Quy trình công đoạn. Tất cả là `DataTable` (components.md, luật chủ dự án 2026-11-28: bảng chỉ đọc trong chứng từ cũng là `DataTable` đủ sắp xếp, kéo rộng, đổi chỗ, Cấu hình cột, dính cột).

## Ẩn tiền với người làm sản xuất (chủ dự án 20/12/2026)

Chủ dự án: người làm sản xuất thường không được thấy giá trị, đơn giá. ERPNext không tự ẩn: BOM, Lệnh sản xuất, Trạm, Phiếu công đoạn để giá ngay trên phiếu cho mọi vai trò được đọc (bom.json, bom_item.json, bom_operation.json, work_order.json, workstation.json, job_card.json không có trường `permlevel` nào), muốn ẩn phải tự đặt mức quyền theo trường. Ứng dụng đã có cách tương đương: nhóm thông tin của loại chứng từ (`DocumentFieldGroup`, quyền `group.<g>.view|edit`, `server/features/hidden.ts` bỏ trường khi đọc), Mua hàng đang dùng cho nhóm "Giá" của phiếu nhận hàng.

Quyết định: mọi trường tiền của Sản xuất vào một nhóm thông tin `price` "Giá và chi phí", đánh dấu nhạy cảm (`highRisk`), áp cho đầu phiếu và dòng:
- Trạm: `hourRate` và các thành phần giá giờ. Công đoạn: trường tiền nếu có.
- Định mức (BOM): giá nguyên liệu, thành tiền dòng, chi phí công đoạn, giá giờ dòng công đoạn, các tổng, khối "Giá định mức", cột "Giá định mức" của danh sách, mục "Cập nhật giá".
- Lệnh sản xuất: các chi phí hoạt động, chi phí thêm.
- Đợt 3 đến 6: giá ở phiếu xuất nguyên liệu, phiếu công đoạn, nhập thành phẩm; giá thành kỳ là màn của kế toán, cần quyền riêng.
Người không có nhóm: màn không có cột, khối hay chữ nào về tiền (không hiện ô trống, không "Ẩn"); số lượng, thời gian, công đoạn vẫn đủ. Người có quyền xem nhưng không sửa nhóm: thấy giá, gửi lên bị bỏ qua. Không cấp nhóm này cho vai trò nào bằng seed; quản trị tích trong trang Vai trò. Khi tắt Kế toán các trường này vẫn ẩn như trước, hai lớp cộng dồn.

## Gộp đợt để nhanh hơn (điều phối 20/12/2026, chủ dự án đồng ý "nhanh nhưng không giảm chất lượng")

Đợt 3 (xuất nguyên liệu) và đợt 5 (nhập thành phẩm) làm chung một đợt, ngay sau đợt 2. Lý do: đặc tả đợt 3 cần "đã dùng" của đợt 5 mới kiểm được phần trả nguyên liệu thừa, còn đợt 5 chỉ cần đợt 4 khi lệnh có công đoạn. Đợt gộp kiểm đủ chuỗi lệnh không công đoạn: xuất, xuất thêm, nhập một phần, nhập đủ, lệnh Hoàn thành, trả phần thừa. Lệnh có công đoạn kiểm ở đợt 4, đợt này nối phiếu công đoạn vào nhập thành phẩm. Thứ tự còn lại: 3+5, 4, 6. Mức kiểm không đổi: đủ 4 độ rộng, ảnh mẫu cạnh ảnh dựng từng trạng thái, ui-audit 0 lỗi.
