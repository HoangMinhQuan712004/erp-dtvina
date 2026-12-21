# Bán hàng đợt 3, hoá đơn bán: so sánh mẫu và bản dựng

Ảnh cặp (trái mẫu, phải bản dựng): `storage/ui-workflow/ban-hang/so-sanh-hoa-don/<trạng thái>-<độ rộng>.png`, 11 trạng thái × 6 độ rộng (1440, 1165, 1140, 1024, 768, 390) = 66 ảnh. Mẫu chỉ có 1440, 1024, 768, 390: ảnh 1165 đặt cạnh mẫu 1440 và ảnh 1140 cạnh mẫu 1024. Ảnh báo giá và đơn bán ở 390/375 (trống, có dữ liệu): `storage/ui-workflow/ban-hang/so-sanh-hoa-don/bg-don/`.

Trạng thái: nhap, lap-sau, kiem-xuat, chua-so, co-so, da-thu, thu-mot-phan, qua-han, hoa-don-tra, khong-tach-thue, khong-tach-thue-xong.

## Khớp

Hàng dữ kiện dưới tiêu đề (Khách hàng, Đơn bán, Phiếu giao, Ngày giao); Ngày hoá đơn, Hạn thu kèm gợi ý "N ngày từ ngày hoá đơn" khi điều khoản có một dòng, Loại tiền, Ghi chú một dòng; "Cách ghi thuế" chỉ đọc; cột "Tồn ở kho" khi xuất kho luôn; "Xuất kho luôn" + Kho xuất; ba cảnh báo SALES_STOCK_NOT_MOVED, SALES_LATE_INVOICE, SALES_RATE_CHANGED và hộp "còn chưa giao"; "Còn phải thu"; "Thu tiền luôn / Nguồn tiền / Số tiền thu" (server: `isPos`, `paymentSource`, `cashBankAccount`, `paidAmount`; duyệt ghi Nợ 111/112 Có 131, huỷ đảo bút toán; đủ và một phần, TT99 và TT133 có test); khối "Bút toán khi xác nhận" ở cột phải (bản nháp chưa cân vẫn hiện các dòng đã có và "chưa cân", không còn 400); bản đã duyệt có nhóm "Bút toán đã ghi", dải "Thu đủ ngày…, sớm N ngày", dải đỏ "Quá hạn thu N ngày…", chip "Đã phát hành"; nhóm "Kế toán" của hoá đơn bán đã bỏ, các dòng của nó vào nhóm "Khác"; ô Nhóm thuế, Mẫu thuế và phí, Chiết khấu không còn ở cột phải mà nằm đầu mục "Thuế và phí" (hoá đơn mua giữ nguyên); bản nháp mới điền sẵn mẫu, ký hiệu và loại hoá đơn điện tử từ hoá đơn gần nhất có đủ ba ô; cột Phiếu giao chỉ khi các dòng đến từ nhiều phiếu.

## Khác mẫu (nói thẳng)

- Thanh dưới chỉ hiện sau lần sửa đầu tiên: giữ theo luật chủ (không cổng chế độ sửa), mẫu luôn hiện.
- Thẻ điều khoản: bản dựng có "Mẫu điều khoản thanh toán" và hai công tắc ứng trước thay cho một ô chọn "Điều khoản thanh toán" của mẫu.
- Tab: bản dựng "Thu tiền" như mẫu, nhưng mẫu còn tab "Chứng từ" (bản dựng gộp chứng từ vào các tab khác).
- Dải "Thu đủ ngày…" chỉ hiện khi có bút toán thu thật trong sổ thanh toán; hoá đơn thử HDB-888 sửa thẳng DB không có nên ảnh da-thu không có dải. Dải quá hạn không có vế "đang chờ vì vượt hạn mức nợ": ERPNext chặn lúc xác nhận chứ không có trạng thái chờ, nên không làm.
- Khối Tiền của hoá đơn không thuế không có dòng "Tiền hàng / Thuế"; nhóm hoá đơn điện tử của hoá đơn thử chỉ có "Chưa có", không có các ô phụ như mẫu; thời điểm lập và ký số đã định dạng dd/MM/yyyy HH:mm.
- Hoá đơn trả: chưa có hộp "Hoá đơn trả cho…" và nhóm "Hoàn hay trừ" của mẫu, vẫn có bảng "Thuế và phí"; nút "Hoàn tiền" thay "Trừ vào nợ". Ngoài danh sách chốt của đợt này.
- Ở 1165/1140 ô Ghi chú xuống hàng riêng.
- Ở 390 các ô đầu phiếu xếp một cột, mẫu hai ô một hàng.

## Sửa theo nhận xét của điều phối (2026-12-21)

1. Chữ của bên bán: chip "Đã thu / Chưa thu / Thu một phần", dòng "Đã thu" trong khối Tiền, tab "Thu tiền", nút "Thu tiền", mục "Đã thu" của danh sách, tiêu đề cột Hạn thu / Tổng cộng / Còn phải thu của danh sách, "Tiền khách trả trước". Cách làm: khoá `accountingInvoice.sale.*` đọc trước, rơi về từ chung (`invoiceWord`, `isSaleRecord`); hoá đơn mua giữ chữ cũ. Từ trung tính (nhóm "Thanh toán", "Mẫu điều khoản thanh toán", "Thêm đợt thanh toán") để nguyên vì mẫu cũng dùng.
2. Nhóm Hoá đơn điện tử ở bản xem: nhãn ngắn của mẫu (Trạng thái, Loại, Ký hiệu mẫu số, Ký hiệu, Số hoá đơn, Mã của cơ quan thuế, Thời điểm lập, Thời điểm ký số), nhãn bên trái giá trị bên phải một dòng (`ReadRow wrapLabel`), hai thời điểm định dạng dd/MM/yyyy HH:mm giờ máy (`formatEinvoiceMoment`, test `tests/client/sales-einvoice-view.test.ts`).
3. Bảng dòng hàng ở 1165: trả sàn các cột về cũ (tên 9rem, Số lượng 6rem, ĐVT 5,5rem, Tồn ở kho 6rem); cột Mặt hàng đặt `defaultPinned: true` (bản nhập và bản xem), bảng cuộn ngang với tên dính bên trái. Hai bảng thuế theo dòng (bản xem và form) vẫn hạ sàn cột để số "Tiền thuế" không bị cắt.
4. Index trigram `sales_order`, `delivery_note` của `sales_invoices`: migration `202612270700_sales_invoice_trigram_indexes`, test lên xuống `tests/server/sales-invoice-trigram-migration.test.ts`.
5. Vế "đang chờ vì vượt hạn mức nợ" đã bỏ khỏi so sánh, không làm.

## 11 dòng "Tự soát" (components.md)

1 Không chữ bị cắt: đạt trên mọi màn hoá đơn bán sau lượt sửa 1165 (ui-audit 0 lỗi chắc chắn; ảnh 1165 của kiem-xuat và hoa-don-tra đã xem lại). 2 Số lượng và ĐVT hai cột riêng: đạt. 3 Màu và dấu phân cách số: dùng chung ô số của khung. 4 "Cấu hình cột" trên mọi bảng: giữ nguyên. 5 Thẻ trên điện thoại: đã chụp 390 và 375, cả form trống (scrollWidth bằng bề rộng cửa sổ, hoá đơn bán, phiếu giao, báo giá, đơn bán) và có dữ liệu (báo giá, đơn bán). 6 Không vùng trống: khoảng trắng bên phải nhóm hoá đơn điện tử ở 1440 đã bỏ. 7 Khung bản ghi cuộn ở 1140/1165: đạt. 8 Tiền trong nhóm "Giá": không áp. 9 Thứ tự khối ở 390: theo mẫu trừ các điểm ở mục Khác. 10 Bảng so sánh có cặp ảnh: tài liệu này, 66 ảnh. 11 ui-audit không lỗi chắc chắn: hoá đơn bán 0; pi-ct (nhãn trên giá trị ở 390, trùng key, đệm phải ô 0px) và pr-moi 768 (ô ngày cắt) đã sửa, không còn trong bảng lỗi của lượt audit cuối.
