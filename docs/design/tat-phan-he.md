# Tắt phân hệ và tính năng, dùng chung code cho dự án khác

Trạng thái: bản thảo bàn với chủ (2026-12-16). Chưa làm code.

## Vấn đề

Chủ muốn dùng lại code này cho dự án khác và giữ đồng bộ, không để hai bản trôi lệch nhau. Dự án kia có thể không
dùng Kế toán, chỉ dùng một số phân hệ, và trong phân hệ dùng thì muốn gọn hơn vì nhiều mục quá khó dùng. Nhóm hàng chỉ
là ví dụ; danh sách tắt được lập theo nhu cầu thật, không làm hết một lượt.

Đã chốt với chủ:

- Kế toán được phép chạy ngầm bên dưới, miễn người dùng không thấy và không dùng được.
- Tính năng riêng của dự án kia do chủ tự làm, nằm ngoài core.
- Tắt một mục thì những chỗ khác cũng thôi dùng mục đó, không cần nó nữa.

## Đơn vị bật tắt

Hai cấp:

- Phân hệ: Kế toán, Mua hàng, Bán hàng, Kho, Tài sản (năm phân hệ trong `client/lib/module-map.ts`).
- Mục trong phân hệ: một danh mục (Nhóm hàng, Nhóm đơn vị tính), một màn (Tỷ lệ lợi nhuận biên, Cuối kỳ kho), hoặc một
  tính năng không có màn riêng (lô, chuyển kho hai bước, chọn phương pháp tính giá).

Mỗi mục tắt được khai báo ở một danh sách duy nhất trong code, kèm ba thứ: mục đó là gì, nó được dùng ở đâu, tắt thì
những chỗ đó lùi về đâu. Không khai báo thì không tắt được.

### Mặc định tắt

Một mục có thể khai `startsOff`: tắt cho tới khi quản trị bật, cả ở bản cài mới lẫn bản đang chạy (chủ chốt 18/12/2026). Bảng
`featureToggles` thêm cột `enabled` (danh sách các mục `startsOff` đã bật); `disabled` giữ nguyên nghĩa cho mọi mục khác. Một
mục đang đóng khi nó nằm trong trần, trong `disabled`, hoặc là `startsOff` mà không nằm trong `enabled`; sau đó `needs` kéo
theo như cũ. Không có dòng nào trong bảng thì mọi mục `startsOff` đều tắt. Màn "Phân hệ và tính năng" vẽ mục này như mọi mục
tắt khác, bật được và tắt lại được. Mỗi migration thêm một mục `startsOff` phải ghi `enabled` cho bản đang dùng nó. Mục đầu
tiên: `foreignCurrency` (migration `202612220140`).

## Tắt nghĩa là gì

Phân hệ đã tắt biến mất ở mọi lối vào: menu, flyout, Ctrl+K, trang chủ phân hệ, tìm kiếm trong Cài đặt, bảng phân quyền
vai trò. Gõ thẳng đường dẫn thì báo không tồn tại. Server từ chối API của phân hệ với mọi người, kể cả quản trị.

Mục nhỏ đã tắt thì ẩn khỏi menu, form, bảng, bộ lọc, báo cáo, mẫu nhập Excel và mẫu in. Trường bắt buộc tự nhận giá trị
mặc định, theo cách ERPNext dùng nhóm hàng mặc định trong Stock Settings; cách tính bên dưới giữ nguyên.

Dữ liệu không bị xoá. Bật lại thì dùng tiếp như cũ.

## Tắt khi đã có dữ liệu

Nhóm hàng chỉ là ví dụ của chủ, không phải mục làm thử. Nó cho thấy một mục có thể mang theo thiết lập: tài khoản và kho
mặc định, thuế, phương pháp tính giá, tỷ lệ lợi nhuận biên đều đặt được theo nhóm. Dự án tắt từ đầu thì chưa có thiết lập
nào như vậy, mọi mặt hàng vào nhóm mặc định.

Tắt giữa chừng thì bản ghi cũ giữ giá trị cũ và thiết lập đi theo nó vẫn có hiệu lực. Màn bật tắt liệt kê những thiết lập
đó trước khi người dùng xác nhận.

## Phụ thuộc giữa các mục

Có mục cần mục khác mới chạy. Tỷ lệ lợi nhuận biên chỉ có nghĩa khi có phương pháp giá bán lẻ; phiếu nhận hàng của Mua
hàng cần Kho. Khai báo "A cần B". Tắt B thì A tắt theo, hoặc chuyển sang biến thể không cần B nếu có (Mua hàng không có
Kho thì hoá đơn mua không nhập kho). Màn bật tắt cho xem trước toàn bộ những gì sẽ tắt theo.

## Ai bật tắt

- Gói: một tệp cấu hình đọc lúc chạy (cùng một image Docker cho mọi dự án) nói phân hệ và mục nào được phép có. Đây là
  trần: dự án không có Kế toán thì không ai bật Kế toán được, kể cả quản trị của khách.
- Màn Cài đặt › Phân hệ và tính năng: quản trị của khách bật tắt trong phạm vi trần, có xem trước hậu quả như trên. Mọi
  lần bật tắt ghi Nhật ký.

Giả định: khách được tự tắt thêm trong phạm vi gói. Nếu chủ muốn chỉ gói quyết thì bỏ màn này, cơ chế còn lại giữ nguyên.

## Kế toán chạy ngầm

Khi gói không có Kế toán:

- Lúc tạo công ty, hệ thống tự cài hệ thống tài khoản theo TT133 hoặc TT99, tự mở năm tài chính, tự đặt tài khoản mặc
  định cho kho, mua, bán.
- Các lựa chọn thuộc kế toán lấy mặc định: bình quân gia quyền di động, kê khai thường xuyên.
- Kho, mua, bán vẫn ghi bút toán. Sau này bật Kế toán thì sổ đã đủ từ ngày đầu.
- Dấu vết kế toán ở phân hệ khác ẩn theo. Đã biết: tab Bút toán trên chứng từ, cột Nợ/Có trên phiếu nhập/xuất in ra,
  đối chiếu kho với sổ cái, ô chọn tài khoản trên Mặt hàng, Kho, Nhóm hàng, chữ "bút toán" trong lời giải thích của
  Cuối kỳ kho. Danh sách đủ lập ở bước 1 bên dưới.

## Luồng gọn

Ẩn trường chưa đủ để dễ dùng; phần lớn cái khó nằm ở số bước. Những lối tắt ERPNext đã có được đưa thành mục bật tắt:
hoá đơn mua kiêm nhập kho, không bắt buộc đơn mua trước hoá đơn, chỉ chuyển kho một bước, không dùng lô. Bản gọn của Kho
khi đó còn nhập, xuất, chuyển, kiểm kê, xem tồn.

## Dự án kia lấy code thế nào

Dự án kia là một repo theo dõi repo này làm nguồn gốc, kéo cập nhật về bằng git như cách app này nâng template NocoBase.
Mọi thứ riêng của dự án nằm trong plugin của nó ở `packages/` và tệp gói của nó; không sửa tệp nào của core. Như vậy kéo
cập nhật không xung đột. Core cần cho plugin ngoài những điểm gắn ổn định: thêm mục vào menu phân hệ, thêm trường vào
một danh mục, thêm mục tắt được vào danh sách khai báo.

## Kiểm thử

- Kiểm thử chạy với ít nhất hai gói: đầy đủ, và không Kế toán.
- Một bài kiểm "tắt mọi mục tắt được": mở mọi trang còn lại không lỗi, không còn chữ hay cột của mục đã tắt.
- Một bài kiểm cho mỗi mục: tắt rồi gọi thẳng API của nó bị từ chối.
- ui-audit chạy cả trên gói gọn.

## Thứ tự làm

1. Kiểm kê (chỉ đọc code): liệt kê đủ dấu vết kế toán ở Kho, Tài sản, danh mục, và chỗ dùng của từng mục định cho tắt.
2. Làm cơ chế: danh sách khai báo, tệp gói, lớp chặn server, lọc menu, màn bật tắt.
3. Chạy thử gói không Kế toán trên Kho hiện có. Đây là phép thử đầu tiên của cơ chế.
4. Mua hàng xây theo khuôn này từ đầu, có sẵn luồng gọn.

## Còn mở

- Danh sách mục tắt được ở đợt đầu: chờ dự án kia nói người dùng của nó làm gì hằng ngày.
