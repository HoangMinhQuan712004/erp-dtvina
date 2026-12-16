# Loại công ty: thiết kế màn hình (16/12/2026)

Mẫu HTML tĩnh ở `docs/design/mockups/loai-cong-ty/`. Mở thẳng tệp, thêm `?s=<trạng thái>` để chọn trạng thái, `&t=dark` để xem nền tối, `&shot=1` để ẩn bảng chọn trạng thái. Ảnh ở `storage/ui-workflow/loai-cong-ty/mau/<màn>-<trạng thái>-<khổ>.png` (nền tối có đuôi `-toi`), chụp lại bằng `storage/ui-workflow/loai-cong-ty/chup.mjs`. Tham khảo ở `storage/ui-workflow/loai-cong-ty/refs/`.

Nghiệp vụ ở [loai-cong-ty.md](loai-cong-ty.md). Mọi ngưỡng và tỷ lệ lấy từ `storage/ui-workflow/loai-cong-ty/luat-ho-sieu-nho.md`.

| Màn          | Tệp                 | Trạng thái (`?s=`)                                                                                                                                  |
| ------------ | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thiết lập    | `thiet-lap.html`    | `nganh`, `nganh-trong`, `nganh-nhieu`, `quy-mo`, `quy-mo-sieu-nho`, `quy-mo-hai-nganh`, `quy-mo-ho`, `cong-ty`, `cong-ty-ho`, `dang-nap`, `nap-loi` |
| Trang chủ    | `trang-chu.html`    | `thuong-mai`, `ho-ban-le`, `san-xuat`; thêm đuôi `-menu` để xem phân hệ khi rê chuột, trên điện thoại là tấm điều hướng                             |
| Loại công ty | `loai-cong-ty.html` | `xem`, `them-nganh`, `bot`                                                                                                                          |
| Menu ba lớp  | `menu.html`         | `so-sanh`, `truoc`, `sau`                                                                                                                           |

Dữ liệu giả: Công ty TNHH Điện máy Minh An, ngành Thương mại, dùng từ 01/12/2026. Màn Loại công ty vẽ chính công ty này chín tháng sau, khi đã thêm Dịch vụ lắp đặt. Hộ bán lẻ và xưởng may là hai công ty khác.

## 1. Thiết lập

**Đến để làm gì.** Người mở app lần đầu nói công ty mình làm gì, rồi vào dùng.

Ba bước nằm trên một khung riêng, không có thanh phân hệ, vì lúc này app chưa biết cần hiện gì. Nút "Tiếp tục" luôn ở chân màn.

**Bước 1, Ngành nghề.** Bốn thẻ, chọn được nhiều. Mỗi thẻ là chuỗi năm việc người đó làm hằng ngày, để họ nhận ra mình. Chân màn ghi "App sẽ có" và đổi ngay theo lựa chọn; mẫu bấm thử được. Chưa chọn ngành nào thì nút mờ và chân màn nói phải chọn.

**Bước 2, Quy mô.** Trái là câu hỏi, phải là kết quả kèm lý do. Câu sau chỉ hiện khi câu trước chưa đủ để kết luận:

| Trả lời                                                                               | Hỏi thêm                                                           | Kết quả                                        |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------- |
| Công ty, trên 10 người đóng bảo hiểm xã hội                                           | ai ghi sổ, kiểu sổ                                                 | TT133 chọn sẵn, TT99 bày cạnh                  |
| Công ty, không quá 10 người                                                           | doanh thu năm trước; vượt mức thì hỏi thêm tổng nguồn vốn (3 tỷ)   | siêu nhỏ nếu một trong hai không vượt mức      |
| Siêu nhỏ, tự ghi sổ                                                                   | không                                                              | TT58, bắt đầu từ 01/01/2027                    |
| Siêu nhỏ, có kế toán làm trên app                                                     | kiểu sổ                                                            | TT133                                          |
| Chọn ngành thuộc cả hai nhóm mức (Thương mại hoặc Dịch vụ, và Sản xuất hoặc Xây dựng) | ngành chính trên giấy đăng ký                                      | mức doanh thu 10 tỷ hoặc 3 tỷ theo ngành chính |
| Hộ kinh doanh                                                                         | doanh thu bốn mức; trên 1 đến 3 tỷ thì hỏi cách tính thuế thu nhập | TT152, ẩn Kế toán                              |

- Doanh thu của công ty siêu nhỏ tách thêm mức 1 tỷ, vì mức này quyết định thuế GTGT chọn sẵn ở bước 3.
- "Ai ghi sổ kế toán?" là cách hỏi có dùng phân hệ Kế toán hay không mà không cần biết phân hệ đó là gì.
- Tỷ lệ thuế ở `quy-mo-ho` là của ngành phân phối, cung cấp hàng hoá (GTGT 1%, thu nhập cá nhân 0,5%). Ngành khác lấy tỷ lệ khác theo mục 4.2 và 4.3 của tệp luật.

**Bước 3, Thông tin công ty.** Trái là tên, mã số thuế, địa chỉ, ngày bắt đầu. Phải là các lựa chọn khó đổi về sau, bày đủ mọi cách và chọn sẵn một cách, không danh sách xổ xuống (chủ, 16/12/2026):

- **Giá xuất kho**: bốn cách, chọn sẵn Nhập trước, xuất trước; ghi rõ có phiếu kho rồi thì không đổi ở đây. Hộ và siêu nhỏ chỉ hiện Bình quân cuối kỳ. Công ty không có Kho thì bỏ câu này.
- **Thuế GTGT**: hai cách, dòng phụ nói ai dùng cách nào. Chọn sẵn theo bước 2. Hộ kinh doanh chỉ hiện Trực tiếp trên doanh thu, vì luật không cho hộ dùng cách khấu trừ (mục 5.1 của tệp luật). Công ty trên 10 người không bị hỏi doanh thu, nên chọn sẵn Khấu trừ.
- **Đồng tiền hạch toán**: VND chọn sẵn, kèm ô "Có mua bán bằng ngoại tệ".

Dưới cùng là "Phần sẽ bật", một bảng gạt gồm phân hệ và các phần bật khi cần. Ai không rành thì bấm "Hoàn thành" luôn.

**Đang nạp.** Danh sách từng phần, phần xong có dấu tích. Lỗi thì giữ phần đã xong, chỉ rõ phần hỏng và cho "Nạp tiếp".

## 2. Trang chủ sau khi thiết lập

**Đến để làm gì.** Nhập dữ liệu đầu tiên, đi tới chứng từ đầu tiên.

Giữ khối "Thiết lập ban đầu" đã duyệt: các bước bên trái, đúng một bước bên phải. Khác ở chỗ các bước theo loại và có một bảng ví dụ ngắn cho thấy cần điền gì. Thanh trái chỉ còn phân hệ của loại đó. Hộ bán lẻ không có Kế toán mà có "Sổ và thuế".

## 3. Loại công ty

**Đến để làm gì.** Thêm hoặc bớt ngành khi công ty đổi việc làm; xem đang theo kiểu sổ nào.

- **Thêm**: tích ngành, khối xem trước hiện ngay bên dưới, nói thêm mục nào và ai sẽ thấy. Lưu rồi mới có hiệu lực.
- **Bớt**: hộp xác nhận liệt kê việc chưa xong, mỗi việc có nút đi làm nốt, rồi nói phần nào ẩn, phần nào còn vì ngành khác cần. Vẫn bớt được; dữ liệu giữ nguyên.
- **Kiểu sổ kế toán** chỉ đổi cho năm tài chính sau, nên nút ghi luôn năm.

## 4. Menu Kế toán ba lớp

Tên mục lấy từ `client/lib/module-map.ts`, công ty theo TT133 (không tính sáu mẫu của TT99 mà công ty không thấy). Hiện nay 69 mục. Sau khi chia còn 23 mục luôn có, 19 mục bật khi cần, 23 mục chỉ quản trị thấy, 4 mẫu báo cáo nằm trong "Tất cả báo cáo". Nhóm chỉ còn một trang thì đứng phẳng theo luật sẵn có, nên "Tài khoản ngân hàng" ra ngoài nhóm.

## Trạng thái phải mở khi kiểm bản dựng

Mọi trạng thái ở bảng đầu, ở 1440, 1024, 768 và 390, nền sáng và tối. Thêm: bước 3 của công ty chỉ có Dịch vụ (không có câu giá xuất kho), bước 3 khi siêu nhỏ, bấm Quay lại rồi Tiếp tục thì câu trả lời còn nguyên, đổi ngành ở bước 1 sau khi đã trả lời bước 2.
