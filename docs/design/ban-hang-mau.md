# Bán hàng — mẫu tĩnh

Mẫu HTML tĩnh cho các màn mới của lõi Bán hàng (đợt 0–6, bỏ đợt 7 hàng gửi bán) theo [ban-hang-ui.md](ban-hang-ui.md) §3. Khung, kiểu chữ, mật độ dùng lại mẫu Mua hàng đã duyệt (`mockups/mua-hang/mua.css`, `mua.js`) và khung Kho (`mockups/kho/kho.css`, `kho.js`); phần riêng Bán hàng nằm ở `mockups/ban-hang/ban.css`, `ban.js`, `ban-icons.js`. Không có kiểu mới ngoài vài lớp ghép (ô ĐVT, thanh hạn mức, thẻ giao trên điện thoại, ô số trang chủ).

## Cách mở

`docs/design/mockups/ban-hang/<màn>.html?s=<trạng thái>`; thêm `&shot=1` để ẩn thanh chọn trạng thái.

- `&kt=1`: bật Kế toán (mặc định tắt). Tắt thì không có tab Bút toán, không TK, không số dư 131.
- `&kho=0` hoặc `s=noStock`: tắt Kho (ẩn phiếu giao, cột tồn, lô, sê-ri, kho xuất).
- `&bg=0` hoặc `s=noQuotes`: tắt Báo giá.

Ảnh: `storage/ui-workflow/ban-hang/mau/<màn>-<trạng thái>[-kt]-<khổ>.png`, khổ 1440, 1024, 768 (chạm), 390 (chạm, điện thoại). Chụp lại: `flock /tmp/erp2-heavy.lock sh storage/ui-workflow/ban-hang/mau/all.sh 1440,1024,768,390 [kt]` từ gốc repo.

## Dữ liệu giả

Công ty TNHH Thiết bị điện Nam Phong, TT133, khấu trừ thuế, thuế suất 8%, hai kho Thủ Đức và Dĩ An. Hôm nay thứ Bảy 19/12/2026. Bảy khách có hạn mức (An Khang 300tr đang vượt 43.528.000; Tư Lành 150tr; Minh Châu 200tr; Phước Lộc 80tr; Bảo Tín 120tr; Trần Gia 60tr; Mekong Trading bán bằng USD). Người: Phạm Thu Trang (bán hàng), Nguyễn Ngọc Lan (kế toán), Võ Minh Tâm (thủ kho), Đặng Văn Hùng (giao hàng, xe 51C-482.16), Trần Quốc Bảo (kiểm soát hạn mức nợ). Bản không tách thuế là Công ty TNHH Điện nước Phúc An (nộp thuế trực tiếp), hoá đơn HDB-2026-00012, kế toán Lê Thị An.

Số liệu khớp chéo giữa các màn: tổng ở danh sách bằng tổng trong ngăn chi tiết, công nợ theo khách bằng tổng hoá đơn còn nợ, phần "đang dùng" của hạn mức = hoá đơn còn nợ + đơn đã xác nhận chưa lập hoá đơn + phiếu giao chưa lập hoá đơn (gồm thuế).

## Màn và trạng thái

| Màn (tệp) | Trạng thái `?s=` | Ứng với spec |
| --- | --- | --- |
| Trang chủ (`trang-chu`) | `ok`, `warn`, `empty`, `noStock`, `noQuotes` | trùng tên |
| Báo giá (`bao-gia`) | `list`, `nhap`, `tao-khach`, `mo`, `thao-tac`, `mat-hop`, `dat-mot-phan`, `da-dat`, `mat`, `het-han`, `da-huy`, `ngoai-te` | draft=nhap, open=mo, partial=dat-mot-phan, ordered=da-dat, lost=mat (+ hộp lý do mat-hop), expired=het-han, cancelled=da-huy, foreign=ngoai-te |
| Đơn bán hàng (`don-ban`) | `list`, `nhap`, `vuot-han-muc`, `vuot-han-muc-duyet`, `cho-giao-hd`, `tao`, `thao-tac`, `sua-don`, `cho-giao`, `cho-hd`, `khong-giao`, `hoan-thanh`, `tam-giu`, `da-dong`, `da-huy` | draft=nhap, toDeliverBill=cho-giao-hd, toDeliver=cho-giao, toBill=cho-hd, completed=hoan-thanh, onHold=tam-giu, closed=da-dong, cancelled=da-huy, creditBlocked=vuot-han-muc (+ bản người kiểm soát), skipDelivery=khong-giao |
| Phiếu giao hàng (`phieu-giao`) | `list`, `nhap`, `chi-tiet`, `thieu-ton`, `cho-hd`, `tao`, `thao-tac`, `mot-phan-hd`, `hoan-thanh`, `da-tra`, `phieu-tra`, `da-dong`, `da-huy`; điện thoại `hom-nay`, `giao-mo`, `giao-quet`, `giao-du` | draft=nhap, toBill=cho-hd, partBilled=mot-phan-hd, completed=hoan-thanh, returned=da-tra, returnNote=phieu-tra, closed=da-dong, cancelled=da-huy, noStock (thiếu tồn)=thieu-ton |
| Hoá đơn bán (`hoa-don`) | `list`, `nhap`, `lap-sau`, `kiem-xuat`, `chua-so`, `co-so`, `thu-mot-phan`, `da-thu`, `hoa-don-tra`, `qua-han`, `thao-tac`, `khong-tach-thue`, `khong-tach-thue-xong` | draft=nhap, submitted=chua-so, einvoice=co-so, partPaid=thu-mot-phan, paid=da-thu, overdue=qua-han, return=hoa-don-tra, plain=khong-tach-thue(-xong), updateStock=kiem-xuat, lateInvoice=lap-sau |
| Thu tiền (`thu-tien`) | `list`, `goi-y`, `can-tru`, `thu-thua`, `thu-truoc`, `hoan-tien`, `khong-no` | ok=goi-y, overdue=goi-y (chia quá hạn trước), advance=thu-thua + thu-truoc, refund=hoan-tien, empty=khong-no, foreign=khong-no (Mekong, USD) |
| Công nợ phải thu (`cong-no`) | `list` (theo khách), `hoa-don` (theo từng hoá đơn, nhóm theo hạn) | — |
| Thiết lập bán hàng (`thiet-lap`) | `form`, `doi` (đã đổi 2 mục, hiện thanh lưu) | — |

Mỗi trạng thái có ảnh ở 4 khổ, bản tắt Kế toán (không đuôi) và bật Kế toán (đuôi `-kt`), ví dụ `storage/ui-workflow/ban-hang/mau/don-ban-vuot-han-muc-1440.png`, `…/hoa-don-khong-tach-thue-xong-kt-390.png`.

Tên trạng thái trong mẫu là tiếng Việt không dấu cho dễ đọc khi duyệt; cột cuối cho biết ứng với tên tiếng Anh nào trong spec. Lúc dựng thật thì dùng tên của spec.

## Kế toán bật và tắt

Tắt Kế toán (mặc định): không tab Bút toán; hoá đơn, thu tiền, phiếu giao không có TK; công nợ không nhắc số dư 131; hoá đơn không tách thuế chỉ có tiền. Bật Kế toán: thêm tab hoặc nhóm "Bút toán khi xác nhận" (nháp) và "Bút toán đã ghi" (đã xác nhận): phiếu giao Nợ 632/Có 156; hoá đơn Nợ 131/Có 5111, 33311; kiêm xuất kho thêm 632/156; thu tiền Nợ 1121 hoặc 1111/Có 131; thu trước ghi Có 131 kèm ghi chú chưa ghi doanh thu; không tách thuế ghi Nợ 1111/Có 5111 cả thuế, kèm ghi chú cuối kỳ Nợ 511/Có 3331.

## Khác với khuôn Mua hàng, và lý do

1. Nút tạo chứng từ tiếp theo là "Tạo ▾" một nút mở danh sách (Phiếu giao hàng, Hoá đơn bán hàng, Thu tiền, mỗi mục kèm một dòng số liệu như "Còn 4 dòng chưa giao"). Mua hàng dùng các nút có tên riêng. Spec §2.3 ghi "Tạo ▾" ba đích; ba nút riêng thì quá chật trên 768.
2. Đơn bán có thêm nhóm "Hạn mức nợ của khách" ở cột phải (đang dùng, hạn mức, còn được nợ, thanh màu). Khi vượt thì nhóm này không hiện mà chuyển thành hộp đỏ trên bảng dòng, có cả phép cộng ra số vượt, để cùng một số không hiện hai lần.
3. Cột "Ngày giao" của từng dòng không có cột riêng. Ngày hẹn nằm dưới số trong ô Đã giao ("Chưa giao, hẹn 22/12"); dòng trễ ghi "còn 12, trễ 1 ngày". Bỏ cột vì bảng tràn ở 1440.
4. Báo giá không có cột "Giá bảng giá". Khi có giảm giá thì ô Đơn giá có dòng phụ "bảng giá …"; bán dưới giá vốn thì dòng phụ là "dưới giá vốn".
5. Trang chủ có hàng ô số ở đầu (Đơn chờ giao, Chờ lập hoá đơn, Phải thu quá hạn, Doanh thu tháng 12; tắt Kho thì ô đầu thành Báo giá đang mở). Mua hàng không có hàng này. Spec §2.1 bảo "mỗi ô là số và bấm vào mở danh sách đã lọc".
6. Phiếu giao có bản điện thoại riêng cho người giao (giao hôm nay, mở phiếu, tích từng dòng lên xe, quét sê-ri, xác nhận đã giao). Mua hàng chưa có bản này.
7. Hoá đơn có khối "Hoá đơn điện tử" chỉ để ghi tay: loại, ký hiệu mẫu số, ký hiệu, số, mã của cơ quan thuế, thời điểm lập và ký số. Chưa nối nhà cung cấp nên ô số để gạch nối "Gõ số đã phát hành".

## Điểm cần duyệt

1. Nút ở phiếu giao trên điện thoại ghi "Xác nhận đã giao", spec ghi "Đã giao". ERPNext xác nhận phiếu lúc xuất kho, không phải lúc khách nhận. Mẫu coi "xác nhận" là lúc người giao giao xong; nếu muốn đúng ERPNext thì thủ kho xác nhận lúc xuất, còn người giao chỉ đánh dấu đã giao. Cần chọn một cách.
2. Nút cho người kiểm soát hạn mức ghi "Vẫn xác nhận", spec ghi "Vẫn duyệt". Đơn bán không có bước duyệt riêng nên mẫu dùng động từ của nút chính.
3. Hộp "lập hoá đơn sau ngày giao" trích NĐ254/2026 Điều 9 khoản 1 (đã đối chiếu `storage/legal-sources/mua-hang/nd254-2026.txt`). Ngưỡng N ngày để cảnh báo hiện là cố định (lập khác ngày giao là cảnh báo). Có cần đưa N vào Thiết lập không?
4. Ký hiệu mẫu số (1 cho hoá đơn GTGT, 2 cho hoá đơn bán hàng), dạng ký hiệu C26TNP, C26TPA và dạng mã của cơ quan thuế (34 ký tự) cần kiểm lại theo văn bản trước khi dựng.
5. Bản không tách thuế chưa hiện tỷ lệ thuế trực tiếp trên doanh thu (1% với phân phối hàng hoá). Đợt 6 cần kiểm số này theo văn bản rồi mới đưa lên.
6. Trạng thái "Chờ giao" (đã lập hoá đơn đủ, mới giao một nửa, DBH-2026-00104) là cách ERPNext cho phép lập hoá đơn trước khi giao. Chưa đối chiếu luật về thời điểm lập hoá đơn cho trường hợp này.
7. Hoá đơn quá hạn mà đã thu một phần mang chip "Quá hạn" (ERPNext: Overdue đứng trước Partly Paid). Chip "Đã thu một phần" chỉ hiện khi chưa tới hạn; mẫu không có ví dụ riêng cho trường hợp này.
8. Bỏ cờ `dontReserveOnReturn` khỏi Thiết lập, vì Bán hàng chưa giữ hàng (reserve) cho đơn.
9. Không vẽ: Trả hàng bán, hồ sơ Khách hàng và tab Hạn mức, quyền hoàn tiền. Spec ghi ba màn này ghép từ khuôn Mua hàng.
10. Các câu gợi ý theo số liệu (thiếu bao nhiêu, đang về theo đơn mua nào, thu khoản nào thì qua hạn mức, phiếu giao bao nhiêu ngày chưa lập hoá đơn) cần server tính sẵn. Khi dựng phải có các phép đếm này ở API, không tính ở trang.
11. Hoá đơn trả khi bật Kế toán ghi Nợ 5111, Nợ 33311, Có 131 (TT133 không có TK 521). Doanh nghiệp theo TT99 cần kiểm TK ghi hàng bán bị trả lại; khi dựng cần lấy TK theo chế độ kế toán.
12. Ở bản không tách thuế, nền danh sách phía sau ngăn là danh sách của công ty Nam Phong (mẫu chỉ có một bộ dữ liệu danh sách).

## Kiểm đã chạy

- Chụp 73 trạng thái ở 4 khổ, bật và tắt Kế toán: 584 ảnh. Không trang nào báo lỗi script. Khổ 1024 và bản bật Kế toán chỉ xem mẫu vài ảnh.
- Đã xem từng ảnh 1440 và 390, xem mẫu 768, rồi sửa: bảng tràn cột ở Đơn bán và Báo giá, số trùng (hạn mức trong hộp đỏ và cột phải), tổng danh sách lệch ngăn chi tiết (đơn bán, hoá đơn, phiếu giao); trình đơn ⋯ và Tạo tràn mép phải trên điện thoại; ô tồn kho trên thẻ điện thoại trông như ô nhập.
- `scripts/ui-audit/run.mjs` không chạy được trên tệp tĩnh: nó đăng nhập staging và đi theo route của app. Mẫu được soát bằng mắt theo quy tắc `record-layout.md`, `line-details.md`, `components.md`.

## Điều phối duyệt (19/12/2026)

Mẫu được duyệt để dựng, với các quyết định sau (theo ERPNext; luật thắng ERPNext; không tự thêm nút hay bước):

1. Nút trên điện thoại của phiếu giao: ERPNext ghi sổ kho lúc xác nhận Phiếu giao hàng (hàng rời kho). Việc "khách đã nhận" thuộc Delivery Trip, nằm ngoài phạm vi lõi. Vì vậy chỉ có một bước: người có quyền xác nhận phiếu giao (thủ kho hoặc người giao) bấm "Xác nhận" như mọi chứng từ khác. Không có bước "Đã giao" riêng.
2. "Vẫn xác nhận" cho vai trò Kiểm soát hạn mức nợ: đúng ERPNext (`credit_controller` được xác nhận đơn vượt hạn mức). Giữ.
3. "Tạo ▾": dùng đúng khuôn Mua hàng (các nút có tên riêng) để cả app một kiểu. Dòng số liệu của mỗi đích đặt dưới tên nút nếu vừa, không thì bỏ.
4. Hàng ô số đầu Trang chủ: giữ (số thật, có việc để làm). Mua hàng bổ sung sau, không chặn.
5. Không có cột Ngày giao riêng ở đơn và giá bảng giá ở dòng phụ: giữ như mẫu.
6. Hoá đơn lập sau ngày giao: chỉ cảnh báo khi ngày hoá đơn muộn hơn ngày giao (NĐ254/2026 Điều 9). KHÔNG thêm ngưỡng N ngày vào Thiết lập; ERPNext không có, luật không cho khoảng trễ.
7. Ký hiệu mẫu số, dạng ký hiệu hoá đơn, dạng mã cơ quan thuế: đợt 0 (cột HĐĐT) phải đối chiếu từng dòng với văn bản gốc trong storage/legal-sources, ghi file:dòng, rồi mới đưa vào. Tỷ lệ thuế trực tiếp trên doanh thu theo nhóm ngành của mặt hàng (đợt 6), không ghi cứng 1%. Thời điểm lập hoá đơn khi lập trước rồi mới giao: theo NĐ254 Điều 9 (lập lúc chuyển giao quyền sở hữu), đợt 3 dẫn nguồn.
8. Hoá đơn trả: theo chế độ kế toán của công ty. TT99: Nợ 521, Nợ 3331 / Có 131 (TT99 TK 521 b). TT133: Nợ 511, Nợ 3331 / Có 131 (TT133 Điều 57). Không ghi cứng TK.
9. Thứ tự chip "Quá hạn" trước "Đã thu một phần": đúng ERPNext. Giữ.
10. Trả hàng bán, hồ sơ Khách hàng, quyền hoàn tiền ghép từ khuôn Mua hàng: đồng ý.
11. Các câu gợi ý theo số liệu: mỗi câu cần API tính sẵn ở máy chủ, thuộc đợt dựng màn đó.

## Dòng số liệu đầu mỗi mục của Thiết lập bán hàng (chưa dựng ở đợt 0)

Bản mẫu `mockups/ban-hang/thiet-lap.html` có một dòng số liệu bên phải tiêu đề mỗi mục. Đợt 0 dựng màn Thiết lập không có các dòng này (chưa có đơn, báo giá, phiếu giao để đếm). Mỗi dòng cần một API tính sẵn ở máy chủ, theo mục 11 ở trên; đề nghị gộp thành một đường đọc `GET /api/sales/settingsFigures` (quyền `sales.settings` hoặc ai thấy màn Thiết lập), trả từng khối riêng để khối chưa có dữ liệu bị lược.

| Mục | Dòng trong mẫu | Dựng ở | API máy chủ cần |
|---|---|---|---|
| Chứng từ phải có trước | "Tháng này 12 trên 31 hoá đơn lập không qua đơn bán" | Đợt 1 làm khối `orderless`; số chỉ đúng sau khi hoá đơn có liên kết đơn bán (đợt 3) | Đếm hoá đơn bán đã duyệt trong tháng (múi giờ công ty) và trong đó bao nhiêu không có dòng nào gắn `salesOrder`: `{ month, invoices, withoutOrder }` |
| Báo giá | "2 báo giá hết hạn trong 3 ngày tới" | Đợt 1 (cần báo giá) | Đếm báo giá đã duyệt chưa đặt đơn, `validTill` trong 3 ngày: `{ days: 3, count }`. Ẩn khi `salesQuotes` tắt |
| Giá bán | "Tháng này 4 dòng bán dưới giá vốn" | Đợt 1 hoặc 2 (cần dòng đơn và giá vốn) | Đếm dòng đơn, phiếu giao, hoá đơn tháng này có `rate` dưới giá vốn theo cách `validateSellingPrice` so: `{ lines }` |
| Hạn mức nợ | "5 trên 7 khách có hạn mức, 1 đơn đang chờ vì vượt" | Đợt 1 hoặc 2 (đơn chờ xác nhận) | `{ customers, withLimit, ordersWaiting }`; `withLimit` đếm được ngay từ `customerCreditLimits` và nhóm khách |

Mục "Giao và lập hoá đơn vượt số đặt", "Khách hàng mới" và "In" không có dòng số liệu trong mẫu. Câu gợi ý theo số liệu chỉ hiện khi API trả số khác 0 hoặc có nghĩa; lỗi tải thì lược dòng, không chặn màn.


Điều phối chốt (19/12/2026): `GET /api/sales/settingsFigures` dựng ở đợt 1 với cả bốn khối (Giá bán đếm dòng báo giá và đơn bán; Hạn mức nợ đếm đơn chờ xác nhận). Đợt 2 thêm dòng phiếu giao vào khối Giá bán; đợt 3 thêm dòng hoá đơn và có test cho khối "Chứng từ" khi hoá đơn đã gắn đơn bán.

## Gộp đợt để nhanh hơn (điều phối 20/12/2026, chủ dự án đồng ý "nhanh nhưng không giảm chất lượng")

Đợt 6 (ngành thuế, địa điểm) và đợt 7 (hàng gửi bán) làm chung một đợt, sau đợt 3. Đợt 7 cần đợt 2 và 3, đợt 6 độc lập nên gộp không vướng. Phần máy chủ của đợt kế tiếp được làm song song với lượt duyệt giao diện của đợt trước khi có chỗ trống. Việc nhập dữ liệu tỷ lệ của đợt 6 vẫn phải đối chiếu nguyên văn Luật GTGT từng dòng trước khi hạt giống. Mức kiểm không đổi: đủ 4 độ rộng, ảnh mẫu cạnh ảnh dựng từng trạng thái, ui-audit 0 lỗi.
