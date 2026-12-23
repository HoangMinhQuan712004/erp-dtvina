# Phần thân của màn bản ghi phải cao nhất (chủ dự án duyệt 2026-12-08, luật 38)

> **Phạm vi (chủ dự án 2026-12-22):** tệp này đúng cho bản đủ và màn kế toán. Dự án đóng `fullEntry` vẽ màn nhập và màn xem của Bán hàng, Mua hàng, Kho, Tài sản, Sản xuất theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md). Bình luận, Nhật ký và việc không có thẻ Tệp đính kèm áp cho mọi bản ghi của cả hai bản: [`.agents/rules/record-page.md`](../../.agents/rules/record-page.md).

Chủ dự án, 2026-12-07, trên chứng từ thanh toán nháp PT-2026-00415: "phần thông tin ở đây diện tích phải dài nhất ấy chứ không phải nó ngắn ngủn như này", rồi "mọi module đều phải như thế". Phần thân ở đây là khung dưới dải tab, gồm bảng dòng bên trái và cột thuộc tính bên phải.

Chủ dự án duyệt 2026-12-08 ("tôi đã feedback như thế rồi"); luật 38 trong `.agents/rules/record-layout.md`.

## 1. Hiện trạng (đo trên ảnh của chủ dự án, cửa sổ 1166 × 762)

| Phần | Cao | Ghi chú |
|---|---|---|
| Đầu (loại chứng từ, số, trạng thái, nút) | 44 | |
| Dòng mục đích (diễn giải tự động "Thu VND 800.000 từ …") | 46 | hai dòng, máy tự ghép từ các trường bên dưới |
| Dải trường bắt buộc | 120 | hai hàng; ô Số tiền chữ to cao 36 |
| Dải tab | 30 | |
| **Phần thân** | **476** | **62% chiều cao** |
| Thanh lưu ở chân | 46 | |

Phần thân chỉ chiếm 62%, và nó luôn đứng yên ở kích thước đó: cuộn bảng dòng cũng không làm phần trên nhỏ lại, vì đầu và dải trường bị ghim cứng.

## 2. Thiết kế

### A. Bỏ những gì lặp lại ở phần trên (luôn áp dụng)

1. **Diễn giải tự động rời khỏi đầu.** Câu "Thu VND 800.000 từ … vào hoá đơn …" do máy ghép lại từ chính các trường của dải. Nó chuyển xuống cột phải, nhóm "Khác", thành dòng "Diễn giải tự động", đọc trọn chữ. Dòng mục đích dưới số chứng từ (luật 2) chỉ còn hiện khi người dùng tự gõ tiêu đề hay diễn giải. Khi hiện, nó chiếm một dòng; câu dài hơn thì cắt bằng `CutText` (có "…" và tooltip đủ câu).
2. **Ô Số tiền cao như các ô khác** (32 px). Chữ số vẫn đậm, nhưng không còn ô cao 36 px làm hàng cao lên.
3. **Số trường trên một hàng tính theo bề rộng**, không theo số trường bắt buộc. Mỗi ô cần ít nhất 12rem (Đối tượng có KH/NCC và Tài khoản có số hiệu thì 16rem). Hàng xếp được bao nhiêu ô thì xếp bấy nhiêu. Thanh toán ở 1440 vừa một hàng năm ô; ở 1166 vẫn hai hàng. Phần này thay cho câu "hai hàng chỉ khi có hơn bốn trường bắt buộc" của luật 37.

### B. Phần trên trôi đi khi làm việc ở phần thân (cái chính)

4. **Cả màn cuộn như một trang.** Khi cuộn xuống trong phần thân, dải trường cuộn lên và khuất khỏi màn. Chỉ có ba thứ đứng yên: hàng đầu (số chứng từ, trạng thái, nút), dải tab ghim ngay dưới hàng đầu, và thanh lưu ở chân. Phần thân lúc đó chiếm gần hết chiều cao. Cuộn ngược lên đầu thì dải trường hiện lại đúng chỗ cũ. Không có nút gập, không có trạng thái ẩn, không có hiệu ứng, chỉ dùng CSS `sticky`.
5. **Cột thuộc tính bên phải vẫn cuộn riêng** (luật 10). Cột này ghim dưới dải tab, cao bằng phần còn lại của màn, có thanh cuộn riêng. Lăn chuột trên cột phải thì cuộn cột phải; khi cột đã hết, cả trang cuộn tiếp.
6. **Tiêu đề bảng dòng ghim dưới dải tab** khi bảng dài hơn màn, để luôn biết cột nào là Nợ, cột nào là Có.
7. **Phím và lỗi kéo dải trường về.** Tab hoặc Shift Tab vào một ô của dải, hoặc lưu bị từ chối vì một trường trong dải, thì trang cuộn lên vừa đủ để thấy ô đó, rồi đặt con trỏ vào ô. Ctrl S và Esc giữ nguyên.
8. **Hàng đầu khi dải đã khuất có thêm một dòng tóm tắt** các giá trị chính của dải, chữ nhỏ, nằm cạnh số chứng từ. Ví dụ ở thanh toán: "Thu tiền  [e2e] Khách hàng  800.000 VND  07/12/2026". Các giá trị cách nhau bằng khoảng trống, không dùng dấu chấm giữa. Bấm vào dòng này thì trang cuộn lên đầu. Ở màn hẹp, nơi hàng đầu không còn chỗ, không hiện dòng này.

### C. Mọi module

9. Áp cho **mọi màn một bản ghi**, ở cả bản nháp lẫn bản đang đọc (đã duyệt). Bản đang đọc có dòng sự kiện (luật 3) thay cho dải trường; dòng đó cũng trôi đi khi cuộn. Danh sách các khung:
   - `DocumentFrame`: hoá đơn mua và bán, phiếu kế toán, thanh toán, đầu kỳ;
   - doc-screen: khoảng 19 loại chứng từ kế toán còn lại;
   - bản ghi danh mục: mặt hàng, khách hàng, bảng giá…;
   - màn cài đặt: người dùng, vai trò, đơn vị;
   - ngăn kéo Hộp thư.

   Sửa ở khung dùng chung, mỗi khung một lần, không sửa từng màn. Màn hẹp (dưới 64rem) vốn đã cuộn một cột; ở đó chỉ thêm việc ghim dải tab dưới hàng đầu.

## 3. Kết quả dự tính

| Cửa sổ | Hiện tại | Lúc mới mở (A) | Khi đã cuộn vào thân (A + B) |
|---|---|---|---|
| 1166 × 762, thanh toán nháp | 476 (62%) | khoảng 520 (68%) | khoảng 630 (83%) |
| 1440 × 900, thanh toán nháp | khoảng 560 (62%) | khoảng 690 (77%) | khoảng 770 (86%) |
| 1440 × 900, phiếu kế toán nháp | khoảng 640 (71%) | khoảng 660 (73%) | khoảng 770 (86%) |

Số liệu sẽ đo lại trên staging trước khi dựng, và sau khi dựng thì chụp ảnh trước và sau.

## 4. Luật và máy chấm

- Thêm luật 38 vào `.agents/rules/record-layout.md` ghi các mục 1–9. Sửa câu về số hàng trong luật 37 theo mục 3. Ghi thêm dòng mục đích vào danh sách được phép dùng `CutText` ở luật 22.
- Máy chấm `scripts/ui-audit` đo phần thân trên mọi màn bản ghi ở 1166 × 762, 1440 × 900 và 1024 × 768:
  - lúc mới mở, phần thân chiếm ít nhất 65% nếu dải có từ năm trường trở xuống;
  - sau khi cuộn 200 px trong phần thân, phần thân chiếm ít nhất 80%;
  - tab và tiêu đề bảng dòng vẫn còn trên màn.

## 5. Rủi ro đã thấy

- Bảng dòng nằm trong một khung cuộn ngang. Trình duyệt không cho tiêu đề bảng bám theo cuộn dọc của trang khi nó nằm trong khung cuộn ngang. Mục 6 vì thế cần tách hàng tiêu đề ra, đồng bộ cuộn ngang với thân bảng, hoặc làm cách khác tương đương. Đây là phần khó nhất; phải đo được dưới 100 ms mỗi lần cuộn và không giật.
- Phiên "Chi tiết dòng thành popup" đang sửa `client/components/document-form/`. Việc này dựng sau khi phiên đó xong, để hai phiên không cùng sửa một tệp.
- Lỗi cột "Dính" (tiêu đề không ghim) nằm đúng chỗ này. Nên sửa cùng mục 6.
