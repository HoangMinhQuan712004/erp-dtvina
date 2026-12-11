# Làm lại cụm chứng từ và in (bước 1: thiết kế, 2026-12-12)

Luật chung: [lam-lai-man-cai-dat-brief.md](lam-lai-man-cai-dat-brief.md). Cụm này gồm: Quy trình duyệt, Đánh số chứng từ, dải In ấn (Mẫu in, Đầu thư, Điều khoản, Tiêu đề in, Thẻ dữ liệu, Nhật ký), Nhập và xuất Excel cùng Giới hạn Excel, và nhóm "Cách hiện số" của trang Công ty. Chưa sửa mã. Ảnh hiện trạng ở `storage/ui-workflow/lam-lai-chung-tu/hien-trang/` (tên có tiền tố `1440` hoặc `390`), ảnh mẫu ở `.../mau/`. Mọi dữ liệu tôi đụng tới chỉ để xem; không lưu gì nên không có dữ liệu `[e2e]` mới cần xoá (các dòng `[e2e]` thấy trong Đầu thư, Điều khoản, Tiêu đề in là của phiên cũ, không đụng).

## 0. Điều rút ra khi làm thật năm việc chính

| Việc | Đi thế nào hôm nay | Chỗ vướng |
| --- | --- | --- |
| Thêm bước duyệt cho hoá đơn mua | Quy trình duyệt, tab Luồng duyệt, chọn "Hoá đơn mua" (thứ 11 trong 25 mục, không gõ tìm được), bấm "Thêm luồng duyệt" | Đã có sẵn "Luồng mặc định" không cấp; nút kia tạo luồng MỚI có điều kiện, không phải thêm cấp vào luồng đang chạy. Điều kiện đầu tiên là "Đơn vị bằng …" trong 100 trường xếp lộn xộn; câu đọc lại thành "Dùng khi Đơn vị bằng ." khi chưa điền. Một cấp có hơn 20 ô (nhóm, nguồn, lên mấy cấp, vai trò, cách quyết, khi không có ai, từ chối, gửi lại, thêm/chuyển người, nhắc, hạn, quá hạn). Không ô nào hỏi thẳng "ai duyệt, khi nào". |
| Đổi mẫu số phiếu thu | Đánh số chứng từ, gõ "phiếu thu" không ra gì; phải biết nó là "Chứng từ thanh toán" | Điều kiện hiện chữ máy: "Loại thanh toán bằng receive", "pay", "internalTransfer". Tiêu đề hiện mã lập trình `paymentEntry`. Mẫu `PT-{YYYY}-{#####}` đã cấp số nên khoá; không có cách đổi mà không biết luật tiền tố (mẫu mới `PT{YYYY}-…` gõ vào ra "Mẫu gồm PT, {YYYY}…" nhưng chỉ bị chặn khi Lưu). Ô điều kiện là ô gõ chữ, phải tự gõ `receive`. Ngày hiện kiểu máy "2026-12-12". |
| Tải mẫu in Word riêng rồi in thử | Mẫu in, "Tải mẫu mới", chọn loại, tên, tệp | Hộp thoại dặn "Tải mẫu gốc về để sửa là cách dễ nhất" nhưng trong hộp không có nút đó (nút ở ngăn kéo của một mẫu khác). Danh sách 40 mẫu chuẩn giống nhau, 5 trang, không ô tìm, mẫu riêng của kế toán chìm trong đó. Xem thử chọn chứng từ chỉ bằng dãy số (TS-2026-00227), không biết là của ai. |
| Đặt đầu thư có logo | Ba chỗ rời nhau: Công ty (Biểu trưng, Đầu thư mặc định, Đầu thư mặc định báo cáo), tab Đầu thư (form), hoá đơn (ô chọn đầu thư) | Form đầu thư: "Phần đầu làm từ Một ảnh / HTML" (kế toán không viết được HTML), chiều rộng, chiều cao ảnh không nói đơn vị, không xem trước. Đầu thư chỉ dùng cho hai hoá đơn và báo cáo (kiểm trong `server/print/invoice-print.ts`), phiếu thu và các mẫu khác không dùng, màn không nói điều đó. **Chưa có test nào chứng minh ảnh đầu thư lên được bản in Word của hoá đơn** (`grep letterHeadImage tests` trống; `print.md` nói Carbone không chèn ảnh từ dữ liệu, còn `accounting.md` nói có ảnh giữ chỗ). Phải kiểm ở bước dựng, thiết kế dưới đây không hứa thứ chưa kiểm. |
| Xem lại một lần nhập Excel và hoàn tác | Nhật ký, tab Nhập và xuất Excel, bấm tên, ngăn kéo | Dòng "thêm 1, cập nhật 0, không nhập 14" nhưng ngăn kéo ghi "0 bản ghi", không thấy 14 dòng lỗi vì sao lỗi, không có nút tải tệp lỗi. Nút "Hoàn tác lần nhập" đứng một mình, không nói sẽ xoá hay trả lại gì. Menu ⋯ của dòng chỉ có một mục "Chi tiết". Cột "Nội dung" gộp loại chứng từ và "Lần nhập #9" ở dòng nhỏ. |

Lỗi chung nhìn thấy ở nhiều màn: tab "Thẻ dữ liệu" và "Nhật ký" của In ấn đều mang tiêu đề trang "Mẫu in" và biểu tượng máy in; tab "Giới hạn Excel" mang tiêu đề "Nhập và xuất Excel"; một tab chỉ để một ô số. Danh sách trường lẫn khoá thô `accounting.dimension.fields.cell.e2e…` (dữ liệu thử nhưng chứng tỏ nhãn thiếu bị rơi ra khoá). Ghi chú bản có chữ Anh "Updated to the file of the new release".

## 1. Mẫu tham khảo

Chụp được: ERPNext thật ở 8090 (`mau/erpnext-*.png`: Document Naming Settings là ba mục gập, Data Import là một danh sách trống với nút Create, Workflow, Letter Head, Print Format) và ba trang công khai (`mau/stripe-mau-hoa-don.png`, `github-moi-truong-nguoi-duyet.png`, `linear-quy-trinh`). Bốn trang khác (Odoo, Zoho) trả 403 hoặc 404 cho trình duyệt tự động; tôi không đổi dấu hiệu trình duyệt để lách, nên **chưa đủ năm mẫu có ảnh giao diện**; các điểm lấy từ Odoo, Zoho, Xero dưới đây là từ hiểu biết sản phẩm, chưa có ảnh kèm. Nếu cần đủ ảnh, anh chị gửi ảnh chụp hoặc cho phép đường khác.

Điều rút ra, dùng trong thiết kế:

1. Stripe (tuỳ biến hoá đơn): đánh số chỉ là ba ô, "tiền tố" và "số bắt đầu", kèm một số mẫu viết ra ngay; chân trang, ghi chú mặc định, ảnh hiệu nằm cùng một chỗ "Mẫu hoá đơn" có xem trước bên cạnh. Bài học: đầu thư, điều khoản, tiêu đề là một nhóm "nội dung kèm trên hoá đơn" và phải có xem trước.
2. GitHub (môi trường, người duyệt bắt buộc): thêm người duyệt là một ô chọn người hoặc nhóm; điều kiện nâng cao (chờ, nhánh) đặt sau. Bài học: bước thêm người duyệt chỉ hỏi "ai".
3. Linear (cấu hình quy trình): trạng thái là danh sách thẳng, mỗi dòng sửa tại chỗ. Bài học: một việc một dòng, không biểu mẫu dài.
4. Odoo (từ kiến thức sản phẩm): "Document layout" có xem trước sống khi đổi logo; số chứng từ là một chuỗi có kiểu `INV/%(year)s/` kèm số tiếp theo. Zoho Books (cũng vậy): luồng duyệt chọn người duyệt trước, điều kiện sau.
5. ERPNext: mẫu số là chuỗi `PT-.YYYY.-` và có "Cập nhật bộ đếm" riêng; Data Import có bước Xem trước rồi mới Bắt đầu, nhật ký từng dòng và tải các dòng lỗi (không có hoàn tác). erp2 đã có hoàn tác nên là hơn; việc còn thiếu là cho xem từng dòng và dòng lỗi.

## 2. Quy trình duyệt (`/settings/process/*`)

**Hiện trạng** (`hien-trang/1440settings_process_*.png`, `1440flows-*`, `1440flow-level-tall.png`, `390flowsnew.png`): bốn tab. "Quy trình" là 25 thẻ gần giống nhau (đa số "Phiên bản 1, Chỉ duyệt, 0 tham số"), bấm mở ngăn kéo có sơ đồ và nút "Quản lý" nhảy sang tab Luồng duyệt. "Luồng duyệt" có một ô chọn loại 25 mục không tìm được, rồi danh sách luồng, rồi trang sửa luồng dài. "Uỷ quyền" và "Lịch sử chạy" đều lặp lại ô chọn loại chứng từ riêng.

**Vấn đề**: hai tab đầu cùng nói về một loại chứng từ nhưng tách ra; việc chính (thêm bước duyệt) bị chôn ở tab thứ hai, qua ô chọn không tìm được; trang sửa cấp đưa 20 lựa chọn kỹ thuật cùng lúc; điều kiện chọn trường trong trăm trường không nhóm, ô giá trị là ô chữ; câu đọc lại hỏng khi thiếu giá trị.

### 2.1 Bố cục mới: hai tab "Theo loại chứng từ" và hai tab còn lại giữ nguyên

Dải tab còn **ba tab**: Theo loại chứng từ, Uỷ quyền, Lịch sử chạy. Hai tab cũ Quy trình và Luồng duyệt gộp làm một màn chính hai cột (tên route cũ giữ, đường dẫn `/process/flows?type=…` chuyển sang `/process/definitions/:type`, quyền trang không đổi).

Cột trái (1440): ô tìm "Tìm loại chứng từ" (gõ "hoá đơn mua" ra ngay, gõ tên không dấu cũng ra, dùng `search-text`), danh sách gom theo phân hệ (Kế toán, Mua hàng, Bán hàng, Kho, Tài sản), mỗi dòng có tên và một dòng phụ cho biết đang chạy ra sao bằng lời: "Duyệt ngay" (không luồng), "2 luồng, 1 chứng từ đang chờ". Dòng đang xem sáng. Cột phải là chi tiết loại đã chọn, từ trên xuống: tiêu đề, **Ai duyệt** (danh sách luồng), **Sơ đồ**, **Tham số** (chỉ hiện khi loại có tham số; hiện 0 thì ẩn cả khối), **Chứng từ đang chờ** (rút từ Lịch sử chạy, tối đa 5 dòng kèm "Xem tất cả" sang tab Lịch sử chạy đã lọc sẵn loại này).

```
Quy trình duyệt                                   [Thêm bước duyệt]
[Theo loại chứng từ] [Uỷ quyền] [Lịch sử chạy]
┌ Tìm loại chứng từ ┐ ┌ Hoá đơn mua ──────────────────────────────┐
│ KẾ TOÁN           │ │ Ai duyệt                                   │
│ Hoá đơn bán       │ │  Luồng mặc định (đang dùng)                │
│ > Hoá đơn mua     │ │  Không có bước nào: duyệt ngay.            │
│   Duyệt ngay      │ │  [Thêm bước duyệt]                         │
│ Phiếu kế toán     │ │ Sơ đồ  (như hiện nay, kéo thả phóng to)    │
│ MUA HÀNG ...      │ │ Chứng từ đang chờ (0)                      │
└───────────────────┘ └────────────────────────────────────────────┘
```

Máy tính bảng 1024 và 768: hai cột co lại, cột trái 280 px; dưới 768 thành hai màn: danh sách loại (có ô tìm, ghim ở đầu), chạm một dòng đi sang chi tiết có mũi tên quay lại (theo `navigation.md`). 390: sơ đồ nằm gập trong khối "Sơ đồ" (mở thì ngang bề rộng, kéo thả bằng ngón tay), nút "Thêm bước duyệt" cố định ở đáy.

### 2.2 Luồng "Thêm một bước duyệt cho hoá đơn mua" (ba lần bấm tới khi lưu được)

1. Cài đặt hệ thống › Quy trình duyệt. Gõ "hoá đơn mua" vào ô tìm, bấm dòng. Hoặc Ctrl+K gõ "duyệt hoá đơn mua" (thêm mục này vào bảng tìm).
2. Bấm "Thêm bước duyệt" ở khối Ai duyệt. Mở ngăn kéo bên phải "Thêm bước duyệt cho Hoá đơn mua" (không đổi trang; đây là dialog nhập liệu ngắn nên là ngăn kéo theo luật xem chi tiết) với **ba câu hỏi**:
   - **Ai duyệt?** bốn lựa chọn dạng thẻ chạm được: "Một người cụ thể" (chọn người), "Trưởng đơn vị của người lập" (kèm số "lên mấy cấp", mặc định 1 và một dòng "1 là đơn vị của chứng từ, 2 là đơn vị trên nó"), "Người giữ vai trò" (chọn vai trò), "Khác" (mở phần nâng cao để chọn nguồn đủ kiểu như đang có: phó đơn vị, theo trường của chứng từ, chuỗi trưởng đơn vị…).
   - **Khi nào cần duyệt?** hai lựa chọn: "Mọi hoá đơn mua" (mặc định) hoặc "Chỉ khi…" mở một hàng điều kiện: ô chọn trường (chia nhóm "Hay dùng": Tổng thanh toán, Nhà cung cấp, Đơn vị, Người lập, Loại tiền; bên dưới "Tất cả trường" có ô tìm), phép so ("lớn hơn", "bằng", …), giá trị. Ô giá trị theo kiểu trường: tiền thì ô số có dấu chấm nghìn và đơn vị tiền, lựa chọn thì danh sách nhãn tiếng Việt, đối tượng thì ô chọn đối tượng. Thêm điều kiện thứ hai bằng nút "Và…".
   - **Bước này tên gì?** ô tên, tự điền "Duyệt bước 1", có thể bỏ qua.
   Bên dưới là **câu đọc thành lời** cập nhật mỗi lần gõ: "Hoá đơn mua có Tổng thanh toán lớn hơn 50.000.000 ₫ cần Trưởng đơn vị của người lập duyệt." Thiếu giá trị thì câu ghi "Chưa chọn giá trị" bằng màu cảnh báo, nút Lưu mờ kèm lý do, thay cho "Đơn vị bằng ." như hôm nay.
3. Bấm "Lưu bước duyệt". Hệ thống nhắc một dòng trước khi lưu khi loại có chứng từ đang chờ: "Có 3 hoá đơn mua đang chờ duyệt, các chứng từ này giữ luồng cũ; hoá đơn mới theo luồng mới." (**điều kiện phải kiểm ở bước dựng**: câu này đúng với cách phiên bản luồng đang chạy; nếu không đúng thì sửa câu, không sửa luật). Lưu xong ngăn kéo đóng, khối Ai duyệt hiện bước mới, sơ đồ cập nhật có nhãn cấp.

Khi đã có luồng và người dùng muốn thêm bước thứ hai: nút "Thêm bước duyệt" vẫn ở đó, câu hỏi thêm một dòng "Đứng sau bước nào?". Sửa, xoá, đổi thứ tự bước: mỗi bước là một thẻ có menu ⋯ và tay kéo.

**Phần nâng cao** (đúng 20 ô hôm nay, không bỏ ô nào) nằm sau mục gập "Tuỳ chỉnh nâng cao của bước" trong cùng ngăn kéo, chia ba nhóm có tiêu đề: "Khi từ chối" (trả về ai, sau khi gửi lại), "Thêm người và chuyển việc" (hai công tắc), "Nhắc và hạn" (nhắc sau, hạn sau, khi quá hạn, khi không có ai duyệt). Mặc định gập. Nhóm duyệt nhiều người ("Nhóm 1/Nhóm 2", cách quyết "Một người/Tất cả", khi không tìm được ai) nằm trong mục "Nhiều người duyệt cùng bước". Người dùng quen sẽ có nút "Mở trình sửa đầy đủ" nhảy vào trang `flows/:flowId` hiện nay (giữ nguyên, không bỏ).

### 2.3 Luồng theo điều kiện (nút "Thêm luồng duyệt" hôm nay)

Đổi tên "Thêm luồng theo điều kiện" và chuyển xuống dưới khối Ai duyệt kèm một dòng giải thích: "Dùng khi muốn mỗi loại hoá đơn đi một luồng khác nhau (ví dụ hoá đơn trên 100 triệu thì thêm giám đốc). Luồng được xét từ trên xuống, luồng mặc định dùng khi không luồng nào khớp." Trang sửa luồng giữ nguyên, thêm thanh bên "Đọc thành lời" cố định như hiện nay.

### 2.4 Uỷ quyền, Lịch sử chạy

Giữ nguyên chức năng. Đổi: ô "Loại chứng từ" của Lịch sử chạy dùng chung ô tìm gom phân hệ ở trên (một thành phần chọn loại dùng ở ba nơi); hai công tắc "Đang duyệt", "Việc kéo theo lỗi" thành hai chip lọc có đếm ("Đang duyệt 4"); mỗi dòng có thêm tên người lập và người đang chờ duyệt (hôm nay chỉ có số chứng từ, trạng thái và "Từ 12 ngày trước"). Ngăn kéo chi tiết giữ; bảng "Các bước đã đi" cắt cột "Lúc" ở 1440 nên bỏ cột "#", gộp "Từ, Đến" thành "Từ → Đến" bằng hai nhãn trạng thái có màu riêng.

**Trạng thái**: trống ("Loại này chưa có bước duyệt, chứng từ được xác nhận ngay"), lỗi tải (thẻ lỗi có "Tải lại"), đang tải (khung xương cột trái và phải, không nhấp nháy khi đổi dòng: đổi dòng chỉ thay cột phải).

**Giữ nguyên**: engine, phiên bản luồng, sơ đồ, tham số, uỷ quyền, ngăn kéo lịch sử, quyền trang, tên route.

## 3. Đánh số chứng từ (`/settings/numbering`)

**Hiện trạng** (`1440settings_numbering.png`, `1440num-*`, `390num*`): trang hai cột, trái là 81 loại lẫn chứng từ và danh mục (đầu danh sách là 12 danh mục "Danh mục"), phải là các mẫu của loại chọn. Hộp thoại Thêm mẫu có ô gõ mẫu, nút mã, xem trước sống, "Áp dụng khi".

**Vấn đề**: đã nêu ở mục 0: không tìm được "phiếu thu"; tiêu đề lộ `paymentEntry`; điều kiện chữ máy; số tiếp theo lẫn trong thẻ; ngày kiểu 2026-12-12; ô giá trị điều kiện là ô gõ tự do; mẫu đã cấp số không cho sửa nhưng không nói cách đổi.

### 3.1 Thay đổi

- **Cột trái**: ô tìm hiểu từ đồng nghĩa ("phiếu thu", "phiếu chi" ra "Chứng từ thanh toán" kèm gợi ý "Thu tiền"); bộ chuyển hai đoạn "Chứng từ | Danh mục" (mặc định Chứng từ, nhớ lựa chọn); gom theo phân hệ; mỗi dòng ghi số mẫu đang dùng ngắn: "PT-2026-00356 …". Bỏ nhãn "Danh mục"/"Chứng từ" lặp ở từng dòng (nó thành tiêu đề đoạn).
- **Tiêu đề cột phải**: "Chứng từ thanh toán", dòng phụ "Có 4 mẫu số" thay cho mã `paymentEntry` (mã chỉ hiện trong ngăn chi tiết kỹ thuật, nút "Thông tin kỹ thuật").
- **Thẻ một mẫu số** viết theo thứ tự người đọc cần: dòng 1 tên theo điều kiện bằng lời ("Phiếu thu", "Phiếu chi", "Chuyển nội bộ", "Các trường hợp còn lại"); dòng 2 **số kế tiếp** cỡ lớn "PT-2026-00356"; dòng 3 chữ nhỏ "Mẫu PT-{năm}-{số 5 chữ số}, đặt lại mỗi năm"; huy hiệu "Đang dùng"/"Mặc định". Các mã `{YYYY}` `{#####}` chỉ hiện khi sửa.
- **Điều kiện bằng lời**: nhãn lựa chọn tiếng Việt lấy từ danh mục lựa chọn của trường ("Loại thanh toán là Thu tiền"), ô giá trị là danh sách chọn theo kiểu trường (lựa chọn, đối tượng, số), bỏ ô gõ tự do. Ô chọn trường có nhóm "Hay dùng" và ô tìm như ở mục 2.2; sửa luôn khoá thô trong danh sách (nhãn trống rơi ra `accounting.dimension.fields.cell…`: dùng tên trường làm nhãn dự phòng, không bao giờ in khoá).
- **Ngày** viết `12/12/2026`.

### 3.2 Luồng "Đổi mẫu số của phiếu thu"

1. Tìm "phiếu thu", bấm "Chứng từ thanh toán"; thẻ "Phiếu thu" có số kế tiếp và nút **"Đổi mẫu số"** (và ⋯ với "Sửa số kế tiếp", "Tạm ngừng", cái đang có).
2. Bấm "Đổi mẫu số": hộp thoại một cột. Dòng đầu nhắc: "Mẫu hiện tại PT-2026-00356 đã cấp 355 số. Số đã cấp giữ nguyên; từ khi đổi, số mới theo mẫu mới." Ô "Mẫu mới" với các nút mã (giữ), xem trước ngay "Số đầu tiên sẽ là: PT26-00001", ô "Đặt lại về 1" (Theo năm, Theo tháng, Không bao giờ) đi kèm một câu thí dụ ("Sang năm 2027 sẽ bắt đầu lại PT27-00001"), ô "Bắt đầu từ số" mặc định 1, và điều kiện giữ nguyên của mẫu cũ (hiện bằng lời, chỉ sửa khi bấm).
3. Cảnh báo ngay trong hộp thoại, không chờ Lưu: nếu tiền tố mới trùng hoặc bị tiền tố của mẫu khác bao (luật ở `numbering.md`), hiện câu "Tiền tố PT trùng đầu mẫu PT- đang dùng. Chọn tiền tố khác, hoặc ngừng mẫu cũ trước." kèm nút "Ngừng mẫu cũ và dùng mẫu mới" chỉ khi server cho phép (**kiểm ở bước dựng**: luật tiền tố có tính cả mẫu đã ngừng không; nếu có, nút này không hiện và câu hướng dẫn nói thẳng điều đó).
4. "Lưu": thẻ cũ chuyển thành "Đã thay" (giữ lại để tra, không xoá được theo luật), thẻ mới đứng ngay trên đó với số kế tiếp. Có thể "Hoàn tác" trong 10 giây bằng cách ngừng thẻ mới (nếu chưa cấp số nào).

Đổi mẫu số **không** thêm tính năng mới của máy chủ; nó gộp hai việc đang có (thêm mẫu, ngừng mẫu) thành một bước hỏi đúng thứ cần hỏi. Phần "Ngừng mẫu cũ cùng lúc" chỉ làm nếu hai thao tác hiện có trong cùng một giao dịch hoặc làm tuần tự an toàn; nếu không thì bỏ phần đó, giữ phần còn lại.

Hộp thoại "Thêm mẫu" (loại mới hoặc điều kiện mới) dùng cùng thành phần này, không có dòng "Mẫu hiện tại".

Máy tính bảng, điện thoại: hai màn như mục 2.1; thẻ mẫu số một cột, nút "Đổi mẫu số" dưới số kế tiếp; hộp thoại thành tờ trượt chiếm cả màn dưới 640 px, nút Lưu cố định ở đáy.

**Trạng thái**: loại chưa có mẫu riêng ("Đang dùng mẫu mặc định TT-…, thêm mẫu để đánh số theo điều kiện"); "Lịch sử đánh số" giữ nguyên ở nút đầu trang.

**Giữ nguyên**: luật mẫu, điều kiện tối đa 10, bộ đếm, nhập số tay, sắp thứ tự bằng tay kéo, khoá mẫu đã cấp số, nhật ký, quyền.

## 4. Dải In ấn

### 4.1 Gộp lại cho gọn (đề xuất để duyệt)

Sáu tab đổi thành **bốn**: **Mẫu in | Phần kèm theo | Thẻ dữ liệu | Nhật ký**.

- **Phần kèm theo** là một tab gồm ba góc nhìn đổi bằng bộ chuyển ngang: Đầu thư, Điều khoản, Tiêu đề in. Lý do: ba danh mục này nhỏ (vài dòng), cùng một việc "thứ in kèm trên hoá đơn" (đầu thư và tiêu đề chỉ hoá đơn bán và mua đọc, kiểm trong `invoice-print.ts`; điều khoản còn điền vào ô "điều khoản" của hoá đơn), cùng được chọn ở hai nơi (hoá đơn khi lập, Công ty làm mặc định). Mỗi góc nhìn **vẫn là chính danh mục hiện có** với lọc, bộ lọc đã lưu, xuất Excel, cài đặt cột, ngăn kéo thêm sửa, quyền trang riêng, đường dẫn cũ (`/accounting/letter-heads`, `/terms-and-conditions`, `/print-headings`). Chỉ đổi cách đặt tab: dải chung cho phép một tab chứa nhóm route; góc nhìn nào người xem không có quyền thì không hiện, còn một thì không hiện bộ chuyển. Tôi **không đề xuất** gộp thành một bảng một danh mục vì ba loại có trường khác hẳn (đầu thư có ảnh, điều khoản có mẫu chữ và cờ Bán/Mua, tiêu đề chỉ có tên); gộp dữ liệu là đổi lược đồ, bỏ qua.
- Bỏ tab "Thẻ dữ liệu" khỏi dải? Không: giữ làm tab nhưng thêm lối vào từ nơi người ta cần nó, chữ "Xem thẻ dữ liệu của loại này" trong hộp tải mẫu mới và ngăn kéo mẫu (mở ngăn bên cạnh đã lọc loại), vì thẻ chỉ có nghĩa khi đang viết mẫu.
- Tiêu đề trang theo tab ("Thẻ dữ liệu", "Nhật ký in ấn") với biểu tượng riêng, sửa lỗi cùng tiêu đề "Mẫu in".

### 4.2 Mẫu in (`/settings/print/templates`)

**Đổi**: thêm ô tìm và hai chip lọc "Loại: Tất cả | Mẫu riêng | Mẫu chuẩn" (đếm trong chip), lọc theo phân hệ. Hàng 40 mẫu chuẩn được mặc định xếp sau mẫu riêng. Cột "Tên mẫu" bỏ dòng mô tả lặp ("Bản in chuẩn của Tài sản cố định: …") ở mẫu chuẩn (chỉ giữ cho mẫu có mô tả riêng); tên bỏ chữ "(mẫu in chuẩn)" vì đã có huy hiệu. Huy hiệu "Mặc định" (xanh) và đổi "Có sẵn" thành "Mẫu chuẩn"; mẫu đã tải lên là "Mẫu riêng"; mẫu chuẩn đã bị sửa đúng như `print.md` là "Đã sửa". Đúng luật mã trạng thái, mỗi nhãn một màu riêng. Giữ cài đặt cột, đổi trang; trên điện thoại thành thẻ (hôm nay bảng cuộn ngang cắt cột, trong khi Excel đã là thẻ).

**Luồng "Tải mẫu Word riêng và in thử"**:
1. Bấm "Tải mẫu mới". Hộp thoại bước một: "Mẫu này in cho gì?" ô chọn có tìm (43 mục, gom phân hệ).
2. Ngay khi chọn loại, hiện khối "Chưa có tệp Word? **Tải mẫu gốc của Hoá đơn mua** về, sửa rồi tải lên" (nút thật, sửa lỗi hôm nay dặn mà không có nút) và liên kết "Xem thẻ dữ liệu dùng được".
3. Chọn tệp (kéo thả hoặc chọn). Tên mẫu tự điền từ tên tệp. "Dùng khi" mặc định "Mọi chứng từ của loại này". Bấm "Tải lên".
4. Hệ thống kiểm (định dạng, 5 MB, thẻ lạ…). Nếu lỗi: thẻ đỏ ngay trong hộp thoại, mỗi lỗi một dòng bằng lời thường và có dòng "Thẻ {d.sdt} không có. Gợi ý: {d.company.phone}" kèm nút xem thẻ (hôm nay `TAG_UNKNOWN` chỉ có mã). Nếu được: hộp thoại đổi sang "Đã lưu mẫu. [Thử in ngay] [Đóng]".
5. "Thử in ngay" mở Xem trước: danh sách chứng từ thật có ô tìm, mỗi dòng "Số, ngày, đối tượng, tổng tiền", dòng đầu tự chọn là chứng từ mới nhất; chọn thì hiện bản in (PdfPages như hiện nay). Hộp có nút "Tải Word", "Tải PDF", "In" như đang có. Không thể đặt mẫu thử làm mặc định từ đây: nút "Đặt làm mặc định" nằm ở ngăn kéo.

**Ngăn kéo mẫu**: giữ khối, đổi tên nút cho khỏi lẫn: "Xem trước", "Tải mẫu về" (thay "Tải mẫu gốc"), "Tải bản mới lên" (thay "Tải bản sửa đổi"); bảng các bản có "Tải về" và "Dùng bản này". Ghi chú bản bằng tiếng Anh do hệ thống ghi ("Updated to the file of the new release") được dịch khi hiện: "Cập nhật theo tệp của bản phát hành mới". Công tắc "Đang bật" có chữ lý do khi khoá được viết trước, không để dưới công tắc.

**Ràng buộc**: không đề xuất chèn ảnh từ dữ liệu vào mẫu Word. Mẫu riêng nào cần logo thì kế toán dán sẵn ảnh trong tệp Word; hộp thoại ghi đúng một câu đó ở bước chọn tệp.

### 4.3 Đầu thư, Điều khoản, Tiêu đề in (tab "Phần kèm theo")

Đầu trang tab có một dòng nói công dụng: "Hoá đơn bán và hoá đơn mua dùng ba thứ này khi in. Chọn khi lập hoá đơn; đặt mặc định ở trang Công ty." với liên kết "Đặt mặc định ở Công ty".

**Luồng "Đặt đầu thư có logo"**:
1. Tab Phần kèm theo › Đầu thư › "Thêm đầu thư".
2. Ngăn kéo hai cột (form trái, **xem trước bên phải**): Tên; "Dùng cho" Chứng từ hoặc Báo cáo; "Phần đầu": một ảnh hoặc chữ (đổi "HTML" thành "Chữ có định dạng" và giữ khung soạn thô đang có sau mục "Chỉnh bằng HTML" cho người dùng quen); "Chọn ảnh" với nhắc "PNG, JPG hoặc GIF, tối đa 300 KB"; "Căn": Trái, Giữa, Phải; chiều rộng, cao có đơn vị (px) và gợi ý "Để trống: tự theo ảnh". Bên phải là trang A4 thu nhỏ vẽ đầu thư ở đỉnh, chân thư ở đáy, trộn tên và địa chỉ công ty đã có. Công tắc "Dùng làm đầu thư mặc định".
3. "Thêm đầu thư". Thông báo "Đã lưu. Chọn nó làm mặc định cho hoá đơn ở trang Công ty" khi chưa là mặc định, với nút nhảy tới đúng nhóm "Bản in" ở Công ty.
4. Nút "Xem thử trên hoá đơn" mở Xem trước của một hoá đơn thật dùng đầu thư này. **Việc cần kiểm trước khi hứa**: ảnh đầu thư hiện lên được trên bản in Word chưa (mục 0). Nếu kiểm ra không lên được, màn phải nói thẳng ở chỗ chọn ảnh, "Ảnh chỉ hiện ở bản in PDF của báo cáo", và không hiện nút xem thử trên hoá đơn; thiết kế khung vẫn dùng được cho phần chữ và cho báo cáo.

Điều khoản: giữ danh sách và biểu mẫu hiện có; thêm xem trước câu điều khoản khi điền `{{tên_ô}}`. Tiêu đề in: danh sách một cột tên, thêm cột "Dùng ở bao nhiêu hoá đơn" (nếu máy chủ trả được; nếu không, bỏ cột). Cả hai đã dùng khung danh mục chuẩn nên hưởng luôn các sửa ở mục 4.4.

### 4.4 Thẻ dữ liệu và Nhật ký (in ấn)

Thẻ dữ liệu: ô chọn loại có tìm, bảng "Thẻ, Ý nghĩa, Ví dụ" giữ; thêm nút chép thẻ ở từng dòng, nhóm theo "Công ty, Chứng từ, Dòng hàng, Đầu thư và điều khoản"; cột "Ý nghĩa" hôm nay ghi "Văn bản" cho gần hết nên đổi nhãn kiểu dữ liệu thành "Chữ", "Số", "Ngày", "Có/Không", và dòng ví dụ giữ. Nhật ký in ấn: giữ bảng, thêm ô tìm theo tên mẫu và lọc theo việc đã làm (Tải mẫu mới, Sửa, Xoá, Đổi mặc định, In); hiện 20 dòng mỗi trang có phân trang (hôm nay chạy dài).

## 5. Nhập và xuất Excel, Giới hạn Excel (dải Nhật ký)

**Hiện trạng** (`1440settings_excel*.png`, `1440excel-drawer.png`, `1440excel-import1.png`, `390excel*.png`).

### 5.1 Gộp "Giới hạn Excel" vào cùng màn

Tab riêng chỉ để một ô "Số dòng tối đa mỗi lần nhập" (5000) và một dòng "Tệp được lưu 7 ngày" là quá ít để chiếm tab; tiêu đề trang cũng sai. Đề xuất: dải Nhật ký còn **ba tab** (Hoạt động, Nhập và xuất Excel, Thời hạn lưu). Giới hạn Excel thành nút "Giới hạn nhập" (biểu tượng bánh răng) ở đầu tab Nhập và xuất Excel mở một hộp thoại nhỏ: ô số, câu "Từ 1 đến 50.000, mặc định 5.000", câu "Tệp lưu 7 ngày, sau đó xoá khỏi máy chủ nhưng dòng nhật ký còn", nút Lưu chỉ sáng khi đã sửa. Quyền `erp.excel › update` quyết định nút có hiện không. Đường dẫn `/settings/excel/settings` vẫn mở được và mở thẳng hộp thoại. Nếu anh chị muốn giữ tab thì vẫn được, nhưng khi đó phải sửa tiêu đề thành "Giới hạn nhập Excel" và thêm cột đang dùng; tôi đề xuất bỏ tab.

### 5.2 Danh sách các lần xuất, nhập

Bảng giữ, thêm: cột "Loại" (Xuất / Nhập / Hoàn tác, chip có màu riêng) tách khỏi cột tên chứng từ; tên cột "Nội dung" thành "Chứng từ hoặc danh mục"; lọc theo Loại, Trạng thái, Người làm, Khoảng ngày (bộ lọc chung); ô tìm theo tên chứng từ. Dòng của nhập ghi bằng lời: "Thêm 1, sửa 0, bỏ qua 14" (thay "không nhập 14" mơ hồ), kèm chấm màu: có dòng bị bỏ thì chip "Có 14 dòng bị bỏ" màu cam. Menu ⋯ của dòng có "Xem lần nhập" (đổi tên "Chi tiết"), "Tải tệp đã nhập" (nếu còn), "Tải các dòng lỗi" (nếu có), "Hoàn tác lần nhập" (nếu còn quyền và chưa hoàn tác). Điện thoại: thẻ như hiện nay, giữ.

### 5.3 Luồng "Xem lại một lần nhập và hoàn tác"

1. Nhật ký › Nhập và xuất Excel, lọc "Loại: Nhập" hoặc bấm vào dòng "Khách hàng Lần nhập #9".
2. Ngăn kéo bên phải mở, ba khối từ trên xuống:
   - **Kết quả**: thẻ số lớn "Thêm 1", "Sửa 0", "Bỏ qua 14", tệp, người làm, bắt đầu và kết thúc (giờ theo `dd/MM/yyyy`).
   - **Các dòng**: bảng "Dòng trong tệp, Việc đã làm (Thêm, Sửa, Bỏ qua), Chi tiết", có lọc "Chỉ dòng bị bỏ". Dòng bị bỏ ghi lý do bằng lời ("Dòng 7: thiếu mã khách hàng"). Nút "Tải các dòng lỗi (.xlsx)" ở đầu khối. Hôm nay ngăn kéo ghi "0 bản ghi" dù đã thêm 1; điều này phải tìm hiểu nguyên nhân ở bước dựng (dữ liệu cũ hay lỗi hiển thị) và sửa gốc, không che bằng chữ.
   - **Hoàn tác**: một khối có viền màu nhấn cuối ngăn kéo: tiêu đề "Hoàn tác lần nhập này", mô tả đúng theo `import-export.md`: "Khách hàng thêm mới sẽ bị tắt, chứng từ nháp thêm mới sẽ bị xoá, bản ghi đã sửa được trả về giá trị cũ. Bản ghi nào đã được sửa tay sau đó thì bỏ qua và ghi lý do. Chỉ làm được một lần." Nút "Hoàn tác lần nhập" mở hộp xác nhận nêu số cụ thể ("1 bản ghi thêm mới sẽ bị tắt, 0 bản ghi sẽ trả giá trị cũ"), nút xác nhận cùng tên việc, không phải "OK". Đang chạy: thanh tiến độ dùng realtime hiện có; xong: ngăn kéo cập nhật trạng thái "Đã hoàn tác" và liệt kê "Bỏ qua 2: đã sửa sau khi nhập" từ `undoReason`.
3. Không tạo nút, luồng mới của máy chủ: chỉ hiển thị cái đã có (`excelImportRecords`, `undoReason`, tệp lỗi nếu có). Nếu một thứ ở trên máy chủ chưa lưu (ví dụ tệp lỗi của nhập đã xong) thì bỏ phần đó khỏi thiết kế dựng và báo lại.

### 5.4 Trang nhập ba bước (`/excel/import/:type`)

Giữ ba bước Chọn tệp, Xem trước, Nhập. Đổi chữ cho hết kiểu kỹ thuật: "Luật nhập" thành "Cần biết trước khi nhập"; nút "Tải tệp mẫu" nổi lên ở vị trí số một khi người dùng chưa chọn tệp (nó đang nằm dưới). Giữ nguyên ô giới hạn dòng và thông báo khi nhập lớn.

## 6. Trang Công ty, nhóm "Cách hiện số" (`/settings/accounting/company`)

**Hiện trạng** (`1440congty-tall.png`): bốn nhóm "Thông tin chung", "Liên hệ", "Bản in" (Biểu trưng công ty, Đầu thư mặc định, Đầu thư mặc định báo cáo), "Cách hiện số" (cách làm tròn, cách hiện số, dùng định dạng số của từng loại tiền, số chữ số thập phân của tiền và của số thường).

**Vấn đề**: nhóm "Cách hiện số" nói bằng ký hiệu (`#,###.##`) mà không cho xem kết quả; ba ô cuối đan chéo nhau ("Dùng định dạng số của từng loại tiền" bật thì ô số chữ số thập phân của tiền có hiệu lực thế nào, người đọc phải tự suy). Chữ "Cách hiện số" xuất hiện hai lần (nhóm và ô trong nhóm). Phần Bản in tách khỏi tab Đầu thư mà không có liên kết. Trang không rõ khi nào lưu.

**Thiết kế mới**:
- Nhóm "Cách hiện số" thêm **khung xem thử** ở đầu nhóm: một dòng dùng ba ví dụ thật theo cài đặt hiện tại, cập nhật ngay khi đổi bất kỳ ô nào: "Số tiền: 1.234.567 ₫ ; Số tiền ngoại tệ: 1.234,57 USD ; Số lượng: 1.234,568 ; Làm tròn 2,5 → 2". Ô "Cách hiện số" đổi tên "Kiểu viết số" và đưa danh sách chọn kèm ví dụ ngay trong ô ("1.234.567,89 (dấu chấm nghìn, dấu phẩy thập phân)"), thay cho ký hiệu.
- Ba ô số chữ số gom làm một khối "Số chữ số thập phân" có ba hàng ngắn: Tiền (VND không có số lẻ), Tiền ngoại tệ, Số thường; mỗi hàng ô chọn "Theo kiểu viết số" hoặc 0 tới 6, và công tắc "Dùng định dạng riêng của từng loại tiền" đứng đầu khối với câu "Bật: VND không có số lẻ, USD hai số lẻ. Tắt: mọi tiền cùng số chữ số bên dưới." (giữ cả bốn lựa chọn cũ, chỉ đổi tổ chức).
- "Cách làm tròn" giữ nút chọn hai chế độ (đã có thí dụ trong từng lựa chọn, tốt) và thêm dòng "Áp dụng cho hoá đơn và phiếu thanh toán", không đổi nghĩa.
- Nhóm "Bản in": đặt tên "Biểu trưng và đầu thư", mỗi ô Đầu thư có nút nhỏ "Quản lý đầu thư" tới tab Phần kèm theo; hiện tên đầu thư đang chọn kèm thu nhỏ.
- Lưu: thanh cố định dưới đáy "Có thay đổi chưa lưu, Huỷ, Lưu" như trang sửa luồng; không tự lưu từng ô nếu cách đó không có từ trước (**kiểm ở bước dựng cách lưu hiện hành rồi giữ**; mục này chỉ sửa chỗ giao diện nói rõ khi nào lưu).
- Giữ: quyền `general`, trang cũ cho người chỉ có quyền `general`, mọi ô và khoá.

Máy tính bảng và điện thoại: nhóm xếp một cột như hiện nay, khung xem thử dính trên đầu nhóm khi cuộn.

## 7. Chữ, màu, hành vi chung

- Mọi chữ trong mục mới ở `client/locales/*.ts` ba ngôn ngữ; giữ nguyên tiếng Anh các từ trong luật ("Skill", "API key", "token"…). Thuật ngữ khó có nghĩa ngắn kèm theo (ví dụ "Tiền tố: phần chữ đứng đầu số, như PT-").
- Không "·" ngăn thông tin, thẻ không viền một bên, không nút hình viên thuốc, bảng có đường kẻ dọc mảnh, mỗi trạng thái một màu tươi riêng theo `table.md` mục 4. Chip lọc dùng nút chữ nhật bo góc nhỏ như các chip lọc hiện có.
- Mỗi lần đổi dòng trong cột trái, đổi tab, gõ điều kiện: dưới 100 ms, không nhấp nháy (chỉ thay vùng phải, giữ khung).
- Kiểm 1440, 1024, 768, 390 có chạm; tôi đã đo ở 1440 và 390: không trang nào tràn ngang (`scrollWidth` bằng `innerWidth`), nhưng bảng Mẫu in cắt cột trên 390.

## 8. Việc cần kiểm ở bước dựng (không phải quyết định thiết kế)

1. Ảnh đầu thư có lên bản in Word của hoá đơn không (không có test; kết luận quyết định mục 4.3 bước 4).
2. Luật tiền tố của đánh số có tính mẫu đã ngừng không (quyết định mục 3.2 bước 3).
3. Khi sửa luồng duyệt, chứng từ đang chờ có giữ luồng cũ không (câu nhắc ở 2.2 bước 3).
4. Nguyên nhân ngăn kéo lần nhập ghi "0 bản ghi" trong khi kết quả "thêm 1".
5. Máy chủ có lưu tệp lỗi của lần nhập hay không (quyết định nút "Tải các dòng lỗi").
6. Cách lưu hiện hành của trang Công ty.

## 9. Giữ nguyên toàn bộ

Tên route và id trang, quyền trang, đường dẫn cũ, engine duyệt và phiên bản luồng, thẻ trên sơ đồ, uỷ quyền, luật đánh số và khoá mẫu đã cấp số, carbone 3.2.3 và LibreOffice, mẫu chuẩn và băm `seedHash`, ba danh mục Đầu thư Điều khoản Tiêu đề in (dữ liệu, quyền, xuất Excel, bộ lọc đã lưu), hoàn tác nhập một lần, mọi cài đặt cột và kéo rộng cột của các bảng.

## 10. Điều chỉnh đã duyệt và kết quả dựng (2026-12-12)

Chủ duyệt thiết kế với ba chỉnh, đã theo: (1) không có mục gập: phần nâng cao của bước duyệt và "Nhiều người duyệt cùng bước" hiện sẵn dưới các nhóm có tiêu đề, cấp duyệt trong trình sửa luồng luôn mở, ở 390 sơ đồ hiện thẳng; (2) bỏ tab "Phần kèm theo", giữ Đầu thư, Điều khoản, Tiêu đề in là ba tab riêng của dải In ấn, mỗi tab có tiêu đề đúng; (3) ảnh đầu thư lên bản in Word của hoá đơn: đã kiểm bằng `pdfimages` và nhìn trực tiếp, trước đó Carbone để ảnh 1 điểm, nay `server/print/pictures.ts` đặt ảnh thật. "0 bản ghi" của ngăn Excel là lỗi (tham số `v` bị từ chối 400), đã sửa.

Làm nốt (2026-12-12, lượt hai): nút "Thêm bước duyệt" ghim ở đáy màn dưới 768 px (nút trong khối Ai duyệt ẩn ở bề rộng đó); ô giá trị của điều kiện có số có dấu chấm ngăn nghìn khi gõ (`grouped-number.ts`, giữ vị trí con trỏ, giá trị lưu vẫn là số); ô chọn trường điều kiện có ô tìm (không dấu cũng ra) và nhóm "Hay dùng" ở trên; cột trái ghi "n luồng, m chứng từ chờ" (`GET /api/process/types` trả thêm `flowCount` là số luồng đang bật và `waitingCount` là số chứng từ có lần duyệt đang chạy, hai truy vấn gom nhóm cho mọi loại; số chờ đếm trên mọi chứng từ, không theo phạm vi xem của người gọi, vì đây là trang cài đặt cần quyền đọc quy trình); Đầu thư có trang A4 thu nhỏ xem trước sống (ảnh, căn, rộng, cao, HTML trong khung `sandbox`) và Điều khoản có câu xem trước điền từ một hoá đơn mẫu, cả hai ở ngăn thêm và ngăn xem; ô chọn chứng từ của "Xem trước" và "Thử in ngay" ghi ngày và đối tượng dưới số; Thẻ dữ liệu có ô chọn loại gõ tìm được, nhóm Công ty, Chứng từ, Dòng hàng, Đầu thư và điều khoản, nhãn "Chữ", "Có/Không"; Nhật ký in ấn có ô tìm theo tên mẫu, năm chip lọc việc đã làm và 20 dòng mỗi trang. Ghi chú: chọn "Chỉ khi…" khi danh sách trường chưa tải xong thì dòng điều kiện được thêm ngay khi trường về (một lần mỗi lần chọn).

Đã kiểm trước đó: câu "đang chờ giữ luồng cũ" đúng (`approval.md`: phiên bản luồng đã lưu, run đang mở giữ phiên bản của nó).

Còn lại: các đổi tên trong ngăn kéo một mẫu in (Tải mẫu gốc, Có sẵn, dịch ghi chú bản tiếng Anh) và nhãn chiều rộng, cao của đầu thư chưa ghi đơn vị px chưa làm vì ngoài danh mục lượt này; luật tiền tố của đánh số vẫn tính cả mẫu đã ngừng nên "Đổi mẫu số" yêu cầu tiền tố khác.
