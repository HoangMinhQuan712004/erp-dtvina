# Kế toán

Trạng thái: **bản thiết kế, chưa làm.** Chủ dự án ra lệnh ngày 2026-11-27: "xây kế toán cho erp2 như erpnext", "bám
theo erpnext". Vì vậy mọi chỗ ERPNext đã có cách làm thì erp2 làm theo đúng cách đó. Tài liệu này không đặt lại các câu
hỏi ERPNext đã trả lời. Chỉ những phần Việt Nam bắt buộc mà ERPNext không có mới được thêm, gom ở
[mục 12](#12-phần-việt-nam-erpnext-không-có). Cách ERPNext làm, kèm số liệu demo, nằm ở
[báo cáo kế toán](../research/erpnext-ke-toan.md). Code chỉ bắt đầu khi chủ dự án nói "làm đi".

Đã chốt (chủ dự án, 2026-11-27): làm Kế toán trước, Kho sau. Trong lúc chưa có Kho, hoá đơn bán không có giá vốn.

erp2 chưa có loại chứng từ thật nào. Khung chứng từ (số, quy trình duyệt, phạm vi dữ liệu, nhật ký) đã build, nhưng mới
chạy trên chứng từ giả trong test. Các chứng từ kế toán dưới đây là **những loại chứng từ thật đầu tiên** của app.

Tên trong ngoặc là tên tương ứng trong ERPNext, để đối chiếu.

---

## 1. Phạm vi

- **Một công ty**, tiền hạch toán VND. Nhiều công ty và hợp nhất báo cáo để sau.
- **Hệ thống tài khoản:** theo Thông tư 99/2025, như demo ERPNext đang dùng.
- **Có:** đủ các phần kế toán trong báo cáo, chia ba giai đoạn ở [mục 13](#13-giai-đoạn).
- **Không làm:** bán lẻ tại quầy (POS), cổng thanh toán, thuế khấu trừ tại nguồn kiểu Ấn Độ, cổ đông, giao dịch liên
  công ty.
- **Ngoài phạm vi:** hoá đơn điện tử. ERPNext không có, nên đây là một thiết kế riêng về sau.

---

## 2. Khai báo nền

### 2.1 Hệ thống tài khoản (Account)

Danh mục **Tài khoản** dạng cây. Mỗi tài khoản có các ô:

- số hiệu, tên, tài khoản cha;
- tổng hợp hay chi tiết: chỉ tài khoản chi tiết nhận bút toán;
- **gốc:** Tài sản, Nợ phải trả, Vốn chủ sở hữu, Doanh thu, Chi phí. Con thừa hưởng của cha, không sửa;
- **báo cáo:** báo cáo tình hình tài chính hay báo cáo kết quả kinh doanh, suy ra từ gốc;
- **công dụng (`account_type`):** cho máy biết tài khoản dùng làm gì. Dùng đúng danh sách của ERPNext;
- tiền tệ;
- đóng băng;
- số dư phải ở bên Nợ hay Có;
- ngừng dùng;
- nhóm báo cáo (`account_category`): dùng cho khuôn báo cáo tài chính.

Luật đổi, gộp, xoá theo ERPNext:

- tài khoản đã có bút toán, kể cả bút toán đã huỷ, thì không xoá được;
- đã có bút toán thì không đổi báo cáo, tiền tệ, tổng hợp hay chi tiết;
- gộp hai tài khoản phải cùng gốc, cùng tiền tệ, cùng công dụng;
- đổi số hiệu và tên thì được.

Một tài khoản đang là mặc định của công ty thì không tắt được.

**Nạp hệ thống tài khoản.** Cài đặt kế toán có công cụ nạp hệ thống tài khoản Thông tư 99/2025 đi kèm app, hoặc nhập từ
tệp CSV hay Excel. Như ERPNext, công cụ chỉ chạy khi chưa có bút toán nào. Tệp phải có đủ năm gốc và các công dụng bắt
buộc: phải thu, phải trả, tiền mặt, tiền gửi, kho, giá vốn, chênh lệch kho, tài sản cố định, khấu hao.

**Khung danh mục thêm kiểu cây:** ô cha, không cho vòng lặp, xem dạng cây, lọc "cả cấp dưới". Tài khoản và Bộ phận dùng
kiểu này.

### 2.2 Công ty và cài đặt kế toán (Company, Accounts Settings)

Thông tin công ty đã có một chỗ trong cài đặt. Kế toán thêm vào đó các phần sau.

- **Tài khoản mặc định**, đúng bộ của ERPNext:
  - phải thu, phải trả, tiền mặt, tiền gửi;
  - doanh thu, chi phí, chiết khấu, xoá nợ, phí ngân hàng;
  - lãi lỗ tỷ giá, chênh lệch tỷ giá chưa thực hiện;
  - làm tròn kèm bộ phận làm tròn, làm tròn cho bút toán đầu kỳ;
  - doanh thu chưa thực hiện, chi phí trả trước;
  - tài khoản tạm ứng riêng cho người mua trả tiền trước và trả trước cho người bán;
  - nhóm tài sản cố định, nhóm kho;
  - bộ phận mặc định.

  Sau khi nạp hệ thống tài khoản, máy điền sẵn theo công dụng. Những ô ERPNext dò theo tên tiếng Anh thì erp2 dò theo
  số hiệu. Đây là chỗ khác duy nhất, vì tên tài khoản là tiếng Việt.

- **Cờ kế toán** của ERPNext. Mặc định để đúng như ERPNext:
  - kế toán kho liên tục: bật, dùng khi có Kho;
  - ghi tiền trả trước vào tài khoản riêng: tắt;
  - tự đánh giá lại tỷ giá: tắt.
- **Khoá sổ:** ngày khoá sổ và vai trò được ghi vào kỳ đã khoá (mục 5).
- **Cài đặt kế toán chung:** các tuỳ chọn có tác dụng thật của ERPNext, giá trị mặc định như ERPNext. Ví dụ: sổ bất biến
  tắt; tự gỡ liên kết thanh toán khi huỷ hoá đơn bật; kiểm trùng số hoá đơn nhà cung cấp tắt; gộp dòng cùng tài khoản
  trên phiếu kế toán tắt; vai trò kiểm soát tín dụng; khoảng tuổi nợ mặc định 30, 60, 90, 120; phân bổ nhiều kỳ theo
  ngày. Danh sách đủ ở báo cáo mục 9 và 10.

Mọi thay đổi ghi nhật ký hệ thống. Quyền: mục cài đặt `accounting.settings`, thao tác `read` và `update`.

### 2.3 Năm tài chính (Fiscal Year)

Năm có ngày đầu, ngày cuối, và cờ năm ngắn. Năm không được trùng nhau. Ngày hạch toán nằm ngoài mọi năm thì không ghi sổ
được. Lịch chạy định kỳ tự tạo năm kế tiếp 3 ngày trước khi hết năm.

### 2.4 Bộ phận, phân bổ, chiều kế toán, sổ tài chính

- **Bộ phận (Cost Center):** danh mục cây. Chỉ bộ phận chi tiết nhận bút toán. **Dòng sổ trên tài khoản doanh thu và chi
  phí bắt buộc có bộ phận**, thiếu thì lấy bộ phận mặc định của công ty.
- **Phân bổ bộ phận (Cost Center Allocation):** khai một bộ phận chính, tỷ lệ chia sang các bộ phận khác (tổng 100 %),
  ngày hiệu lực. Khi ghi sổ, dòng mang bộ phận chính tự tách theo tỷ lệ.
- **Chiều kế toán (Accounting Dimension):** chọn một danh mục làm chiều. Máy thêm cột chiều vào chứng từ và sổ. Chiều có
  thể bắt buộc trên tài khoản doanh thu, chi phí, trên tài khoản bảng cân đối, hoặc theo từng tài khoản. Có tuỳ chọn tự
  sinh bút toán cân đối theo chiều.

  Khác ERPNext ở chỗ thêm cột: ERPNext thêm cột lúc chạy. Ở erp2 mỗi thay đổi bảng phải đi bằng migration, nên sổ cái,
  sổ công nợ và các chứng từ kế toán có sẵn **năm cột chiều để trống**. Khai một chiều là gán nó vào một cột trống.

- **Sổ tài chính (Finance Book):** nhãn trên dòng sổ, dùng cho khấu hao nhiều sổ.

### 2.5 Đối tượng

- **Khách hàng** đã có. Thêm các ô theo ERPNext:
  - tài khoản phải thu riêng;
  - mẫu điều khoản thanh toán;
  - nhóm thuế;
  - đóng băng.

  Hạn mức công nợ đã có giờ được dùng thật (mục 4.5). Hạn mức theo nhóm khách cũng được, như ERPNext. Ô "số ngày được nợ"
  được migration chuyển thành mẫu điều khoản "Công nợ N ngày", rồi bỏ ô cũ. ERPNext dùng mẫu điều khoản trên khách.

- **Nhà cung cấp, Nhóm nhà cung cấp:** danh mục mới, cùng các ô tương ứng phía mua, cộng chặn theo hoá đơn, thanh toán
  hay cả hai. Hai danh mục này nằm trong phân hệ mới **Mua hàng**, như ERPNext.
- **Nhân viên** làm đối tượng (tạm ứng 141, phải trả 334): giai đoạn 3.

### 2.6 Tài khoản trên mặt hàng (Item Defaults)

Mặt hàng và Nhóm hàng thêm: tài khoản doanh thu, tài khoản chi phí, bộ phận mặc định, tài khoản phân bổ nhiều kỳ, thuế
theo mặt hàng. Thứ tự tìm theo ERPNext: mặt hàng, nhóm hàng, công ty.

### 2.7 Điều khoản thanh toán (Payment Term, Payment Terms Template)

Theo ERPNext. **Điều khoản** gồm:

- tỷ lệ của hoá đơn;
- cách tính hạn: số ngày sau ngày hoá đơn, số ngày sau cuối tháng, hoặc số tháng sau cuối tháng;
- hình thức thanh toán;
- chiết khấu trả sớm.

**Mẫu điều khoản** gồm nhiều điều khoản. **Lịch thanh toán** trên hoá đơn có mỗi đợt một dòng: hạn, số tiền, đã trả, còn
lại, chiết khấu.

### 2.8 Tiền, ngân hàng, hình thức thanh toán

- **Ngân hàng, Tài khoản ngân hàng (Bank, Bank Account):** tài khoản ngân hàng của công ty nối một tài khoản sổ cái. Tài
  khoản ngân hàng của đối tượng cũng khai được.
- **Hình thức thanh toán (Mode of Payment):** tiền mặt, ngân hàng hay chung, kèm tài khoản mặc định.

### 2.9 Thuế

Theo ERPNext ([báo cáo mục 12](../research/erpnext-ke-toan.md#12-thuế)):

- **Mẫu thuế bán và mẫu thuế mua.** Mỗi dòng thuế có năm cách tính: số cố định, trên tổng thuần, trên thuế của dòng
  trước, trên tổng đến dòng trước, theo số lượng. Dòng có thể "đã gồm trong giá". Thuế mua thêm cộng hay trừ, và nhóm
  (Tổng / Giá trị kho / Giá trị kho và Tổng).
- **Thuế theo mặt hàng (Item Tax Template):** ghi đè thuế suất theo mặt hàng hay nhóm hàng, có ngày hiệu lực và khoảng
  giá, có giá trị "không áp dụng".
- **Nhóm thuế (Tax Category)** và **luật chọn thuế (Tax Rule).**
- **Thuế xuống từng dòng hàng:** lưu tiền chịu thuế và tiền thuế theo từng cặp dòng hàng và dòng thuế.

Hàm tính tiền chạy ở máy chủ, đúng thứ tự của ERPNext:

1. đổi tỷ giá;
2. tiền từng dòng;
3. thuế theo mặt hàng;
4. giải ngược giá đã gồm thuế;
5. tổng thuần;
6. thuế;
7. chỉnh làm tròn;
8. chiết khấu, rồi tính lại.

Trình duyệt gọi API xem trước để hiện số ngay khi gõ.

---

## 3. Hai cuốn sổ và đường ghi sổ

### 3.1 Sổ cái (GL Entry)

Bảng nội bộ, đủ các cột của ERPNext:

- ngày hạch toán, năm tài chính;
- tài khoản, Nợ, Có;
- tiền tệ tài khoản, Nợ và Có theo tiền tài khoản;
- tiền giao dịch, Nợ và Có theo tiền giao dịch, tỷ giá;
- đối tượng, bộ phận, dự án, năm cột chiều, sổ tài chính;
- chứng từ (loại, id, số), dòng chi tiết;
- **chứng từ được thanh toán** (`against_voucher`), tài khoản đối ứng;
- hạn thanh toán, cờ đầu kỳ, cờ tạm ứng, cờ huỷ, diễn giải.

Có đủ cột ngoại tệ ngay từ đầu, như ERPNext. Giao diện ngoại tệ làm ở giai đoạn 3.

Không sửa số tiền của dòng sổ, không huỷ lẻ một dòng. Như ERPNext, đối trừ, gỡ đối trừ và tự gỡ khi huỷ hoá đơn có sửa
phần liên kết: cập nhật dòng phân bổ của chứng từ đã duyệt, xoá rồi sinh lại dòng sổ công nợ, đặt lại `against_voucher`
của dòng sổ cái (`accounts/utils.py:518-590`, `:967`, `:1754`), dưới khoá dòng của các chứng từ liên quan.

### 3.2 Sổ công nợ (Payment Ledger Entry)

Mỗi dòng sổ cái trên tài khoản phải thu, phải trả sinh một dòng sổ công nợ có số tiền có dấu:

- phải thu: Nợ − Có;
- phải trả: Có − Nợ.

Dòng sổ công nợ có: chứng từ, chứng từ được thanh toán, đối tượng, hạn, cờ gỡ (`delinked`). **Còn nợ của một chứng từ =
tổng số tiền các dòng trỏ vào nó.** Mỗi lần có bút toán đụng tới chứng từ, máy tính lại con số này rồi ghi lên chứng từ
cùng trạng thái mới (`update_voucher_outstanding`).

Có thêm sổ tiền trả trước (Advance Payment Ledger Entry) cho tiền thu trước theo đơn bán.

### 3.3 Chứng từ khai báo bút toán của nó

Loại chứng từ có ghi sổ khai một phần `accounting` trong định nghĩa. Phần này gồm:

- hàm dựng danh sách dòng Nợ, Có từ bản ghi đã lưu. Mỗi loại một bộ dựng, đúng thứ tự dòng của ERPNext ở mục 4;
- ô ngày hạch toán;
- đối tượng và tài khoản công nợ.

### 3.4 Gắn vào bước duyệt

ERPNext ghi sổ khi chứng từ được **Submit**, và ghi bút toán huỷ khi **Cancel**. Ở erp2, tương ứng là:

- **sang Đã duyệt:** ghi sổ (Submit). Loại không có luồng duyệt thì Gửi duyệt là duyệt luôn, như khung đã có;
- **từ Đã duyệt sang Đã huỷ:** ghi bút toán huỷ (Cancel);
- **sửa (Amend):** Huỷ, Nhân bản, sửa, Gửi duyệt lại, như khung đã có.

Việc ghi sổ chạy **trong giao dịch của bước đó**, qua một cổng ghi sổ mới đặt cạnh cổng duyệt và cổng phân việc trong
`afterTransition` của bộ máy quy trình. Khai báo được đọc trước giao dịch, qua cache 30 giây như đánh số. Các kiểm
(cân Nợ Có, khoá sổ, phiếu kết chuyển) chạy trước khi ghi dòng nào; ERPNext ghi sổ công nợ trước rồi mới kiểm, cùng
giao dịch nên kết quả như nhau. Như ERPNext, phiếu kế toán hơn 100 dòng (`journal_entry.py:216`, `:229`) duyệt và huỷ qua hàng đợi (Submission Queue,
xem `.agents/rules/accounting.md` mục 3.4); công cụ hoá đơn đầu kỳ từ 50 hoá đơn và phiếu kết chuyển lớn chạy qua việc nền
của erp2 (trạng thái chờ ghi sổ); trong việc nền, ghi sổ vẫn là một giao dịch.

### 3.5 Đường ghi sổ chung (make_gl_entries)

Theo đúng thứ tự của ERPNext:

1. Kiểm ngân sách.
2. Thêm bút toán cân đối theo chiều.
3. Kiểm kỳ kế toán đã đóng cho loại chứng từ.
4. Kiểm tài khoản bị tắt.
5. Tách theo phân bổ bộ phận; gộp dòng trùng chỉ ở chứng từ thanh toán và phiếu kế toán khi bật cài đặt gộp (mặc định
   tắt; hoá đơn bán, mua không bao giờ gộp: `sales_invoice.py:1154`, `purchase_invoice.py:804`, `payment_entry.py:1514`,
   `journal_entry.py:899`); số âm đảo sang cột bên kia.
6. Sinh sổ công nợ.
7. Làm tròn và kiểm cân: lệch tối đa 5 đơn vị nhỏ nhất với phiếu kế toán và chứng từ thanh toán, 0,5 với chứng từ khác.
   Phần lệch ghi vào tài khoản làm tròn. Vượt ngưỡng thì từ chối.
8. Kiểm ngày khoá sổ, kiểm phiếu kết chuyển.
9. Kiểm từng dòng:
   - tài khoản chi tiết, đúng công ty;
   - có bộ phận trên tài khoản doanh thu, chi phí;
   - dòng đầu kỳ không nằm trên tài khoản doanh thu, chi phí;
   - đối tượng chỉ nằm trên tài khoản phải thu, phải trả;
   - đúng tiền tệ;
   - đối tượng không bị tắt hay đóng băng;
   - chiều bắt buộc có mặt;
   - số dư đúng chiều;
   - tài khoản không bị đóng băng.
10. Ghi.

Chứng từ chỉ sinh đúng một dòng thì từ chối.

erp2 thêm hai việc cho chạy đúng từ hai tiến trình trở lên. ERPNext chạy một tiến trình nên không cần:

- **khoá các chứng từ được thanh toán** `FOR UPDATE` theo thứ tự id trước khi đọc số còn nợ;
- số câu lệnh không tăng theo số dòng của chứng từ.

### 3.6 Huỷ (make_reverse_gl_entries)

Mặc định theo ERPNext: dòng cũ được đánh dấu đã huỷ. Máy ghi thêm dòng đảo Nợ Có **cùng ngày với chứng từ gốc**, cũng
đánh dấu đã huỷ. Báo cáo bỏ qua cả hai. Sổ công nợ: dòng cũ và dòng đảo đều mang cờ gỡ. Việc huỷ cũng phải qua kiểm kỳ
đóng, ngày khoá và phiếu kết chuyển theo ngày gốc.

Cài đặt **sổ bất biến** (Immutable Ledger), mặc định tắt như ERPNext. Bật thì dòng cũ để nguyên, dòng đảo mang **ngày
huỷ** và không đánh dấu. Kiểm khoá sổ theo ngày huỷ.

### 3.7 Ghi lại sổ (Repost Accounting Ledger)

Chạy nền để ghi lại sổ cái và sổ công nợ của các chứng từ đã duyệt, khi khai báo tài khoản đổi. Chỉ cho các loại chứng
từ trong cài đặt. Chặn với chứng từ thuộc kỳ đã kết chuyển. Giai đoạn 2.

### 3.8 Hiệu năng

- Chỉ mục: sổ cái theo (tài khoản, ngày), (đối tượng, tài khoản), (loại chứng từ, id); sổ công nợ theo chứng từ được
  thanh toán và theo (đối tượng, tài khoản, hạn).
- Không giữ số dư chạy lúc ghi sổ, như ERPNext.
- Khi kết chuyển, máy ghi **số dư đóng sổ** (Account Closing Balance). Báo cáo lấy số dư đóng sổ gần nhất rồi cộng phát
  sinh sau đó.
- Báo cáo lớn chạy nền qua việc nền Excel đã có.

---

## 4. Chứng từ

Mỗi chứng từ là một loại chứng từ của khung erp2: có số, đơn vị, người phụ trách, phạm vi dữ liệu, luồng duyệt, nhật ký,
bình luận, tệp đính kèm. Ô và bút toán theo ERPNext.

### 4.1 Hoá đơn bán (Sales Invoice)

**Ô chính:**

- khách hàng, ngày hạch toán, hạn;
- tài khoản phải thu, mẫu điều khoản và lịch thanh toán;
- mẫu thuế và bảng thuế;
- chiết khấu trên tổng thuần hay tổng thanh toán;
- làm tròn tổng;
- bảng tiền trả trước, tự lấy tiền trả trước;
- cờ trả hàng, hoá đơn gốc, cờ tự giữ số còn nợ;
- cờ đầu kỳ.

**Dòng hàng:** mặt hàng, số lượng, đơn giá, chiết khấu, tài khoản doanh thu, bộ phận, thuế theo mặt hàng, phân bổ nhiều
kỳ.

**Bút toán**, thứ tự của ERPNext (bỏ phần bán lẻ tại quầy và điểm thưởng):

1. Nợ phải thu, tổng thanh toán, trỏ vào chính hoá đơn. Hoá đơn trả hàng không tự giữ số còn nợ thì trỏ vào hoá đơn gốc.
2. Có thuế.
3. Có doanh thu từng dòng. Dòng phân bổ nhiều kỳ thì Có doanh thu chưa thực hiện.
4. Chênh lệch làm tròn.
5. Chiết khấu, chỉ khi bật hạch toán chiết khấu riêng.
6. Làm tròn tổng.

Hoá đơn bán không có bút toán xoá nợ: ở ERPNext nó chỉ chạy cho hoá đơn bán lẻ tại quầy
(`sales_invoice/services/gl_composer.py:575-577`), hoá đơn thường bị xoá tài khoản xoá nợ (`services/pos.py:370`).
Xoá nợ khoản phải thu làm bằng phiếu kế toán loại xoá nợ.

**Số còn nợ** là cột lưu trên hoá đơn, tính lại từ sổ công nợ mỗi lần có bút toán đụng tới (`accounts/utils.py:2210`). **Trạng thái** theo thứ tự của ERPNext: Quá hạn, Trả một phần, Chưa trả, Đã có hoá đơn
giảm trừ, Trả hàng, Đã trả. Quá hạn tính theo các đợt đã đến hạn của lịch thanh toán. Lịch chạy mỗi ngày chuyển hoá đơn
sang Quá hạn.

**Hoá đơn trả hàng (credit note):** hoá đơn bán đánh dấu trả hàng, số âm, bút toán đảo chiều. Mặc định tự giữ số còn nợ
âm, rồi đối trừ với hoá đơn gốc.

### 4.2 Hoá đơn mua (Purchase Invoice)

**Ô chính:**

- nhà cung cấp, số và ngày hoá đơn của nhà cung cấp;
- tài khoản phải trả;
- trả ngay kèm tài khoản tiền;
- tạm giữ đến ngày;
- cờ trả hàng.

**Bút toán**, thứ tự của ERPNext:

1. Có phải trả.
2. Nợ từng dòng: chi phí, hoặc kho và hàng về chưa có hoá đơn khi có Kho, hoặc tài sản.
3. Làm tròn.
4. Thuế: nhóm Tổng vào tài khoản thuế; nhóm Giá trị kho cộng vào giá hàng.
5. Trả ngay.
6. Xoá nợ.
7. Làm tròn tổng.

Kiểm trùng số hoá đơn nhà cung cấp trong năm tài chính khi bật cài đặt.

### 4.3 Chứng từ thanh toán (Payment Entry)

Một loại chứng từ có ba kiểu: **Thu tiền**, **Chi tiền**, **Chuyển tiền nội bộ**. Mỗi kiểu có mẫu đánh số riêng, ví dụ
PT và PC, nhờ mẫu số theo điều kiện đã có. Danh sách lọc được theo kiểu.

- **Tài khoản:** thu tiền đi từ tài khoản phải thu sang tài khoản tiền; chi tiền ngược lại.
- **Bảng phân bổ:** dòng trỏ vào hoá đơn, đơn hàng, phiếu kế toán, phiếu nhắc nợ. Không vượt số còn nợ đọc lại lúc lưu.
- **Phần chưa phân bổ:** thành tiền trả trước nằm trên tài khoản công nợ.
- **Khấu trừ:** phí ngân hàng, chênh lệch, chiết khấu trả sớm.
- **Thuế trên chứng từ.**
- **Chênh lệch tỷ giá**, hai cơ chế như ERPNext: chênh giữa số chi và số nhận là một dòng khấu trừ tự sinh trong chính
  chứng từ (`payment_entry.py:1322`); chênh trên từng dòng phân bổ sinh phiếu kế toán "chênh lệch tỷ giá" riêng khi
  duyệt (`services/exchange_gain_loss.py:56`).

Duyệt được khi phần chênh còn lại bằng 0. Huỷ thì đảo sổ, huỷ phiếu chênh lệch tỷ giá đi kèm, cập nhật lại lịch thanh
toán.

### 4.4 Tiền trả trước, đối trừ, gỡ đối trừ

Theo ERPNext ([báo cáo mục 8, 9](../research/erpnext-ke-toan.md#8-tạm-ứng-advance)):

- **Tiền trả trước:** thu theo đơn bán, hoặc phần chưa phân bổ. Khi duyệt hoá đơn, máy cấn trừ tiền trả trước trong bảng
  tiền trả trước của hoá đơn: tách dòng phân bổ của chứng từ thanh toán, ghi lại sổ công nợ của nó. Sổ cái không đổi.
- **Công cụ đối trừ (Payment Reconciliation):** chọn đối tượng, ghép khoản thanh toán chưa cấn với hoá đơn còn nợ. Ghép
  với hoá đơn trả hàng thì sinh phiếu kế toán loại ghi có. Không lưu bản ghi riêng. Mỗi lần ghép ghi nhật ký trên các
  chứng từ bị đổi.
- **Đối trừ tự động (Process Payment Reconciliation)**, giai đoạn 2.
- **Gỡ đối trừ (Unreconcile Payment):** chứng từ chọn một chứng từ thanh toán và các hoá đơn cần gỡ.
- **Huỷ hoá đơn đã có thanh toán:** khoản thanh toán tự gỡ, trở về thành tiền trả trước. Đây là cài đặt "tự gỡ liên kết
  thanh toán", mặc định bật.

### 4.5 Hạn mức công nợ và chặn đối tượng

Theo ERPNext:

- **Hạn mức** lấy theo thứ tự khách, nhóm khách, công ty.
- **Công nợ hiện tại** = số dư sổ cái của khách + đơn bán chưa lập hoá đơn + phiếu giao chưa lập hoá đơn. Hai phần sau
  tính khi có các chứng từ đó.
- **Khi lưu** chỉ cảnh báo. **Khi duyệt** thì chặn, trừ vai trò kiểm soát tín dụng trong cài đặt.
- Ngoài ra có chặn nợ quá hạn (tuỳ chọn), khách tạm giữ đến ngày, khách tắt hay đóng băng.

### 4.6 Phiếu kế toán (Journal Entry)

- **Loại:** đủ 18 loại của ERPNext làm nhãn. Các loại có xử lý riêng làm theo ERPNext: đầu kỳ, ngân hàng (bắt buộc số và
  ngày chứng từ ngân hàng), chênh lệch tỷ giá, đánh giá lại tỷ giá, khấu hao, phân bổ nhiều kỳ.
- **Kiểm:** cân Nợ Có; đối tượng trên tài khoản công nợ; nhắc đánh dấu tiền trả trước; tham chiếu đúng chiều.
- **Đảo bút toán** (Reverse Journal Entry): lập phiếu mới đổi Nợ Có, trỏ về phiếu gốc. Mỗi phiếu chỉ một bản đảo.
- **Mẫu phiếu** (Journal Entry Template), **lặp định kỳ** (Auto Repeat), giai đoạn 2.

### 4.7 Số dư đầu kỳ

- **Phiếu kế toán loại đầu kỳ** qua tài khoản tạm.
- **Công cụ tạo hoá đơn đầu kỳ** (Opening Invoice Creation Tool): nhập hàng loạt hoá đơn bán, mua còn nợ. Mỗi hoá đơn là
  hoá đơn thật mang cờ đầu kỳ, ghi vào tài khoản tạm. Dùng khuôn nhập Excel đã có.

### 4.8 Nhắc nợ, yêu cầu thanh toán (Dunning, Payment Request)

Giai đoạn 2, theo ERPNext. Phiếu nhắc nợ tính lãi chậm trả và phí, không ghi sổ. Phí và lãi vào sổ khi khách trả bằng
chứng từ thanh toán có dòng khấu trừ trỏ vào phiếu nhắc.

### 4.9 Ngân hàng

Giai đoạn 2, theo ERPNext:

- **Dòng sao kê (Bank Transaction);**
- **nhập sao kê** từ CSV, Excel, MT940;
- **công cụ đối chiếu ngân hàng:** gợi ý chứng từ khớp, ghép, hoặc tạo chứng từ thanh toán, phiếu kế toán ngay từ dòng
  sao kê;
- **ngày tiền về** (`clearance_date`);
- **báo cáo đối chiếu.**

---

## 5. Khoá sổ và kết chuyển

Theo ERPNext, bốn lớp:

1. **Ngày khoá sổ** (Accounts Frozen Till Date) và vai trò được phép. Quản trị cao nhất luôn bị chặn.
2. **Kỳ kế toán** (Accounting Period): một khoảng ngày, danh sách loại chứng từ bị đóng, vai trò được miễn.
3. **Phiếu kết chuyển cuối kỳ** (Period Closing Voucher):
   - kết chuyển số dư mọi tài khoản doanh thu, chi phí về 0, theo từng tổ hợp bộ phận, chiều, sổ tài chính, sang **một
     tài khoản nhận** thuộc gốc Vốn hoặc Nợ phải trả (ví dụ 4212);
   - ghi số dư đóng sổ;
   - sau khi duyệt, không ai ghi hay huỷ được bút toán trong kỳ đó, không tạo được bút toán đầu kỳ;
   - kỳ phải nối tiếp kỳ trước; số dư tài khoản kho phải khớp giá trị kho.
4. **Sổ bất biến** (mục 3.6).

---

## 6. Phần nâng cao

Đều theo ERPNext ([báo cáo mục 15](../research/erpnext-ke-toan.md#15-phần-nâng-cao)).

- **Ngân sách (Budget):** theo tài khoản và bộ phận hay dự án, chia theo kỳ. Hành động Chặn, Cảnh báo, Bỏ qua cho yêu cầu
  vật tư, đơn mua và chi phí thực tế, riêng theo năm và luỹ kế tháng. Chi phí thực tế được kiểm ở bước 1 của đường ghi sổ.
- **Phân bổ nhiều kỳ (Deferred Revenue, Expense):** bật trên dòng hoá đơn. Lịch chạy hằng tháng chuyển phần của tháng.
- **Ngoại tệ:**
  - bảng tỷ giá theo ngày;
  - tài khoản, khách hàng, nhà cung cấp bằng ngoại tệ;
  - chênh lệch tỷ giá khi thanh toán;
  - đánh giá lại cuối kỳ (Exchange Rate Revaluation) vào tài khoản chênh lệch chưa thực hiện, có đảo đầu kỳ sau.
- **Tài sản cố định:**
  - nhóm tài sản và tài khoản của nhóm;
  - thẻ tài sản, phương pháp và lịch khấu hao;
  - bút toán khấu hao;
  - thanh lý, bán;
  - xây dựng dở dang.

---

## 7. Báo cáo

Theo ERPNext ([báo cáo mục 14](../research/erpnext-ke-toan.md#14-báo-cáo)):

- **Sổ cái chi tiết** (General Ledger);
- **bảng cân đối số phát sinh** (Trial Balance);
- **báo cáo kết quả hoạt động kinh doanh, báo cáo tình hình tài chính, lưu chuyển tiền tệ:** bản chuẩn đọc theo gốc và
  công dụng tài khoản;
- **khuôn báo cáo tài chính** (Financial Report Template): chỉ tiêu lọc theo cột tài khoản, công thức theo mã số, nguồn tuỳ
  biến;
- **tuổi nợ phải thu, phải trả** và bản tổng hợp; sổ chi tiết theo khách, nhà cung cấp; số dư hạn mức;
- **bảng kê bán, bảng kê mua**, bản theo từng dòng hàng; **lãi gộp** (khi có Kho);
- **báo cáo kiểm:** đối chiếu sổ cái với sổ công nợ.

Quyền xem báo cáo là quyền mới `accounting.reports.view`, không theo phạm vi dữ liệu của chứng từ. Bấm một dòng sổ thì
mở chứng từ theo phạm vi của người xem.

---

## 8. Phân hệ và menu

- **Kế toán** (phân hệ mới):
  - hệ thống tài khoản, bộ phận;
  - phiếu kế toán, chứng từ thanh toán, đối trừ;
  - hoá đơn bán, hoá đơn mua;
  - mẫu thuế, điều khoản thanh toán, ngân hàng;
  - báo cáo.
- **Bán hàng:** thêm hoá đơn bán.
- **Mua hàng** (phân hệ mới): nhà cung cấp, nhóm nhà cung cấp, hoá đơn mua.
- **Cài đặt hệ thống:** mục Kế toán (mục 2.2), năm tài chính, khoá sổ.

Mỗi màn hình mới có một lượt thiết kế giao diện riêng, xem mẫu tham khảo trước, như mọi phân hệ trước.

---

## 9. Gắn với các phần khác của erp2

- **Đánh số:** mặc định của khung. Chứng từ thanh toán có mẫu số theo kiểu thu, chi.
- **Duyệt:** mỗi loại chứng từ có luồng duyệt do quản trị đặt.
- **Phạm vi dữ liệu:** chứng từ thanh toán và đối trừ trỏ vào hoá đơn qua sổ công nợ, không qua chuỗi chứng từ. Một
  chứng từ thanh toán trả cho hoá đơn của nhiều người, nối vào chuỗi thì phạm vi dữ liệu lan sai.
- **Nhật ký:** chứng từ có nhật ký của khung. Cài đặt và khoá sổ ghi nhật ký hệ thống.
- **Kho:** sau này phiếu nhập, phiếu xuất ghi sổ qua cùng đường ghi sổ, như báo cáo kho mục 6.

---

## 10. Quyền

| Quyền                                     | Dùng cho                                                                                             |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `doc.<loại>` của mỗi chứng từ và danh mục | Như mọi loại                                                                                         |
| `accounting.settings` (`read`, `update`)  | Cài đặt kế toán, năm tài chính, khoá sổ                                                              |
| Vai trò trong cài đặt                     | Ghi kỳ đã khoá, kiểm soát tín dụng, miễn kỳ kế toán, duyệt vượt ngân sách: chọn vai trò, như ERPNext |
| `accounting.reports.view`                 | Sổ và báo cáo                                                                                        |

---

## 11. Test

- Mỗi bộ dựng bút toán: bảng chứng từ và bút toán mong đợi, lấy theo số liệu demo ERPNext. Ví dụ hoá đơn 45.269.280 chia
  thành 41.916.000 doanh thu và 3.353.280 thuế; thu 27.162.000 thì còn nợ 18.107.280.
- Đường ghi sổ: mỗi luật từ chối; làm tròn; số câu lệnh không đổi theo số dòng.
- Hai chứng từ thanh toán cùng lúc cho một hoá đơn trên PostgreSQL: không vượt số còn nợ.
- Huỷ ở cả hai chế độ; tự gỡ thanh toán khi huỷ hoá đơn.
- Sổ cái và sổ công nợ khớp sau mọi kịch bản.
- Route có đăng nhập, không đăng nhập, không có quyền; migration `up` và `down` trên cơ sở dữ liệu thật.

---

## 12. Phần Việt Nam ERPNext không có

Chỉ những gì luật hay thói quen kế toán Việt Nam bắt buộc:

- **Hệ thống tài khoản Thông tư 99/2025** đi kèm app.
- **Tài khoản mặc định dò theo số hiệu,** vì tên tài khoản là tiếng Việt.
- **Khuôn B01, B02, B03** dựng sẵn bằng khuôn báo cáo tài chính. Các chỉ tiêu tách số dư theo đối tượng (131 dư Nợ lên tài
  sản, dư Có lên nợ phải trả; 331 tương tự) dùng nguồn tuỳ biến của khuôn.
- **Bảng kê hoá đơn bán ra, mua vào theo thuế suất và tờ khai thuế GTGT,** lấy từ thuế xuống từng dòng hàng. "Không chịu
  thuế" và "không kê khai, tính nộp" là hai mẫu thuế suất 0 % có đánh dấu, để tách khỏi 0 %.
- **Hoá đơn bán có ô số, ký hiệu hoá đơn điện tử** để trống, chờ thiết kế hoá đơn điện tử.

---

## 13. Giai đoạn

| Giai đoạn | Gồm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1         | Danh mục cây; tài khoản, bộ phận, nhà cung cấp, nhóm nhà cung cấp, mẫu thuế, thuế theo mặt hàng, điều khoản thanh toán, ngân hàng, hình thức thanh toán; ô kế toán trên mặt hàng, nhóm hàng, khách hàng; cài đặt kế toán, nạp hệ thống tài khoản, năm tài chính; sổ cái, sổ công nợ, đường ghi sổ, cổng ghi sổ; hoá đơn bán, hoá đơn mua (cả trả hàng); chứng từ thanh toán; tiền trả trước, đối trừ, gỡ đối trừ; phiếu kế toán; số dư đầu kỳ; hạn mức; ngày khoá sổ; sổ cái chi tiết, bảng cân đối số phát sinh, tuổi nợ, sổ chi tiết công nợ, bảng kê |
| 2         | Kỳ kế toán, phiếu kết chuyển, số dư đóng sổ, sổ bất biến; phân bổ bộ phận, chiều kế toán; nhóm thuế, luật chọn thuế; ghi lại sổ; đối trừ tự động; nhắc nợ, yêu cầu thanh toán; mẫu phiếu, lặp định kỳ; ngân hàng; báo cáo tài chính chuẩn và khuôn báo cáo, B01, B02, B03, tờ khai thuế GTGT                                                                                                                                                                                                                                                            |
| 3         | Ngoại tệ và đánh giá lại; phân bổ nhiều kỳ; ngân sách; tài sản cố định, sổ tài chính; nhân viên làm đối tượng                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Kho       | Giá vốn, bút toán kho, hàng về chưa có hoá đơn, lãi gộp                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Giai đoạn 1 làm thành từng việc nhỏ có test riêng, theo thứ tự:

1. danh mục cây và các danh mục;
2. sổ, đường ghi sổ, cổng ghi sổ;
3. phiếu kế toán, chứng từ đơn giản nhất, để thử đường ghi sổ;
4. hàm tính tiền và thuế;
5. hoá đơn bán, hoá đơn mua;
6. chứng từ thanh toán, tiền trả trước, đối trừ;
7. số dư đầu kỳ, hạn mức, khoá sổ;
8. báo cáo.

Giao diện mỗi khối làm sau phần máy chủ của khối đó.
