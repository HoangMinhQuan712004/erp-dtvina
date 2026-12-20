# Dọn phần Thiết lập của Kho, Mua hàng, Bán hàng

Ngày 18/12/2026 chủ nhận xét: Thiết lập ở Kho có nhiều mục thừa, không nên nằm ở Kho. Chủ yêu cầu soát luôn Mua hàng và Bán hàng. Cùng ngày chủ chốt: "Đánh số chứng từ là cái mã cho cả module". Phần đánh số đã làm xong (xem .agents/rules/numbering.md, đoạn về danh mục đặt tên theo chính tên). Tài liệu này chốt phần còn lại. Điều phối duyệt.

Ảnh hiện trạng nằm trong storage/ui-workflow/kho/thiet-lap-thua/ (bản thử công ty mới và dev, 18/12).

## Nguyên tắc

1. Thiết lập của một phân hệ chỉ chứa quy tắc của chính phân hệ đó và những danh mục chỉ phân hệ đó dùng.
2. Danh mục dùng chung chỉ có một nhà. Mặt hàng, Nhóm hàng, Đơn vị tính, Nhóm đơn vị tính ở Kho. Khi Kho tắt, nhà của chúng chuyển sang Mua hàng nếu Mua hàng bật, nếu không thì sang Bán hàng. Không hiện cùng lúc ở hai ba phân hệ.
3. Tài khoản kế toán chỉ nằm trong Kế toán. Khi Kế toán tắt thì không còn chỗ nào hiện ô tài khoản; phần hạch toán chạy ngầm vẫn dùng mặc định (tat-phan-he.md).
4. Những gì chọn một lần lúc lập công ty rồi khoá thì thuộc trang Công ty, cạnh các lựa chọn ban đầu khác (feedback "hỏi lúc thiết lập, có mặc định").
5. Không mất tính năng nào: mỗi mục chỉ chuyển chỗ. Bảng chuyển chỗ dưới đây là danh sách kiểm khi nghiệm thu.

## Chuyển chỗ

| Mục hiện ở | Mục | Chuyển tới |
| --- | --- | --- |
| Kho › Thiết lập kho, nhóm Giá vốn | Phương pháp kế toán hàng tồn kho (kê khai thường xuyên, kiểm kê định kỳ) | Cài đặt › Công ty, nhóm "Kho và giá vốn" |
| Kho › Thiết lập kho, nhóm Giá vốn | Cách tính giá xuất mặc định | Cài đặt › Công ty, nhóm "Kho và giá vốn" |
| Kho › Thiết lập kho, nhóm Giá vốn | Kỳ tính bình quân cuối kỳ | Cài đặt › Công ty, nhóm "Kho và giá vốn" (Loại công ty đợt 8 hỏi nó lúc lập công ty; đợt 3 đang dựng ô này ở Thiết lập kho, chuyển sau khi đợt 3 xong) |
| Kho › Thiết lập kho, nhóm Giá vốn | Tài khoản kho mặc định, tài khoản thiếu khi kiểm kê, tài khoản thừa khi kiểm kê, tài khoản kho riêng cho từng nhóm hàng | Kế toán › Thiết lập kế toán, nhóm tài khoản mặc định |
| Kho › Thiết lập kho, nhóm Khoá sổ kho | Khoá sổ kho đến ngày, khoá sau số ngày, vai trò được ghi trong kỳ khoá, vai trò được ghi lùi ngày | Màn Cuối kỳ kho, một khối "Khoá sổ kho" (cùng chỗ với chốt kỳ, để một nơi nói kỳ nào đã đóng) |
| Kho › Thiết lập kho, nhóm Mặt hàng | Đặt tên mặt hàng theo | Đã bỏ; mã do Đánh số chứng từ quyết (xong 18/12) |
| Kho › menu Thiết lập | Tỷ lệ lợi nhuận biên | Bán hàng, nhóm "Giá bán" cùng Bảng giá |
| Kho › menu Thiết lập | Lô | Danh sách chính của Kho, ngay sau Mặt hàng (kho-ui-k57.md, Điều phối đã duyệt câu 3; phiên K57b làm) |
| Mua hàng › menu Mặt hàng | Mặt hàng, Nhóm hàng | Bỏ khỏi Mua hàng khi Kho bật (nguyên tắc 2) |
| Mua hàng › Thiết lập mua hàng | Đặt tên nhà cung cấp theo | Đã bỏ (xong 18/12) |
| Bán hàng › menu Mặt hàng | Mặt hàng | Bỏ khỏi Bán hàng khi Kho hoặc Mua hàng bật (nguyên tắc 2) |
| Bán hàng › menu Mặt hàng | Bảng giá | Ở lại Bán hàng; nhóm đổi tên thành "Giá bán", thêm Tỷ lệ lợi nhuận biên |
| Bán hàng › menu Thiết lập | Nhóm hàng | Bỏ (nguyên tắc 2) |
| Bán hàng › Thiết lập bán hàng | Đặt tên khách hàng theo | Đã bỏ (xong 18/12) |

## Ở lại

- Kho › Thiết lập kho: cho phép xuất âm kho; chuyển kho (kiểm kho đích, kho hàng đi đường mặc định); tự đặt lại hàng; mặc định cho mặt hàng mới (nhóm hàng, đơn vị tính, kho mặc định).
- Kho › menu Thiết lập: Thiết lập kho, Nhóm hàng, Đơn vị tính, Nhóm đơn vị tính; các mục K57 thêm khi công tắc bật (Mẫu kiểm, Chỉ tiêu kiểm, Thuộc tính mặt hàng).
- Mua hàng › Thiết lập: Thiết lập mua hàng (chứng từ phải có trước, giá mua, nhận và lập hoá đơn vượt số đặt, nhà cung cấp mới), Nhóm nhà cung cấp, Nơi thu mua.
- Bán hàng › Thiết lập: Thiết lập bán hàng, Nhóm khách hàng, Khu vực, Phân khúc thị trường, Ngành, Loại nhắc nợ.

## Để phần lõi Bán hàng

Trang Tổng quan Bán hàng hiện vẽ luồng "Từ thuê bao đến thu tiền", và nhóm Thuê bao (Thuê bao, Chạy thuê bao, Gói thuê bao) nằm ngay trên menu Bán hàng. Đây là phần thuê bao của Kế toán. Với công ty thương mại, luồng chính phải là đơn bán, phiếu giao hàng, hoá đơn, thu tiền. Việc sửa thuộc phạm vi lõi Bán hàng, sẽ trình chủ trước khi dựng.

## Thứ tự

Dựng sau khi Loại công ty đợt 3 xong, vì đợt 3 đang sửa client/pages/stock/settings.tsx và màn Cuối kỳ kho. Riêng việc chuyển Lô do K57b làm.

Nghiệm thu:
- Mọi mục trong bảng chuyển chỗ đều đi đúng nơi và vẫn sửa được.
- Quyền đi theo chỗ mới.
- Với từng tổ hợp công tắc (Kho tắt; Kế toán tắt; Mua hàng tắt), danh mục dùng chung chỉ hiện ở đúng một nhà.
- Ảnh ở 1440, 1024, 768, 390.
- ui-audit không có lỗi.
