# Phân hệ Kế toán của ERPNext: báo cáo tìm hiểu

Ngày 2026-11-27. Viết cho chủ dự án erp2, để hiểu ERPNext làm kế toán thế nào trước khi thiết kế Kế toán cho erp2. Đây
là tài liệu tham khảo, không phải bản thiết kế. Báo cáo đi cùng [báo cáo Kho](erpnext-kho.md). Phần kho nối với sổ cái
đã viết ở đó (mục 6) nên ở đây chỉ nhắc lại.

**Nguồn.** Mã nguồn ERPNext ở `/root/jobs/erpnext/erpnext`, chủ yếu `accounts/` (sổ cái, hoá đơn, thanh toán, thuế, báo
cáo), `controllers/taxes_and_totals.py`, `setup/doctype/company/` và `assets/`. Đối chiếu bằng dữ liệu thật trên máy
ERPNext demo (localhost:8090), chỉ đọc, không tạo hay sửa gì. Các số hiệu chứng từ và số tiền dưới đây đều lấy từ demo
ngày 2026-11-27. Chỗ nào chưa kiểm được ghi ở [mục 19](#19-chỗ-chưa-chắc).

**Demo.** Công ty Cổ phần Cà phê Mộc Lam (viết tắt MLC), tiền VND. Hệ thống tài khoản là "Việt Nam - Thông tư 99/2025"
do người dựng demo tự khai, ERPNext không có sẵn. Dữ liệu từ 19/7 đến 27/11/2026, có hai năm tài chính 2025 và 2026.

**Cách đọc tên.** Tên tiếng Việt đứng trước, tên chứng từ trong ERPNext để trong ngoặc. Ví dụ: phiếu thu chi (Payment
Entry).

---

## 0. Tóm tắt

Kế toán của ERPNext xoay quanh **hai cuốn sổ** và một **đường ghi sổ chung**.

1. **Sổ cái (GL Entry).** Mỗi chứng từ khi được duyệt sinh ra các dòng Nợ, Có trên tài khoản. Người dùng không bao giờ
   gõ thẳng vào sổ cái. Họ lập chứng từ (hoá đơn, phiếu thu, phiếu kho, bút toán tay), máy tự ghi sổ.
2. **Sổ công nợ (Payment Ledger Entry).** Bản sao gọn của các dòng sổ cái nằm trên tài khoản phải thu và phải trả, mỗi
   dòng trỏ vào hoá đơn mà nó làm tăng hay giảm. Số còn nợ của một hoá đơn là tổng các dòng trỏ vào nó. Nhờ sổ này mà
   báo cáo tuổi nợ, đối trừ và trạng thái "đã trả một phần" chạy nhanh và luôn đúng.
3. **Đường ghi sổ chung (`make_gl_entries`).** Mọi chứng từ đi qua cùng một hàm. Hàm kiểm ngân sách, kỳ đã khoá, tài
   khoản bị tắt, chia theo trung tâm chi phí, gộp dòng trùng, làm tròn, rồi mới ghi. Mọi luật kế toán chung đặt ở một
   chỗ.

Phần còn lại dựng trên ba thứ đó: hệ thống tài khoản và tài khoản mặc định, thuế, khoá sổ và báo cáo.

Có bốn điểm phải biết ngay.

- **Huỷ chứng từ là ghi bút toán đảo, không xoá.** Mặc định ERPNext đánh dấu dòng cũ "đã huỷ" và ghi thêm dòng đảo cùng
  ngày. Có một chế độ chặt hơn, "sổ bất biến" (immutable ledger): dòng cũ để nguyên, dòng đảo mang ngày huỷ. Kiểm toán
  ưa chế độ này hơn.
- **Khoá sổ có bốn lớp:** khoá theo ngày, khoá theo kỳ và loại chứng từ, phiếu kết chuyển cuối kỳ, và sổ bất biến.
- **Kết chuyển lãi lỗ đi thẳng** từ các tài khoản doanh thu, chi phí sang một tài khoản vốn hoặc nợ phải trả. Không đi
  qua tài khoản xác định kết quả kinh doanh (911) như kế toán Việt Nam vẫn làm.
- **Thiếu phần pháp lý Việt Nam.** Không có hệ thống tài khoản Việt Nam, tờ khai thuế GTGT (01/GTGT), báo cáo tài chính
  theo mẫu B01, B02, B03, hay hoá đơn điện tử. Riêng báo cáo tài chính thì có công cụ "mẫu báo cáo" đủ mạnh để tự dựng,
  trừ vài chỉ tiêu cần tách số dư theo từng khách.

---

## 1. Bức tranh chung

```text
Khai báo                     Chứng từ (người lập)                Máy tự ghi
────────                     ────────────────────                ──────────
Hệ thống tài khoản ─┐        Hoá đơn bán, hoá đơn mua ─┐
Công ty + TK mặc định┤        Phiếu thu chi             ─┤
Năm tài chính       ─┤        Bút toán tay              ─┼──▶ đường ghi sổ ──▶ Sổ cái ──▶ Báo cáo tài chính
Trung tâm chi phí   ─┼──▶     Phiếu kho (từ phân hệ Kho)─┤         chung         │
Mẫu thuế            ─┤        Khấu hao (từ Tài sản)     ─┘                       └──▶ Sổ công nợ ──▶ Còn nợ,
Điều khoản thanh toán┘                                                                        tuổi nợ, đối trừ
                             Công cụ: đối trừ, đối chiếu ngân hàng, đánh giá lại tỷ giá, kết chuyển cuối kỳ
```

Đơn bán và đơn mua không ghi sổ cái. Chúng chỉ là cam kết. Sổ cái bắt đầu đổi từ phiếu giao hàng hay phiếu nhập (giá trị
kho), hoá đơn (doanh thu, công nợ, thuế) và phiếu thu chi (tiền).

---

## 2. Khai báo nền

### 2.1 Hệ thống tài khoản (Account)

Tài khoản là một cây. Mỗi công ty có đúng năm gốc: Tài sản, Nợ phải trả, Vốn chủ sở hữu, Doanh thu, Chi phí. Nút nhóm
chỉ để gom, giao dịch chỉ ghi vào tài khoản lá. Tên bản ghi tự sinh theo dạng "số - tên - viết tắt công ty", ví dụ
"1311 - Phải thu khách hàng trong nước - MLC".

Mỗi tài khoản có ba lớp phân loại, mỗi lớp một việc.

- **Gốc (`root_type`):** Tài sản, Nợ, Vốn, Doanh thu, Chi phí. Con thừa hưởng của cha, không sửa được.
- **Báo cáo (`report_type`):** Bảng cân đối hay Lãi lỗ, suy từ gốc. Báo cáo tài chính chọn tài khoản theo cột này. Đã
  có bút toán thì không đổi được.
- **Loại (`account_type`, 33 giá trị):** cờ mà mã nguồn đọc để biết tài khoản dùng làm gì. Đây là lớp quan trọng nhất.
  - _Phải thu, Phải trả:_ dòng sổ trên tài khoản này bắt buộc ghi rõ khách hay nhà cung cấp. Chỉ hai loại này (và Vốn,
    cho cổ đông) được gắn đối tác. Chỉ hai loại này sinh sổ công nợ.
  - _Tiền mặt, Ngân hàng:_ để gợi ý tài khoản tiền và để báo cáo lưu chuyển tiền tệ nhận ra đâu là tiền.
  - _Kho:_ tài khoản giá trị hàng tồn. Đã có sổ kho thì không đổi khỏi loại này được.
  - _Hàng đã nhận chưa có hoá đơn, hàng đã giao chưa có hoá đơn, tài sản đã nhận chưa có hoá đơn:_ các tài khoản trung
    gian giữa phiếu kho và hoá đơn.
  - _Giá vốn, Chênh lệch kho, Chi phí tính vào giá kho:_ dùng ở bút toán kho.
  - _Tài sản cố định, Hao mòn luỹ kế, Khấu hao, Xây dựng dở dang:_ cho phân hệ Tài sản.
  - _Thuế:_ tài khoản thuế.
  - _Tạm (Temporary):_ tài khoản đối ứng khi nhập số dư đầu kỳ, phải về 0 khi nhập xong.
  - _Làm tròn:_ chỉ để lọc ô chọn. Tài khoản làm tròn thật đọc từ khai báo công ty.
  - Các loại "doanh thu trực tiếp", "chi phí gián tiếp", "tài sản ngắn hạn"… chỉ là nhãn, mã nguồn hầu như không đọc.

Các cờ khác trên tài khoản:

- **Tiền tệ:** để trống là tiền công ty. Đã có bút toán bằng tiền khác thì không đổi được. Dòng sổ phải đúng tiền của tài
  khoản.
- **Đóng băng:** chỉ người có vai trò được chỉ định trên công ty mới ghi thêm được. Chưa chỉ định vai trò thì không ai
  ghi được.
- **Số dư phải bên Nợ / bên Có:** mỗi lần ghi sổ máy kiểm lại, sai chiều thì chặn. Ví dụ tiền mặt không được âm.
- **Tắt:** không ghi mới được. Tài khoản đang là mặc định của công ty thì không tắt được.
- **Nhóm báo cáo (`account_category`):** nhãn tự do để mẫu báo cáo tài chính gom tài khoản (mục 14.4). Không ảnh hưởng
  ghi sổ.

**Sửa khi đã có bút toán.** Không xoá được tài khoản đã có bút toán, kể cả bút toán đã huỷ. Đổi tên hay số hiệu thì được,
máy cập nhật mọi liên kết, nhưng từ chối nếu sổ vừa có bút toán trong 5 phút gần nhất. Gộp hai tài khoản được nếu cùng
nhóm hay lá, cùng gốc, cùng tiền, cùng loại.

**Bộ tài khoản mẫu.** ERPNext có sẵn khoảng 100 bộ theo nước, không có Việt Nam. Có công cụ nhập bộ tài khoản từ tệp
CSV hoặc Excel. Công cụ chỉ chạy khi công ty chưa có bút toán nào, xoá sạch tài khoản cũ cùng mẫu thuế, rồi đòi tệp có
đủ các loại bắt buộc: Giá vốn, Khấu hao, Tài sản cố định, Phải trả, Phải thu, Chênh lệch kho, Ngân hàng, Tiền mặt, Kho.

**Trên demo:** 243 tài khoản, 58 nhóm, số hiệu 3 đến 5 chữ số theo Thông tư 99/2025 (năm gốc, dưới là "Loại 1" đến "Loại
8"). 240 tài khoản VND, 3 tài khoản USD (1123, 1312, 3312). Không tài khoản nào bật cờ số dư bắt buộc hay đóng băng.
Loại được gán như sau:

| Loại                         | Tài khoản trên demo                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Tiền mặt                     | 1111 văn phòng, 1112 nhà máy, 1113, 1114, 1115 (ba quán)                                                      |
| Ngân hàng                    | 1121, 1122 (VND), 1123 (USD)                                                                                  |
| Phải thu, Phải trả           | 1311 trong nước, 1312 nước ngoài (USD); 3311, 3312                                                            |
| Thuế                         | 1331, 1332 (GTGT được khấu trừ); 33311 GTGT đầu ra, 33312 GTGT hàng nhập khẩu, 3333 xuất nhập khẩu, 3335 TNCN |
| Kho                          | 151, 1521, 1522, 1523, 1528, 153, 154, 155, 156, 157                                                          |
| Giá vốn, Chênh lệch kho      | 6321; 6322; chi phí tính vào giá kho 6323                                                                     |
| Tài sản cố định              | 2111–2114, 2135; hao mòn 2141, 2143; xây dựng dở dang 2411; khấu hao 6274, 6414, 6424                         |
| Trung gian                   | 33882 hàng đã nhận chưa có hoá đơn, 33883 tài sản đã nhận chưa có hoá đơn, 33884 tài khoản tạm đầu kỳ         |
| Doanh thu, chi phí, làm tròn | 5111, 5112, 5113, 5118; 6427, 6428; 8112                                                                      |

### 2.2 Công ty và tài khoản mặc định (Company)

Công ty giữ một bộ tài khoản mặc định. Chứng từ lấy từ đây khi khách, nhà cung cấp hay mặt hàng không khai riêng.

- **Công nợ và tiền:** phải thu, phải trả, ngân hàng, tiền mặt.
- **Bán mua:** doanh thu mặc định, chi phí mặc định, chiết khấu, xoá nợ nhỏ, phí ngân hàng.
- **Tỷ giá:** lãi lỗ tỷ giá đã thực hiện (tách lãi và lỗ được), chênh lệch tỷ giá chưa thực hiện.
- **Làm tròn:** tài khoản và trung tâm chi phí làm tròn, tài khoản làm tròn riêng cho bút toán đầu kỳ.
- **Phân bổ nhiều kỳ:** doanh thu chưa thực hiện, chi phí trả trước.
- **Tạm ứng:** tài khoản riêng cho tiền khách trả trước và tiền trả trước cho nhà cung cấp, chỉ dùng khi bật cờ "ghi tạm
  ứng vào tài khoản riêng" (mục 8).
- **Tài sản và kho:** hao mòn, khấu hao, thanh lý, xây dựng dở dang; tài khoản kho, chênh lệch kho, hàng đã nhận chưa có
  hoá đơn.

Mọi tài khoản mặc định phải cùng tiền với công ty.

**Cách máy tự điền mặc định khi tạo công ty.** Một phần tìm theo loại tài khoản (tiền mặt, ngân hàng, làm tròn, giá vốn,
các loại tài sản và kho). Phần còn lại (xoá nợ, phí ngân hàng, lãi lỗ tỷ giá, thanh lý) tìm theo **tên tiếng Anh**
("Write Off", "Bank Charges", "Exchange Gain/Loss"). Bộ tài khoản tiếng Việt không có các tên đó nên những ô này để trống,
người dùng phải tự đặt. Demo đã đặt tay.

**Cờ kế toán trên công ty:**

- **Kế toán kho liên tục:** bật thì mỗi phiếu kho sinh bút toán. Đã có sổ kho thì không tắt được.
- **Ghi tạm ứng vào tài khoản riêng:** mục 8.
- **Tiền tệ báo cáo phụ:** mỗi dòng sổ cái lưu thêm số quy đổi sang một tiền thứ hai.
- **Tự đánh giá lại tỷ giá định kỳ:** mục 15.3.
- **Khoá sổ theo ngày** và vai trò được phép ghi vào kỳ đã khoá: mục 13.1.

**Trên demo:**

- Phải thu 1311, phải trả 3311, ngân hàng 1121, tiền mặt 1111.
- Doanh thu 5112, chi phí 6321, chiết khấu 5211, xoá nợ 8113, phí ngân hàng 6358.
- Lãi tỷ giá 5152, lỗ tỷ giá 6352, chênh lệch chưa thực hiện 413.
- Làm tròn 8112 (trung tâm "Văn phòng"), doanh thu chưa thực hiện 3387, chi phí trả trước 242.
- Tài sản: hao mòn 2141, khấu hao 6274, thanh lý 8111.
- Kho: tài khoản kho 155, chênh lệch kho 6322, hàng đã nhận chưa có hoá đơn 33882.
- Chưa đặt: ngày khoá sổ, vai trò được phép ghi kỳ đã khoá, tài khoản làm tròn cho bút toán đầu kỳ. Thiếu tài khoản này
  thì một bút toán đầu kỳ lệch làm tròn sẽ báo lỗi.

### 2.3 Năm tài chính (Fiscal Year)

Năm tài chính có ngày đầu, ngày cuối và danh sách công ty dùng nó. Năm phải dài đúng một năm, trừ khi đánh dấu năm ngắn.
Mỗi dòng sổ cái tự điền năm tài chính theo ngày hạch toán. Ngày nằm ngoài mọi năm tài chính đang bật thì **không ghi sổ
được**. Có việc chạy nền tự tạo năm kế tiếp ba ngày trước khi hết năm.

Demo có năm 2025 và 2026, đều theo năm dương lịch.

### 2.4 Trung tâm chi phí, chiều kế toán, sổ tài chính

**Trung tâm chi phí (Cost Center).** Cây riêng, độc lập với cây tài khoản, để biết doanh thu, chi phí thuộc bộ phận nào.
Chỉ trung tâm lá dùng được trong giao dịch. **Mọi dòng sổ trên tài khoản lãi lỗ bắt buộc có trung tâm chi phí.** Tài
khoản bảng cân đối thì không bắt buộc, nhưng chứng từ thường điền sẵn. Tạo công ty là máy tạo sẵn một trung tâm mặc định.

**Phân bổ trung tâm chi phí (Cost Center Allocation).** Khai một trung tâm "chính" và tỷ lệ chia sang các trung tâm khác,
tổng đúng 100 %, có ngày hiệu lực. Mỗi khi ghi sổ, dòng nào mang trung tâm chính bị tách thành nhiều dòng theo tỷ lệ.
Ngân sách vẫn kiểm trên trung tâm chính, trước khi tách.

**Chiều kế toán (Accounting Dimension).** Chọn một danh mục bất kỳ (kênh bán, dự án, chi nhánh…) làm chiều. Máy thêm cột
đó vào mọi chứng từ kế toán và vào sổ cái. Có thể bắt buộc chiều trên tài khoản lãi lỗ, trên tài khoản bảng cân đối,
hoặc chỉ trên vài tài khoản và chỉ cho một số giá trị (Accounting Dimension Filter). Có tuỳ chọn tự sinh bút toán cân
đối để mỗi giá trị của chiều tự cân Nợ Có, dùng khi coi chiều là một đơn vị hạch toán riêng.

**Sổ tài chính (Finance Book).** Một nhãn trên dòng sổ, để giữ song song nhiều cách tính, chủ yếu khấu hao theo kế toán
và theo thuế. Báo cáo chọn "sổ chính cộng sổ được chọn".

**Trên demo:**

- 16 trung tâm chi phí: Văn phòng, Ban giám đốc, Thu mua, Xuất khẩu, Kho vận; Nhà máy (Xưởng rang, Xưởng xay - đóng
  gói); Kinh doanh (Miền Bắc, Miền Nam); Chuỗi quán (Quận 1, Thủ Đức, Hoàn Kiếm).
- Một phân bổ: chi phí của "Ban giám đốc" từ 1/1/2025 chia 30 % Xưởng rang, 40 % Kinh doanh Miền Nam, 30 % quán Quận 1.
- Một chiều "Kênh bán", không bắt buộc. Có trên 979 dòng sổ của hoá đơn bán, 645 của phiếu giao, 270 của phiếu thu chi.
- Không có sổ tài chính.

---

## 3. Hai cuốn sổ

### 3.1 Sổ cái (GL Entry)

Một dòng sổ cái có:

- ngày hạch toán, tài khoản, Nợ, Có;
- đối tác (loại và tên), trung tâm chi phí, dự án, các chiều kế toán, sổ tài chính;
- chứng từ sinh ra dòng này, và dòng con của chứng từ (dòng hàng nào);
- **chứng từ đối ứng (`against_voucher`):** dòng công nợ này làm tăng hay giảm hoá đơn nào;
- số tiền theo ba đồng tiền: tiền công ty, tiền của tài khoản, tiền của giao dịch;
- cờ đầu kỳ, cờ tạm ứng, hạn thanh toán, năm tài chính;
- cờ đã huỷ.

Dòng sổ không sửa được và không huỷ lẻ được. Muốn đổi thì huỷ hay ghi lại cả chứng từ.

### 3.2 Đường ghi sổ chung

Mọi chứng từ dựng danh sách dòng Nợ Có của nó rồi đưa vào `make_gl_entries`. Hàm chạy theo thứ tự:

1. **Kiểm ngân sách** (mục 15.1).
2. Thêm **bút toán cân đối theo chiều** nếu chiều bật cờ đó.
3. Kiểm **kỳ kế toán đã đóng** cho loại chứng từ này (mục 13.2).
4. Kiểm **tài khoản bị tắt**.
5. Xử lý danh sách dòng:
   - tách dòng theo **phân bổ trung tâm chi phí**;
   - **gộp các dòng trùng** (cùng tài khoản, trung tâm, đối tác, chứng từ đối ứng, dự án, chiều…): cộng Nợ Có, dòng vừa
     Nợ vừa Có thì bù trừ, dòng bằng 0 bỏ đi. Bút toán tay mặc định không gộp;
   - **số âm đảo sang cột bên kia**.
6. Sinh **sổ công nợ** cho các dòng trên tài khoản phải thu, phải trả.
7. **Làm tròn và kiểm cân** (mục 3.3), kiểm **ngày khoá sổ**, kiểm **phiếu kết chuyển** (mục 13).
8. Ghi từng dòng. Mỗi dòng còn tự kiểm: tài khoản là lá và đúng công ty; tài khoản lãi lỗ có trung tâm chi phí; bút
   toán đầu kỳ không được nằm trên tài khoản lãi lỗ; đối tác chỉ gắn trên tài khoản phải thu, phải trả; đúng tiền tệ;
   đối tác không bị tắt hay đóng băng; chiều bắt buộc có mặt; số dư đúng chiều; tài khoản không bị đóng băng.

Một chứng từ chỉ sinh đúng một dòng sổ thì báo lỗi, vì một bút toán phải có ít nhất hai vế.

### 3.3 Làm tròn và kiểm cân

Tổng Nợ phải bằng tổng Có. Máy cho lệch tối đa **5 đơn vị nhỏ nhất của tiền tệ** với bút toán tay và phiếu thu chi (VND
không có số lẻ nên là 5 đồng), và **0,5** với mọi chứng từ khác. Lệch trong ngưỡng thì phần lệch được ghi thành một dòng
vào tài khoản làm tròn của công ty. Vượt ngưỡng thì chặn "Nợ và Có không bằng nhau". Riêng bút toán chênh lệch tỷ giá
do máy sinh được miễn kiểm này.

### 3.4 Huỷ, sửa, ghi lại

- **Huỷ (mặc định):** dòng cũ bị đánh dấu "đã huỷ", máy ghi thêm dòng đảo Nợ Có **cùng ngày với chứng từ gốc**, cũng đánh
  dấu đã huỷ. Báo cáo bỏ qua cả hai, như thể chứng từ chưa từng có. Huỷ cũng phải qua các lớp khoá theo ngày gốc.
- **Huỷ trong chế độ sổ bất biến:** dòng cũ để nguyên, dòng đảo **mang ngày huỷ** và không đánh dấu. Sổ của kỳ cũ giữ
  nguyên, việc huỷ hiện ở kỳ hiện tại. Kiểm khoá sổ theo ngày huỷ, nên huỷ được một chứng từ của kỳ đã khoá, miễn hôm nay
  nằm sau kỳ khoá. Demo tắt chế độ này.
- **Sửa (amend):** huỷ bản gốc rồi tạo bản mới trỏ về bản gốc. Bản mới ghi sổ lại từ đầu.
- **Ghi lại sổ (Repost Accounting Ledger):** khi cấu hình hay tài khoản đổi, chạy nền để ghi lại sổ cái và sổ công nợ của
  các chứng từ đã duyệt. Chỉ cho các loại chứng từ được liệt kê trong cài đặt (demo: hoá đơn bán, hoá đơn mua, bút toán
  tay, phiếu thu chi, phiếu nhập mua). Chặn với chứng từ thuộc kỳ đã kết chuyển.

### 3.5 Sổ công nợ (Payment Ledger Entry)

Sổ công nợ chỉ nhận các dòng sổ cái trên tài khoản phải thu và phải trả. Mỗi dòng có đối tác, tài khoản, chứng từ,
**chứng từ đối ứng**, hạn thanh toán và **số tiền có dấu**:

- với phải thu, số tiền = Nợ − Có; với phải trả, số tiền = Có − Nợ;
- vì vậy hoá đơn sinh số dương, thanh toán sinh số âm;
- dòng không trỏ vào hoá đơn nào thì trỏ vào chính chứng từ của nó (ví dụ tạm ứng chưa cấn trừ).

**Số còn nợ của một hoá đơn = tổng số tiền các dòng sổ công nợ trỏ vào hoá đơn đó.** Mỗi lần có thu, đối trừ, huỷ hay gỡ
đối trừ, máy tính lại tổng này (`update_voucher_outstanding`) rồi ghi vào hoá đơn cùng trạng thái mới. Hoá đơn không tự
giữ con số, nó chỉ chép từ sổ.

Khi huỷ, dòng cũ bị đánh dấu "gỡ" (`delinked`) và mọi truy vấn bỏ qua. Trong chế độ sổ bất biến thì ghi dòng đối ứng
mang ngày huỷ, như sổ cái.

Có hai báo cáo kiểm hai sổ có khớp nhau không: so sánh sổ cái với sổ công nợ, và các dòng sổ không hợp lệ.

**Ví dụ thật, hoá đơn ACC-SINV-2026-00179** (Đại lý cà phê Kim Ngân, lập 29/10/2026, hạn 28/11/2026):

| Chứng từ                     | Sổ cái                                                     | Sổ công nợ (trỏ vào 00179) |
| ---------------------------- | ---------------------------------------------------------- | -------------------------- |
| Hoá đơn ACC-SINV-2026-00179  | Nợ 1311 45.269.280; Có 5112 41.916.000; Có 33311 3.353.280 | +45.269.280                |
| Phiếu thu ACC-PAY-2026-00238 | Nợ 1122 27.162.000; Có 1311 27.162.000                     | −27.162.000                |
| **Còn nợ**                   |                                                            | **18.107.280**             |

Hoá đơn đang ở trạng thái "Đã trả một phần" (Partly Paid), đúng số còn nợ trên sổ.

---

## 4. Bút toán tay (Journal Entry)

Bút toán tay là chứng từ kế toán tự do: một bảng dòng, mỗi dòng một tài khoản, Nợ hoặc Có, đối tác nếu là tài khoản công
nợ, trung tâm chi phí, chiều, và có thể trỏ vào một hoá đơn, đơn hàng hay bút toán khác.

**Kiểm khi lưu và duyệt:**

- tài khoản cùng công ty; tài khoản phải thu, phải trả bắt buộc có đối tác đúng loại;
- một dòng không vừa Nợ vừa Có, không cả hai bằng 0; tổng Nợ bằng tổng Có lúc duyệt;
- dòng bằng tiền khác tiền công ty thì phải bật "đa tiền tệ" và ghi tỷ giá từng dòng;
- khách ghi Có hay nhà cung cấp ghi Nợ mà không trỏ hoá đơn nào thì máy nhắc đánh dấu "tạm ứng";
- trỏ vào hoá đơn hay đơn hàng thì phải cùng đối tác, cùng tài khoản; trỏ vào bút toán khác thì bút toán đó phải còn dòng
  chưa khớp;
- quá 100 dòng thì duyệt và huỷ chạy nền.

**18 loại bút toán**, nhưng mã nguồn chỉ đối xử riêng vài loại:

- _Bút toán đầu kỳ:_ ép cờ đầu kỳ (mục 13.5).
- _Bút toán ngân hàng:_ bắt buộc số và ngày séc hay uỷ nhiệm chi.
- _Phân bổ doanh thu, chi phí nhiều kỳ:_ do máy sinh (mục 15.2).
- _Chênh lệch tỷ giá:_ do máy sinh khi thanh toán khác tỷ giá hoá đơn; được miễn nhiều kiểm tra.
- _Đánh giá lại tỷ giá:_ do công cụ cuối kỳ sinh (mục 15.3).
- _Khấu hao:_ do phân hệ Tài sản sinh.
- _Bút toán kế toán định kỳ:_ cho doanh nghiệp không theo dõi kho liên tục, có nút tính chênh lệch giữa tài khoản kho và
  giá trị kho.
- _Ghi có, ghi nợ, chuyển tiền nội bộ, xoá nợ, tiền mặt, thẻ tín dụng, liên công ty:_ chỉ là nhãn để lọc và in.

**Đảo bút toán** (khác với huỷ): tạo một bút toán mới, ngày mới, đổi Nợ Có từng dòng, ghi rõ là bản đảo của bút toán
nào. Mỗi bút toán chỉ có một bản đảo. Dùng cho bút toán trích trước cuối tháng rồi đảo đầu tháng sau.

**Mẫu bút toán** (Journal Entry Template) chỉ để điền sẵn dòng. **Lặp định kỳ** (Auto Repeat) tự sinh bút toán theo lịch.

**Trên demo:** 30 bút toán đã duyệt. 14 khấu hao, 6 ngân hàng (rút, nộp tiền mặt, trả lương và bảo hiểm), 6 chênh lệch tỷ
giá, 2 đầu kỳ, 1 đánh giá lại tỷ giá, 1 bút toán thường. Ví dụ:

- **ACC-JV-2026-00001** (đầu kỳ, 30/9/2026, 12,034 tỷ): Nợ 2111, 2112, 2113, 2114, 2135 (nguyên giá tài sản); Có 2141,
  2143 (hao mòn); Có 33884 tài khoản tạm đầu kỳ. Ngày đầu kỳ là 30/9 chứ không phải 1/1, nghĩa là công ty bắt đầu dùng
  hệ thống giữa năm.
- **ACC-JV-2026-00011** (31/10/2026, 809.542.500, lương tháng 10): Nợ 622, 6271, 6411, 6421 chia theo từng trung tâm
  chi phí; Có 3382, 3383, 3384, 3386, 3335 và 334. Không có đối tác vì không đụng tài khoản công nợ.

---

## 5. Hoá đơn bán (Sales Invoice)

### 5.1 Bút toán

Hoá đơn có tài khoản phải thu (lấy từ khách, không có thì từ công ty, phải đúng loại Phải thu). Mỗi dòng hàng có tài
khoản doanh thu, tài khoản giá vốn, trung tâm chi phí, kho, và liên kết về đơn bán, phiếu giao.

Máy dựng bút toán theo thứ tự:

1. **Nợ phải thu** đủ tổng thanh toán (sau làm tròn tổng nếu có), gắn khách, hạn thanh toán, trỏ vào chính hoá đơn.
2. **Có thuế** từng dòng thuế.
3. **Có doanh thu** từng dòng hàng theo số tiền thuần. Hàng là tài sản cố định thì ghi bút toán thanh lý tài sản. Dịch vụ
   phân bổ nhiều kỳ thì Có doanh thu chưa thực hiện. Hoá đơn có "cập nhật kho" thì thêm bút toán giá vốn và kho.
4. Đảo khoản "hàng đã giao chưa có hoá đơn" nếu công ty bật cờ này (demo tắt).
5. Chênh lệch làm tròn của tổng thuần.
6. Chiết khấu, nếu bật hạch toán chiết khấu riêng: Nợ chiết khấu, Có doanh thu (demo tắt).
7. Điểm thưởng: Có phải thu, Nợ tài khoản quy đổi điểm.
8. **Bán lẻ tại quầy (POS):** với mỗi hình thức trả tiền, Nợ tiền, Có phải thu; thêm bút toán tiền thừa trả khách.
9. Xoá nợ nhỏ: Có phải thu, Nợ tài khoản xoá nợ. **Chỉ cho hoá đơn bán lẻ tại quầy.**
10. Làm tròn tổng thanh toán.

Giá vốn **không** nằm trong hoá đơn khi hàng đã đi qua phiếu giao. Phiếu giao đã ghi Nợ giá vốn, Có kho (báo cáo Kho mục
6). Hoá đơn ACC-SINV-2026-00179 ở trên chỉ có ba dòng vì vậy.

Tạm ứng đã cấn trừ cũng **không** nằm trong bút toán hoá đơn. Hoá đơn vẫn ghi Nợ đủ, phần tạm ứng được trừ bằng cách sửa
sổ công nợ của phiếu tạm ứng (mục 8).

**Ví dụ bán lẻ tại quầy, ACC-SINV-2026-00374** (quán Hoàn Kiếm, 469.800): Nợ 1311 469.800; Có 5113 435.000; Có 33311
34.800; rồi Nợ 1115 tiền mặt quán 343.440 và Có 1311 343.440; Nợ 1121 (ví điện tử, QR) 126.360 và Có 1311 126.360. Tức
hoá đơn ghi công nợ rồi tự thu luôn trong cùng chứng từ.

### 5.2 Còn nợ và trạng thái

Khi lưu, máy ước số còn nợ = tổng thanh toán − tạm ứng đã cấn − xoá nợ − đã trả tại quầy + tiền thừa. Sau khi duyệt, số
còn nợ được tính lại từ sổ công nợ (mục 3.5), và từ đó luôn chép theo sổ.

Trạng thái xét theo thứ tự: chuyển nội bộ, **Quá hạn**, **Đã trả một phần**, **Chưa trả**, đã có hoá đơn giảm trừ, hoá
đơn trả hàng, **Đã trả**. "Quá hạn" không chỉ so hạn cuối: nếu có lịch thanh toán nhiều đợt thì hoá đơn quá hạn khi số đã
trả nhỏ hơn tổng các đợt đã đến hạn. Một việc chạy nền hằng ngày chuyển hoá đơn sang Quá hạn.

**Trên demo:** 383 hoá đơn. Đã trả 190; chưa trả 165 (6,02 tỷ); quá hạn 21 (697 triệu); trả một phần 4; trả hàng 3.

### 5.3 Hoá đơn trả hàng, giảm trừ (credit note)

Là hoá đơn bán đánh dấu "trả hàng", số âm. Bút toán đảo chiều: Nợ doanh thu, Nợ thuế, Có phải thu.

- Mặc định hoá đơn trả hàng **tự giữ số còn nợ âm của nó**, rồi dùng công cụ đối trừ để cấn với hoá đơn gốc.
- Tắt cờ đó thì hoá đơn trả hàng trừ thẳng vào hoá đơn gốc. Máy tự bật lại cờ nếu số trả lớn hơn số hoá đơn gốc còn nợ.

**Trên demo:** ACC-SINV-2026-00380, −2.566.080: Nợ 5112 2.376.000; Nợ 33311 190.080; Có 1311 2.566.080. Cả ba hoá đơn
trả hàng đều không trỏ về hoá đơn gốc. Ở Việt Nam việc này thường làm bằng hoá đơn điều chỉnh hay hoá đơn thay thế theo
quy định hoá đơn điện tử, ERPNext không có khái niệm đó (mục 17).

### 5.4 Hạn mức công nợ và chặn khách

- **Hạn mức** lấy theo thứ tự: khách, nhóm khách, công ty.
- **Công nợ hiện tại** = số dư sổ cái của khách + giá trị đơn bán chưa lập hoá đơn + giá trị phiếu giao chưa lập hoá đơn.
- **Khi lưu** hoá đơn: chỉ cảnh báo. **Khi duyệt:** chặn thật, trừ người có vai trò "kiểm soát tín dụng" trong cài đặt.
  Chưa đặt vai trò đó thì ai cũng bị chặn. Cũng kiểm ở đơn bán, phiếu giao và bút toán tay.
- **Chặn nợ quá hạn:** tuỳ chọn, chặn khi khách có nợ quá hạn vượt ngưỡng, tính theo từng đợt đến hạn.
- Khách **tạm giữ** (on hold) đến một ngày, khách **tắt**, khách **đóng băng**: bị chặn lập chứng từ, trừ hoá đơn trả hàng.

**Trên demo:** 180 dòng hạn mức (300 triệu, 1,5 tỷ, 3 tỷ, 5 tỷ), tất cả đánh dấu bỏ qua kiểm ở bước đơn bán. Chưa đặt
vai trò kiểm soát tín dụng. Không bật chặn nợ quá hạn.

---

## 6. Hoá đơn mua (Purchase Invoice)

Hoá đơn mua có tài khoản phải trả (phải đúng loại Phải trả), số và ngày hoá đơn của nhà cung cấp, và có thể đánh dấu "đã
trả ngay" kèm tài khoản tiền.

Bút toán theo thứ tự:

1. **Có phải trả**, gắn nhà cung cấp, hạn thanh toán, trỏ vào chính hoá đơn.
2. **Nợ từng dòng hàng:**
   - hàng kho mà hoá đơn tự nhập kho: Nợ tài khoản kho;
   - hàng kho đã qua phiếu nhập: Nợ "hàng đã nhận chưa có hoá đơn" để xoá khoản phiếu nhập đã ghi. Tỷ giá hoá đơn khác
     tỷ giá phiếu nhập thì phần chênh vào lãi lỗ tỷ giá;
   - hàng không phải kho, dịch vụ: Nợ tài khoản chi phí; phân bổ nhiều kỳ thì Nợ chi phí trả trước;
   - tài sản cố định: Nợ tài khoản tài sản hoặc xây dựng dở dang, và tự tạo thẻ tài sản.
3. **Thuế:** Nợ hoặc Có theo "cộng" hay "trừ". Chỉ thuế có nhóm "Tổng" hoặc "Giá trị kho và Tổng" vào tài khoản thuế.
   Thuế nhóm "Giá trị kho" cộng vào giá hàng nhập (mục 12.3).
4. Thuế khấu trừ tại nguồn: cặp dòng riêng trên nhà cung cấp.
5. **Đã trả ngay:** Nợ phải trả, Có tiền, ngay trong hoá đơn.
6. Xoá nợ: Nợ phải trả, Có tài khoản xoá nợ. Khác bên bán, không giới hạn ở bán lẻ.
7. Làm tròn.

**Điểm riêng:**

- **Hoá đơn nhà cung cấp trùng:** tuỳ chọn, chặn hai hoá đơn cùng nhà cung cấp, cùng số trong một năm tài chính. Demo tắt,
  dù 74 trên 94 hoá đơn có ghi số.
- **Tạm giữ hoá đơn** đến một ngày: không chọn được để trả tiền.
- **Chặn nhà cung cấp** theo hoá đơn, theo thanh toán, hoặc cả hai.

**Ví dụ:** hoá đơn ACC-PINV-2026-00041 (Vận tải Bắc Nam Express, 16.927.000, không thuế): Nợ 6417 (trung tâm Kho vận),
Có 3311. Hoá đơn trả ngay ACC-PINV-2026-00094 (237,8 triệu): cùng một chứng từ có Nợ 1521, Có 3311, Nợ 3311, Có 1121.

**Trên demo:** 94 hoá đơn: đã trả 71, chưa trả 23 (1,38 tỷ), 27 trả ngay. Không có hoá đơn trả hàng hay tạm giữ.

---

## 7. Phiếu thu chi (Payment Entry)

Ba loại: **Thu**, **Chi**, **Chuyển nội bộ** giữa hai tài khoản tiền. Đối tác là khách, nhà cung cấp, nhân viên hoặc cổ
đông.

- **Thu:** chuyển từ tài khoản phải thu của khách sang tài khoản tiền. **Chi:** từ tài khoản tiền sang tài khoản phải trả.
  Tài khoản tiền tự điền từ tài khoản ngân hàng hay hình thức thanh toán được chọn.
- **Bảng phân bổ:** mỗi dòng trỏ vào một hoá đơn, đơn hàng, bút toán hay phiếu nhắc nợ, với số phân bổ. Khi lưu, máy đọc
  lại số còn nợ mới nhất từ sổ công nợ và không cho phân bổ vượt. Một phiếu trả được nhiều hoá đơn.
- **Phần chưa phân bổ** = số tiền − tổng phân bổ. Phần này ghi thành dòng công nợ không trỏ vào hoá đơn nào, tức là một
  khoản tạm ứng chờ cấn trừ.
- **Khấu trừ:** dòng ghi Nợ một tài khoản (phí ngân hàng, chiết khấu thanh toán, chênh lệch tỷ giá). Máy tự sinh dòng
  chênh lệch khi số chuyển đi khác số nhận về.
- **Thuế trên phiếu**, và thuế khấu trừ tại nguồn.
- **Chênh lệch tỷ giá đã thực hiện:** mỗi dòng phân bổ mang phần chênh, khi duyệt máy sinh một bút toán "chênh lệch tỷ
  giá" riêng.
- Duyệt được khi phần chênh còn lại bằng 0.

**Bút toán thu:** Nợ tiền; Có phải thu cho từng dòng phân bổ, trỏ vào hoá đơn tương ứng; thêm dòng cho phần chưa phân bổ,
khấu trừ và thuế. Phiếu chi ngược lại.

**Huỷ phiếu:** đảo sổ cái và sổ công nợ, huỷ bút toán tỷ giá kèm theo, trả lại các đợt thanh toán, gỡ khỏi bảng tạm ứng
của hoá đơn. Số còn nợ của hoá đơn tự tăng lại vì sổ công nợ mất khoản thu.

**Trên demo:** 239 phiếu đã duyệt: 196 phiếu thu (7,23 tỷ), 43 phiếu chi (2,72 tỷ), không có chuyển nội bộ. Cả 239 phiếu
đều để trống hình thức thanh toán nhưng có số tham chiếu (số uỷ nhiệm chi). Không phiếu nào có phần chưa phân bổ, trừ
phiếu tạm ứng theo đơn bán. Ví dụ phiếu chi ACC-PAY-2026-00232: Có 1121 16.927.000, Nợ 3311 trỏ vào hoá đơn mua 00041,
hoá đơn chuyển "Đã trả".

---

## 8. Tạm ứng (advance)

Tiền khách trả trước có hai nguồn: phiếu thu trỏ vào **đơn bán**, hoặc phiếu thu không trỏ vào gì. Cả hai đều vào sổ công
nợ thành một khoản âm của khách, chưa gắn hoá đơn. Đơn bán tự cập nhật "đã trả trước" và trạng thái tạm ứng.

**Khi lập hoá đơn:** máy tự (hoặc khi bấm "Lấy tạm ứng") điền bảng tạm ứng của hoá đơn từ các khoản mở của khách. Tổng tạm
ứng được trừ vào số còn nợ và vào lịch thanh toán.

**Khi duyệt hoá đơn:** máy tách dòng phân bổ của phiếu tạm ứng thành một dòng mới trỏ vào hoá đơn, rồi **xoá và ghi lại sổ
công nợ** của phiếu đó. **Sổ cái không đổi**, vì tiền vẫn nằm trên cùng tài khoản phải thu. Tạm ứng khác tỷ giá hoá đơn
thì sinh bút toán chênh lệch tỷ giá.

**Ví dụ thật, hoá đơn USD ACC-SINV-2026-00316** (Hanbit, 18/11/2026, 23.462,4 USD, tỷ giá 26.250):

1. Phiếu thu ACC-PAY-2026-00115 ngày 5/11: 7.038,72 USD theo tỷ giá 26.260, trỏ vào đơn bán SAL-ORD-2026-00142. Nợ 1123,
   Có 1312.
2. Khi duyệt hoá đơn, dòng phân bổ của phiếu thu đổi sang trỏ vào hoá đơn 00316, ghi nhớ nguồn là đơn bán.
3. Bút toán ACC-JV-2026-00029 (chênh lệch tỷ giá, 18/11): Nợ 1312 70.387,2 đồng, Có 5152 lãi tỷ giá 70.387,2 đồng. Lãi vì
   tiền nhận theo tỷ giá 26.260, cao hơn tỷ giá hoá đơn 26.250.
4. Hoá đơn còn nợ 16.423,68 USD. Lịch "Cọc 30 % - còn lại 30 ngày" chia trên số còn lại: đợt 1 4.927,1 USD hạn 18/11,
   đợt 2 11.496,58 USD hạn 18/12.

Số còn nợ trên hoá đơn USD tính bằng USD, tiền của tài khoản phải thu 1312. Tổng quy VND nằm ở cột riêng.

**Tạm ứng vào tài khoản riêng.** Công ty có cờ ghi tạm ứng vào tài khoản "người mua trả tiền trước" riêng (một khoản nợ
phải trả). Khi bật, phiếu thu trỏ vào đơn bán ghi Có tài khoản đó. Khi cấn với hoá đơn, máy ghi thêm cặp bút toán chuyển
từ tài khoản tạm ứng sang phải thu, ngày hiệu lực tuỳ cài đặt (ngày tạm ứng, ngày cũ hơn giữa hoá đơn và tạm ứng, hoặc
ngày đối trừ). Demo tắt cờ, tạm ứng nằm ngay trên 1311 và 1312. Cách đó giống cách kế toán Việt Nam theo dõi "người mua
trả tiền trước" trên chính tài khoản 131, rồi tách khi lên báo cáo.

---

## 9. Đối trừ và gỡ đối trừ

**Đối trừ thanh toán (Payment Reconciliation)** là công cụ, không lưu bản ghi. Chọn đối tác và tài khoản công nợ, máy liệt
kê bên trái các khoản thanh toán chưa cấn (phiếu thu chi, bút toán, hoá đơn trả hàng), bên phải các hoá đơn còn nợ.
Người dùng ghép từng cặp với số phân bổ. Máy:

- với phiếu thu chi hay bút toán: chỉ sửa bảng phân bổ và sổ công nợ, sổ cái không đổi (như mục 8);
- với hoá đơn trả hàng: sinh một bút toán tay loại "ghi có" cấn giữa hai hoá đơn, kèm bút toán tỷ giá nếu cần;
- tính lại số còn nợ và lịch thanh toán của các hoá đơn liên quan.

**Đối trừ tự động (Process Payment Reconciliation):** chạy nền theo bộ lọc, có nhật ký, có thể đặt lịch.

**Gỡ đối trừ (Unreconcile Payment):** chọn một phiếu thu chi hay bút toán, chọn hoá đơn muốn gỡ. Máy xoá liên kết, huỷ bút
toán tỷ giá đi kèm, hoá đơn nợ lại.

**Huỷ hoá đơn đã có thanh toán:** cài đặt mặc định (demo bật) tự gỡ liên kết thanh toán, khoản thu trở về thành tạm ứng
chưa cấn.

Demo chưa dùng đối trừ tự động hay gỡ đối trừ lần nào.

---

## 10. Điều khoản thanh toán, nhắc nợ, hình thức thanh toán

### 10.1 Điều khoản và lịch thanh toán

- **Điều khoản (Payment Term):** tỷ lệ của hoá đơn, cách tính hạn (số ngày sau ngày hoá đơn, số ngày sau cuối tháng, số
  tháng sau cuối tháng), hình thức thanh toán, chiết khấu trả sớm (phần trăm hay số tiền, hiệu lực bao nhiêu ngày).
- **Mẫu điều khoản (Payment Terms Template):** nhiều điều khoản, ví dụ cọc 30 % rồi 70 % sau 30 ngày. Có cờ bắt phiếu thu
  phân bổ theo từng đợt.
- **Lịch thanh toán** trên hoá đơn và đơn hàng: mỗi đợt có hạn, số tiền, đã trả, còn lại, chiết khấu. Tổng các đợt phải
  bằng tổng hoá đơn (lệch tối đa 0,1). Hạn của hoá đơn là hạn của đợt cuối. Hoá đơn mua tính hạn từ ngày hoá đơn của nhà
  cung cấp.
- **Chiết khấu trả sớm:** thu trước ngày hết hạn chiết khấu thì máy tạo sẵn dòng khấu trừ trên phiếu thu.

Một điểm dễ nhầm, thấy trên demo: hoá đơn 00179 đã thu 27.162.000 nhưng **dòng lịch thanh toán vẫn ghi còn đủ
45.269.280**. Lý do: lịch chỉ cập nhật khi phiếu thu chỉ rõ đợt nào, hoặc khi đi qua công cụ đối trừ. Trạng thái và báo
cáo tuổi nợ thì vẫn đúng vì chúng đọc sổ công nợ.

**Trên demo:** 6 mẫu ("Trả ngay", "Công nợ 15, 30, 45, 60 ngày", "Cọc 30 % - còn lại 30 ngày"), không có chiết khấu trả
sớm. Hoá đơn bán dùng mẫu 30 ngày nhiều nhất (178), 72 hoá đơn không có mẫu.

### 10.2 Nhắc nợ (Dunning)

Chọn các đợt quá hạn, tính lãi chậm trả = còn nợ × lãi suất năm / 365 × số ngày quá hạn, cộng phí nhắc. Mỗi lần nhắc tăng
một cấp. Phiếu nhắc **không ghi sổ**. Phí và lãi chỉ vào sổ khi khách trả bằng phiếu thu có dòng khấu trừ trỏ vào phiếu
nhắc. Phiếu nhắc tự chuyển "Đã xử lý" khi các đợt được trả.

Demo có một loại nhắc nợ (phí 0, lãi 0, tài khoản 7111), chưa có phiếu nhắc nào.

### 10.3 Hình thức thanh toán và yêu cầu thanh toán

**Hình thức thanh toán (Mode of Payment):** tiền mặt, ngân hàng hay chung, mỗi công ty một tài khoản mặc định. Chọn trên
phiếu thu chi hay hoá đơn bán lẻ thì máy điền tài khoản tiền. Demo có 9: séc, tiền mặt, thẻ, chuyển khoản (1121), hối
phiếu, ba quỹ tiền mặt của ba quán (1113 đến 1115), ví điện tử và QR (1121).

**Yêu cầu thanh toán (Payment Request):** gửi khách một yêu cầu trả tiền, có đường dẫn cổng thanh toán. Khi cổng báo đã trả
thì máy tạo phiếu thu. Tổng các yêu cầu không vượt số hoá đơn hay đơn hàng. Demo không dùng.

---

## 11. Ngân hàng

- **Ngân hàng (Bank)** và **tài khoản ngân hàng (Bank Account):** mỗi tài khoản ngân hàng của công ty nối đúng một tài
  khoản sổ cái. Tài khoản ngân hàng của khách, nhà cung cấp cũng khai được. Demo: Phương Nam VND → 1121 (mặc định),
  Thủ Đô VND → 1122, Phương Nam USD → 1123.
- **Dòng sao kê (Bank Transaction):** ngày, tiền vào, tiền ra, số tham chiếu, đối tác, phí. Trạng thái: chờ, chưa khớp,
  đã khớp. Mỗi dòng sao kê ghép với một hay nhiều chứng từ (phiếu thu chi, bút toán, hoá đơn). Ghép đủ thì chứng từ nhận
  **ngày tiền về thật (`clearance_date`)**.
- **Nhập sao kê:** từ CSV, Excel hoặc định dạng MT940, với bảng ánh xạ cột khai ở từng ngân hàng.
- **Công cụ đối chiếu ngân hàng:** với mỗi dòng sao kê chưa khớp, máy gợi ý chứng từ khớp theo số tiền, số tham chiếu, đối
  tác, ngày. Người dùng ghép chứng từ có sẵn, hoặc **tạo luôn** phiếu thu chi, bút toán hay chuyển nội bộ từ dòng sao kê.
  Có chế độ tự ghép.
- **Báo cáo đối chiếu:** số dư sổ so với số dư ngân hàng, liệt kê chứng từ chưa có ngày tiền về.

Demo chưa nhập sao kê nào, không chứng từ nào có ngày tiền về. Bảng "Bank Clearance" (công cụ nhập tay ngày tiền về, kiểu
cũ) không có trong cơ sở dữ liệu của demo.

---

## 12. Thuế

### 12.1 Mẫu thuế và dòng thuế

Mẫu thuế bán và mẫu thuế mua là danh sách dòng thuế. Mỗi dòng có tài khoản thuế, trung tâm chi phí, thuế suất và **cách
tính**:

- **Số cố định:** gõ tay, chia xuống từng dòng hàng theo tỷ lệ tiền.
- **Trên tổng thuần:** thuế suất × tiền thuần từng dòng hàng. Đây là cách VAT thông thường.
- **Trên thuế của dòng trước:** thuế suất × tiền thuế của một dòng thuế phía trên.
- **Trên tổng đến dòng trước:** thuế suất × (tiền thuần + các thuế đến dòng đó). Dùng cho thuế chồng thuế, ví dụ VAT tính
  trên giá đã có thuế tiêu thụ đặc biệt.
- **Theo số lượng:** số tiền × số lượng, cho thuế tính theo lít hay theo cái.

Thuế mua có thêm "cộng" hay "trừ" và **nhóm** (mục 12.3). Mẫu đánh dấu mặc định được điền sẵn vào chứng từ mới.

**Giá đã gồm thuế.** Dòng thuế đánh dấu "đã gồm trong giá in" thì máy giải ngược ra tiền thuần: thuần = (giá − phần thuế
cố định) / (1 + tổng thuế suất). Phần lệch do làm tròn ở tổng được chỉnh lại, tối đa nửa đơn vị tiền.

**Chiết khấu:** trên tổng thuần (thuế tính sau chiết khấu) hoặc trên tổng thanh toán (chiết khấu trừ cuối rồi chia ngược
xuống tiền thuần từng dòng). Chiết khấu thanh toán thì chỉ trừ tổng, không đổi thuế.

**Thuế xuống từng dòng hàng.** Máy lưu riêng từng cặp dòng hàng và dòng thuế: thuế suất, tiền chịu thuế, tiền thuế. Tổng
các dòng luôn khớp tổng thuế nhờ dồn sai số làm tròn. Đây là nguồn đúng để làm bảng kê hoá đơn theo thuế suất.

### 12.2 Thuế theo mặt hàng, nhóm thuế, luật chọn thuế

- **Thuế theo mặt hàng (Item Tax Template):** gắn vào mặt hàng hay nhóm hàng, có ngày hiệu lực và khoảng giá. Ghi đè thuế
  suất của mẫu thuế cho riêng mặt hàng đó, hoặc đánh dấu "không áp dụng". Một chứng từ dùng mẫu "VAT 8 %" vẫn có dòng
  hàng 5 % hay 0 % mà không đổi mẫu. Hợp với Việt Nam, nơi một hoá đơn hay có hàng nhiều thuế suất.
- **Nhóm thuế (Tax Category):** nhãn gắn trên khách, nhà cung cấp, địa chỉ và chứng từ, để chọn mẫu thuế hay thuế mặt hàng
  khác nhau. Ví dụ "xuất khẩu" và "trong nước".
- **Luật chọn thuế (Tax Rule):** chọn mẫu thuế tự động theo khách, nhóm khách, mặt hàng, nhóm thuế, địa chỉ, ngày. Luật
  khớp nhiều điều kiện hơn thắng, hoà thì theo độ ưu tiên.

Demo không dùng cả ba thứ này, chỉ dùng mẫu thuế và mẫu mặc định "Bán ra - VAT 8 %".

### 12.3 Thuế mua: vào tài khoản thuế hay vào giá hàng

Mỗi dòng thuế mua có một nhóm:

- **Tổng:** cộng vào số phải trả, ghi Nợ tài khoản thuế. Đây là **VAT đầu vào được khấu trừ**.
- **Giá trị kho:** không cộng vào số phải trả, mà cộng vào giá hàng nhập. Dùng cho chi phí phân bổ vào giá.
- **Giá trị kho và Tổng:** cộng vào cả hai. Hợp với thuế nhập khẩu hay VAT **không** được khấu trừ.

Dòng "trừ" dùng cho thuế khấu trừ tại nguồn.

### 12.4 Thuế khấu trừ tại nguồn (Tax Withholding)

Bên trả tiền giữ lại một phần để nộp thay, có ngưỡng từng lần và ngưỡng luỹ kế. Cơ chế dựng theo thuế TDS của Ấn Độ. Có
thể dùng cho thuế nhà thầu hay khấu trừ thuế thu nhập cá nhân, nhưng chưa kiểm có hợp luật Việt Nam không. Demo không
dùng.

### 12.5 Thuế trên demo

| Mẫu                                  | Dòng thuế                          | Tài khoản                                     |
| ------------------------------------ | ---------------------------------- | --------------------------------------------- |
| Bán ra VAT 8 % (mặc định), 10 %, 5 % | Trên tổng thuần, giá chưa gồm thuế | 33311 Thuế GTGT đầu ra                        |
| Xuất khẩu VAT 0 %                    | Trên tổng thuần                    | 33311                                         |
| Mua vào VAT 5 %, 8 %, 10 %           | Trên tổng thuần, nhóm Tổng, cộng   | 1331 GTGT được khấu trừ của hàng hoá, dịch vụ |
| Mua tài sản VAT 10 %                 | Trên tổng thuần, nhóm Tổng, cộng   | 1332 GTGT được khấu trừ của tài sản cố định   |

VAT đầu vào và đầu ra đi riêng tài khoản, VAT đầu vào không vào giá hàng. Trong năm 2026, 33311 phát sinh Có 641,1 triệu,
1331 phát sinh Nợ chỉ 21,5 triệu. Chênh lệch lớn có thể do dữ liệu mẫu ít hoá đơn mua có thuế. Tôi chưa kiểm.

---

## 13. Khoá sổ

### 13.1 Khoá theo ngày

Công ty có "ngày khoá sổ" và một vai trò được phép. Mọi bút toán có ngày hạch toán từ ngày khoá trở về trước bị chặn,
trừ người có vai trò đó. **Tài khoản quản trị cao nhất (Administrator) luôn bị chặn**, vì nó có mọi vai trò nên sẽ lách
được nếu không cấm riêng. Kiểm cả khi ghi và khi huỷ. Demo chưa đặt ngày khoá.

### 13.2 Kỳ kế toán (Accounting Period)

Một khoảng ngày và danh sách **loại chứng từ** bị đóng trong khoảng đó, kèm một vai trò được miễn. Ví dụ đóng hoá đơn bán
và phiếu kho tháng 10 nhưng vẫn cho bút toán tay để điều chỉnh. Kỳ không được trùng nhau, không tạo cho tương lai. Demo
không có.

### 13.3 Phiếu kết chuyển cuối kỳ (Period Closing Voucher)

Chạy cuối kỳ hay cuối năm để đưa lãi lỗ về vốn.

- **Điều kiện:** kỳ bắt đầu ngay sau kỳ đã kết chuyển trước (hoặc đầu năm tài chính); kỳ trước đã xong; không còn bút
  toán chưa kết chuyển ở trước kỳ; chưa có phiếu kết chuyển nào muộn hơn. Tài khoản nhận là một tài khoản lá thuộc Vốn
  hoặc Nợ phải trả. Công ty có kế toán kho liên tục thì số dư tài khoản kho phải khớp báo cáo giá trị kho.
- **Bút toán:** với mỗi tổ hợp trung tâm chi phí, dự án, sổ tài chính, chiều, và mỗi tài khoản lãi lỗ có số dư: một dòng
  đảo về 0. Phần chênh của tổ hợp đó vào **một dòng** ở tài khoản nhận: Nợ nếu lỗ, Có nếu lãi. Ví dụ trong bộ test:
  doanh thu 400, giá vốn 600 thì phiếu ghi Có giá vốn 600, Nợ doanh thu 400, Nợ tài khoản nhận 200.
- **Bảng số dư đóng sổ (Account Closing Balance):** máy lưu số dư cuối kỳ của mọi tài khoản theo từng tổ hợp. Báo cáo đọc
  bảng này thay vì cộng lại cả sổ cái từ đầu.
- **Sau khi duyệt:** không ai ghi hay huỷ được bút toán có ngày trong kỳ đã kết chuyển, không có vai trò miễn trừ. Cũng
  không tạo được bút toán đầu kỳ nữa. Muốn sửa phải huỷ phiếu kết chuyển, mà chỉ huỷ được phiếu mới nhất.

So với Việt Nam: kế toán Việt Nam kết chuyển doanh thu và chi phí sang 911, rồi kết chuyển 911 sang 421, và cần nhìn thấy
sổ 911. ERPNext đi thẳng từ các tài khoản lãi lỗ sang một tài khoản, không có bước 911.

Demo chưa kết chuyển kỳ nào. Năm 2025 và 2026 đều còn mở.

### 13.4 Sổ bất biến (Immutable Ledger)

Đã nói ở mục 3.4: huỷ ghi dòng đảo theo ngày huỷ thay vì đánh dấu dòng cũ. Kết hợp với phiếu kết chuyển, kỳ cũ không bao
giờ đổi số, mọi sửa sai hiện ở kỳ hiện tại.

### 13.5 Số dư đầu kỳ khi bắt đầu dùng

- **Bút toán đầu kỳ:** tài khoản bảng cân đối, cờ đầu kỳ, đối ứng với tài khoản tạm. Không được trên tài khoản lãi lỗ.
- **Công cụ tạo hoá đơn đầu kỳ:** nhập hàng loạt hoá đơn bán, mua còn nợ. Máy tạo hoá đơn thật (cờ đầu kỳ, không cập nhật
  kho, một dòng hàng ghi vào tài khoản tạm), nên công nợ đầu kỳ hiện đúng trong báo cáo tuổi nợ và đối trừ được như hoá
  đơn thường.
- **Tồn kho đầu kỳ:** bằng phiếu kiểm kê (báo cáo Kho mục 7.4).
- Nhập xong, tài khoản tạm phải về 0. Trên demo, tài khoản tạm 33884 có Nợ = Có = 23.348.635.723 trên 87 dòng, đã về 0.

---

## 14. Báo cáo

### 14.1 Sổ chi tiết và bảng cân đối số phát sinh

- **Sổ cái chi tiết (General Ledger):** lọc theo tài khoản, đối tác, chứng từ, trung tâm chi phí, dự án, chiều; nhóm theo
  chứng từ, tài khoản hay đối tác; có dòng số dư đầu kỳ; xem được bằng tiền khác.
- **Bảng cân đối số phát sinh (Trial Balance):** sáu cột: số dư đầu Nợ, Có; phát sinh Nợ, Có; số dư cuối Nợ, Có. Số dư đầu
  lấy từ bảng số dư đóng sổ gần nhất cộng phát sinh từ đó. Năm 2026 trên demo: phát sinh Nợ = Có = 77.630.242.095,35.

### 14.2 Báo cáo kết quả kinh doanh và bảng cân đối kế toán

Cả hai lấy các tài khoản lá theo gốc, cộng sổ cái theo kỳ, cộng dồn lên cha.

- **Lãi lỗ (Profit and Loss):** doanh thu trừ chi phí, bỏ qua bút toán kết chuyển để lợi nhuận kỳ không bị xoá. Theo
  tháng, quý, nửa năm, năm; có xem tăng trưởng và biên lợi nhuận.
- **Bảng cân đối (Balance Sheet):** tài sản, nợ, vốn lấy từ đầu đến cuối kỳ. Lợi nhuận chưa kết chuyển hiện thành dòng
  "lãi lỗ tạm tính" = tài sản − (nợ + vốn), để bảng cân.

**Năm 2026 trên demo:**

- Doanh thu 10.855.989.799; chi phí 7.201.377.656,52; lợi nhuận 3.654.612.142,48.
- Tài sản 40.574.856.114,08 = nợ 8.198.621.900 + vốn 28.721.622.071,60 + lãi tạm tính 3.654.612.142,48. Lãi tạm tính
  đúng bằng lợi nhuận vì chưa kết chuyển.

### 14.3 Lưu chuyển tiền tệ (Cash Flow)

Phương pháp gián tiếp, **phân loại theo loại tài khoản**:

- Hoạt động kinh doanh: lợi nhuận, cộng lại khấu hao, thay đổi phải thu, phải trả, hàng tồn, và "thay đổi các tài khoản
  bảng cân đối khác".
- Đầu tư: chỉ tài khoản loại Tài sản cố định.
- Tài chính: chỉ tài khoản loại Vốn.

Hệ quả: **vay ngân hàng** (tài khoản nợ không có loại riêng) rơi vào hoạt động kinh doanh, không vào hoạt động tài chính
như mẫu B03 của Việt Nam. Muốn đúng phải dùng mẫu báo cáo (mục 14.4).

Năm 2026 trên demo: lợi nhuận 3.654.612.142; khấu hao +31.883.889; phải thu −980.844.787; phải trả −244.558.900; hàng
tồn −19.627.832; tài khoản khác +841.938.649; tiền thuần từ kinh doanh 3.283.403.160. Đầu tư và tài chính bằng 0. Tiền
đầu kỳ 13.011.850.000, cuối kỳ 16.295.253.160.

### 14.4 Mẫu báo cáo tài chính (Financial Report Template)

Bản ERPNext này có công cụ tự dựng báo cáo tài chính. Mỗi mẫu là một bảng dòng, mỗi dòng có:

- mã dòng, tên hiển thị, thụt lề, kiểu chữ, ẩn khi rỗng, đổi dấu;
- **nguồn số liệu:**
  - _Dữ liệu tài khoản:_ điều kiện lọc trên **bất kỳ cột nào** của tài khoản (số hiệu bắt đầu bằng 111, nhóm báo cáo bằng
    "Phải thu thương mại"…), lồng "và", "hoặc";
  - _Công thức:_ cộng trừ các mã dòng khác, kiểu "100 = 110 + 120 + 130", có phát hiện vòng lặp;
  - _Hàm tuỳ biến:_ gọi một hàm của máy chủ;
  - dòng trống, ngắt cột, ngắt mục;
- **loại số:** số dư đầu, số dư cuối, hay phát sinh trong kỳ.

Có sẵn sáu mẫu (bảng cân đối, lãi lỗ, lưu chuyển tiền tệ theo chuẩn quốc tế; hai mẫu dạng cột; phân tích chỉ số). Không
có mẫu Việt Nam.

**Dựng B01, B02, B03 được không:** về kỹ thuật phần lớn là được: lọc theo số hiệu tài khoản, công thức theo mã số chỉ
tiêu. Chỗ vướng là các chỉ tiêu phải **tách số dư theo từng đối tác**. Ví dụ "Phải thu ngắn hạn của khách hàng" (mã 131)
lấy tổng các khách dư Nợ của 131, còn "Người mua trả tiền trước" (mã 312) lấy tổng các khách dư Có của cùng tài khoản.
Mẫu báo cáo chỉ lấy số dư của cả tài khoản, nên chỗ này phải viết hàm tuỳ biến. Tách ngắn hạn, dài hạn trong cùng một
tài khoản cũng vậy. Tôi chưa dựng thử.

### 14.5 Công nợ

- **Tuổi nợ phải thu, phải trả (Accounts Receivable, Payable):** đọc sổ công nợ. Mỗi chứng từ gốc một dòng: đã lập, đã
  trả, giảm trừ, còn nợ. Tuổi tính theo ngày hạch toán hoặc **hạn thanh toán** (mặc định), khoảng mặc định 30, 60, 90,
  120 ngày. Khoản chưa đến hạn có tuổi âm. Tạm ứng chưa cấn là dòng âm riêng. Có thể tách theo từng đợt thanh toán.
- **Bản tổng hợp theo đối tác**, có cột tạm ứng chưa phân bổ và so với số dư sổ cái.
- **Sổ chi tiết theo khách, nhà cung cấp:** số dư đầu, phát sinh nợ, đã trả, trả hàng, số dư cuối, đọc từ sổ cái.
- **Số dư hạn mức:** hạn mức, công nợ hiện tại (gồm đơn và phiếu giao chưa lập hoá đơn), còn được nợ.

**Trên demo, tuổi nợ phải thu ngày 27/11/2026:** 196 dòng, còn nợ 8.584.442.166,4. Chưa đến hạn 8.005.136.630,4; 0–30
ngày 441.893.496; 31–60 ngày 4.469.040; 61–90 ngày 132.943.000. Phải trả: 23 dòng, 1.376.766.100.

Trong 196 dòng có hai dòng của bút toán đánh giá lại tỷ giá ACC-JV-2026-00026: −1.886.539,2 (Busan Morning) và +967.075,2
(Southern Cross). Bút toán đánh giá lại ghi trên tài khoản phải thu mà không trỏ vào hoá đơn, nên hiện thành dòng công
nợ lẻ. Người đọc báo cáo tuổi nợ dễ hiểu nhầm là một khoản thu hay khoản nợ.

### 14.6 Bán, mua, lãi gộp, thuế

- **Bảng kê bán, bảng kê mua (Sales, Purchase Register):** mỗi hoá đơn một dòng, doanh thu tách theo tài khoản doanh thu,
  thuế tách theo tài khoản thuế. Bản theo **từng dòng hàng** đọc phần thuế xuống từng dòng (mục 12.1).
- **Lãi gộp (Gross Profit):** theo hoá đơn, mặt hàng, nhóm hàng, khách, khu vực, nhân viên bán, trung tâm chi phí… Giá
  vốn lấy từ sổ kho.
- **Báo cáo thuế:** chỉ có tờ khai VAT của UAE và báo cáo kiểm VAT của Nam Phi, đều chỉ chạy cho công ty ở nước đó.
  **Không có tờ khai 01/GTGT** hay bảng kê hoá đơn mua vào, bán ra của Việt Nam. Nguyên liệu để tự dựng đã có: tài khoản
  33311, 1331, 1332, thuế xuống từng dòng hàng, thuế suất trên dòng thuế.

---

## 15. Phần nâng cao

### 15.1 Ngân sách (Budget)

Mỗi ngân sách gắn một tài khoản, một trung tâm chi phí hay dự án, một hay nhiều năm tài chính, chia theo tháng, quý,
nửa năm hay năm. Khi vượt, hành động là **Chặn**, **Cảnh báo** hay **Bỏ qua**, đặt riêng cho cả năm và cho luỹ kế đến
tháng, và riêng cho ba chỗ: yêu cầu vật tư, đơn mua, chi phí thực tế. Chi phí thực tế được kiểm **mỗi khi ghi một dòng
sổ cái**, nên chặn được ở mọi chứng từ. Người có vai trò ngoại lệ thì "Chặn" hạ thành "Cảnh báo". Có báo cáo chênh lệch
ngân sách và có lập phiên bản sửa ngân sách.

Demo: 6 ngân sách cho 2025 và 2026 (6418 ở Kinh doanh Miền Nam 900 triệu, Miền Bắc 500 triệu; 6428 ở Văn phòng 600
triệu), chia đều theo tháng. Chi phí thực tế vượt thì cảnh báo. Cả 6 ngân sách đều tắt cờ áp dụng cho yêu cầu vật tư và
đơn mua, nên hành động "Chặn" đặt sẵn cho hai loại này không có hiệu lực (kiểm lại 2026-12-04, xem
[báo cáo Mua hàng](erpnext-mua-hang.md)).

### 15.2 Doanh thu, chi phí phân bổ nhiều kỳ (deferred)

Bật trên dòng hàng của hoá đơn, kèm ngày bắt đầu, kết thúc dịch vụ. Hoá đơn bán ghi Có doanh thu chưa thực hiện thay vì
doanh thu, hoá đơn mua ghi Nợ chi phí trả trước. Cuối mỗi tháng một việc chạy nền chuyển phần của tháng sang doanh thu
hay chi phí, theo số ngày hoặc chia đều theo tháng. Kỳ cuối lấy phần còn lại. Ghi thẳng sổ cái hoặc qua bút toán tay.

Demo có một lần chạy cho tháng 10/2026 nhưng chưa có bút toán phân bổ nào.

### 15.3 Đa tiền tệ

- **Tỷ giá (Currency Exchange):** bảng tỷ giá theo ngày, riêng cho mua và bán. Máy lấy tỷ giá gần nhất trước ngày giao
  dịch, quá số ngày cho phép thì không dùng. Không có thì lấy nghịch đảo của chiều ngược, cuối cùng hỏi nhà cung cấp tỷ
  giá bên ngoài. Demo: 761 tỷ giá USD/VND từ 1/12/2024 (25.370) đến 31/12/2026 (26.100).
- **Ba đồng tiền trên dòng sổ:** tiền công ty, tiền tài khoản, tiền giao dịch. Tài khoản phải thu, phải trả, ngân hàng có
  thể bằng ngoại tệ.
- **Chênh lệch đã thực hiện:** khi thanh toán khác tỷ giá hoá đơn, máy sinh bút toán chênh lệch tỷ giá (mục 7 và 8).
- **Đánh giá lại cuối kỳ (Exchange Rate Revaluation):** duyệt mọi tài khoản tài sản, nợ, vốn bằng ngoại tệ (trừ tài khoản
  kho), theo từng đối tác. Chênh lệch = số dư ngoại tệ × tỷ giá mới − số dư đang ghi bằng VND. Bút toán ghi lại chính tài
  khoản theo tỷ giá mới, đối ứng với tài khoản chênh lệch chưa thực hiện. Có nút đảo bút toán đầu kỳ sau. Có thể đặt lịch
  tự chạy.

**Ví dụ thật, ACC-ERR-2026-00001** (31/10/2026, tỷ giá mới 26.300), bút toán ACC-JV-2026-00026:

| Tài khoản, đối tác    | Số dư ngoại tệ | Ghi theo tỷ giá mới | Bỏ số đang ghi     | Chênh lệch      |
| --------------------- | -------------- | ------------------- | ------------------ | --------------- |
| 1123 tiền gửi USD     | 197.787,31 USD | Nợ 5.201.806.253    | Có 5.218.425.440,4 | lỗ 16.619.187,4 |
| 1312 Busan Morning    | 26.950,56 USD  | Nợ 708.799.728      | Có 710.686.267,2   | lỗ 1.886.539,2  |
| 1312 Southern Cross   | 13.815,36 USD  | Có 363.343.968      | Nợ 364.311.043,2   | lãi 967.075,2   |
| 413 chênh lệch tỷ giá |                | Nợ 17.538.651,4     |                    |                 |

So với Việt Nam: theo Thông tư 200, chênh lệch đánh giá lại các khoản mục tiền tệ cuối năm ghi vào 413 rồi kết chuyển
sang doanh thu tài chính (515) hoặc chi phí tài chính (635), không đảo lại đầu kỳ sau. ERPNext để nguyên ở 413 và đảo.
Điểm này cần kế toán xác nhận theo Thông tư 99/2025 trước khi thiết kế.

### 15.4 Tài sản cố định

Nhóm tài sản (Asset Category) khai tài khoản nguyên giá, hao mòn, chi phí khấu hao, xây dựng dở dang. Thẻ tài sản có
phương pháp khấu hao (đường thẳng, số dư giảm dần, thủ công), số kỳ, giá trị thu hồi, nhiều sổ tài chính, lịch khấu hao.

- **Mua:** hoá đơn mua hàng là tài sản ghi Nợ nguyên giá hoặc dở dang, tự tạo thẻ tài sản.
- **Khấu hao:** bút toán "khấu hao", Nợ chi phí khấu hao, Có hao mòn, chạy theo lịch.
- **Bán hay thanh lý:** Có nguyên giá, Nợ hao mòn, chênh lệch với giá bán vào tài khoản thanh lý. Huỷ bỏ (scrap) là
  thanh lý với giá 0.
- Còn có sửa chữa, vốn hoá, điều chỉnh giá trị, điều chuyển, bảo trì.

Demo: 22 thẻ tài sản (tài khoản demo không đọc được chi tiết), 14 bút toán khấu hao.

### 15.5 Hợp đồng định kỳ, liên công ty, cổ đông

- **Hợp đồng định kỳ (Subscription):** tự sinh hoá đơn bán hay mua theo chu kỳ, trả trước hay trả sau. Demo không dùng.
- **Liên công ty:** khách, nhà cung cấp đánh dấu là công ty nội bộ. Từ hoá đơn bán của công ty này sinh hoá đơn mua cho
  công ty kia, có bút toán liên công ty, báo cáo hợp nhất theo cột từng công ty. Tôi chưa thấy bút toán loại trừ nội bộ tự
  động khi hợp nhất.
- **Cổ đông:** sổ cổ đông, phát hành, mua lại, chuyển nhượng cổ phần, có sinh bút toán. Demo có 3 cổ đông, chưa có giao
  dịch.

---

## 16. Demo đang dùng gì

Đếm dòng sổ cái theo loại chứng từ (chưa dòng nào bị huỷ): phiếu kho 3.026, hoá đơn bán 1.105, phiếu giao 645, phiếu thu
chi 487, hoá đơn mua 247, bút toán tay 102, phiếu nhập mua 22, kiểm kê 10, nhận hàng gia công 4. Sổ công nợ: hoá đơn bán
392 dòng, phiếu thu chi 248, hoá đơn mua 121, bút toán tay 10.

Những gì một doanh nghiệp vừa như Mộc Lam dùng thật:

- hệ thống tài khoản riêng của Việt Nam, đặt tay toàn bộ tài khoản mặc định;
- hoá đơn bán qua đơn bán và phiếu giao, bán lẻ tại quầy cho chuỗi quán;
- thuế GTGT 0, 5, 8, 10 % bằng mẫu thuế, mặc định 8 %;
- phiếu thu chi trỏ vào hoá đơn, có số uỷ nhiệm chi;
- điều khoản thanh toán 15 đến 60 ngày, cọc 30 % cho khách xuất khẩu;
- tạm ứng theo đơn bán, hoá đơn và phiếu thu bằng USD, chênh lệch tỷ giá, đánh giá lại cuối tháng;
- trung tâm chi phí theo bộ phận, quán, vùng, và phân bổ chi phí ban giám đốc;
- một chiều "Kênh bán", ngân sách chi phí bán hàng và quản lý;
- tài sản cố định và khấu hao, bút toán lương hằng tháng bằng tay;
- số dư đầu kỳ bằng bút toán đầu kỳ qua tài khoản tạm.

Những gì demo **chưa** dùng: khoá sổ theo ngày, kỳ kế toán, kết chuyển cuối kỳ, sổ bất biến, sao kê và đối chiếu ngân
hàng, nhắc nợ, đối trừ tự động, thuế theo mặt hàng, luật chọn thuế, phân bổ nhiều kỳ, hợp đồng định kỳ.

---

## 17. Những chỗ ERPNext không khớp với Việt Nam

1. **Hệ thống tài khoản:** không có bộ Việt Nam. Phải tự khai theo Thông tư 200 hoặc Thông tư 99/2025, rồi tự đặt các tài
   khoản mặc định vì máy tìm theo tên tiếng Anh.
2. **Kết chuyển qua 911:** không có. ERPNext đi thẳng sang một tài khoản vốn.
3. **Báo cáo tài chính B01, B02, B03, B09:** không có mẫu. Tự dựng được phần lớn bằng mẫu báo cáo, trừ chỉ tiêu tách số dư
   theo từng đối tác (131 dư Nợ và dư Có, 331 tương tự) và tách ngắn hạn, dài hạn.
4. **Lưu chuyển tiền tệ:** phân loại theo loại tài khoản, vay ngân hàng rơi vào hoạt động kinh doanh.
5. **Thuế GTGT:** không có tờ khai 01/GTGT, bảng kê hoá đơn mua vào, bán ra. Không có khái niệm hàng "không chịu thuế" khác
   với "thuế suất 0 %", phải tự quy ước bằng mẫu thuế hay thuế theo mặt hàng.
6. **Hoá đơn điện tử:** không có. Ở Việt Nam hoá đơn bán phải phát hành điện tử qua nhà cung cấp dịch vụ, có mã của cơ
   quan thuế, có quy trình điều chỉnh, thay thế. Hoá đơn trả hàng của ERPNext không thay được việc đó.
7. **Chênh lệch tỷ giá cuối kỳ:** ERPNext để ở 413 và đảo đầu kỳ sau, khác cách kết chuyển sang 515, 635 cuối năm.
8. **Sổ sách theo mẫu:** không có sổ nhật ký chung, sổ cái theo mẫu S03a, S03b. Báo cáo sổ cái chi tiết gần giống nhưng
   không đúng mẫu.
9. **Thuế khấu trừ tại nguồn:** dựng cho Ấn Độ, chưa rõ dùng được cho thuế nhà thầu hay thuế thu nhập cá nhân.

---

## 18. Đối chiếu với erp2 và các điểm cần chủ dự án chốt

**erp2 hiện có:** chưa có gì về kế toán. Không tài khoản, không sổ, không thuế, không hoá đơn, không phiếu thu chi. Danh mục
khách hàng đã có hạn mức công nợ và số ngày được nợ, chưa có gì đọc hai ô đó.

**Tối thiểu để bán hàng có kế toán** (theo cách ERPNext làm):

1. **Hệ thống tài khoản** dạng cây, có cờ "loại tài khoản" để mã nguồn biết đâu là phải thu, phải trả, tiền, thuế, kho,
   doanh thu, giá vốn. Tài khoản mặc định ở cấp công ty, ghi đè ở khách, nhà cung cấp, mặt hàng, nhóm hàng.
2. **Sổ cái** chỉ ghi qua một đường chung, có kiểm cân, làm tròn, khoá sổ, không sửa, huỷ bằng bút toán đảo.
3. **Sổ công nợ** để tính còn nợ, trạng thái hoá đơn và tuổi nợ.
4. **Hoá đơn bán, hoá đơn mua**, có thuế theo mẫu và theo mặt hàng.
5. **Phiếu thu chi** trỏ vào nhiều hoá đơn, có phần chưa phân bổ làm tạm ứng, và **đối trừ**.
6. **Điều khoản thanh toán** để có hạn nợ và quá hạn. Hạn mức công nợ dùng ô đã có trên khách hàng.
7. **Số dư đầu kỳ:** bút toán đầu kỳ và hoá đơn đầu kỳ.
8. **Báo cáo:** sổ cái chi tiết, bảng cân đối số phát sinh, tuổi nợ, bảng kê hoá đơn theo thuế suất.

**Các quyết định chỉ chủ dự án chốt được:**

| Câu hỏi                  | Lựa chọn và hệ quả                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chế độ kế toán           | Thông tư 200 hay Thông tư 99/2025 (demo theo Thông tư 99/2025); doanh nghiệp nhỏ có thể theo Thông tư 133. Quyết định bộ tài khoản gốc và mẫu báo cáo                 |
| Huỷ chứng từ             | Đánh dấu huỷ và đảo cùng ngày (kỳ cũ đổi số), hay sổ bất biến: đảo theo ngày huỷ (kỳ cũ giữ nguyên). Tôi nghiêng về sổ bất biến vì erp2 đã coi trọng nhật ký thay đổi |
| Khoá sổ                  | Chỉ khoá theo ngày, hay thêm khoá theo kỳ và loại chứng từ, và kết chuyển cuối kỳ có chặn cứng                                                                        |
| Kết chuyển               | Qua 911 như thói quen Việt Nam (thấy được sổ 911), hay thẳng sang 421 như ERPNext                                                                                     |
| Còn nợ của hoá đơn       | Sổ công nợ riêng như ERPNext (nhanh, đối trừ rõ), hay tính thẳng từ sổ cái (ít bảng hơn, chậm khi nhiều dữ liệu)                                                      |
| Trung tâm chi phí, chiều | Có ngay từ đầu (ERPNext bắt buộc trên tài khoản lãi lỗ) hay để sau. Thêm sau thì các bút toán cũ không có trung tâm chi phí                                           |
| Đa tiền tệ               | Chỉ VND trước, hay có ngoại tệ ngay (ba đồng tiền trên dòng sổ, tỷ giá, chênh lệch, đánh giá lại). Thêm sau rất tốn vì đụng mọi dòng sổ                               |
| Tạm ứng của khách        | Ngay trên 131 rồi tách khi lên báo cáo (như demo và thói quen Việt Nam), hay tài khoản riêng                                                                          |
| Thuế                     | Chỉ mẫu thuế, hay thêm thuế theo mặt hàng (hoá đơn nhiều thuế suất). Hàng không chịu thuế phân biệt với 0 % thế nào                                                   |
| Hoá đơn điện tử          | Nối nhà cung cấp nào và khi nào. Ảnh hưởng tới cách đánh số, trạng thái và việc sửa hoá đơn bán                                                                       |
| Báo cáo pháp lý          | B01, B02, B03, 01/GTGT ở giai đoạn nào; dựng như công cụ mẫu báo cáo của ERPNext hay viết cứng từng mẫu                                                               |
| Bán lẻ tại quầy          | Có cần hoá đơn tự thu tiền trong cùng chứng từ, như chuỗi quán của demo                                                                                               |

---

## 19. Chỗ chưa chắc

- Mọi luồng dựa trên đọc mã nguồn và đối chiếu số liệu demo, không chạy thử chứng từ mới vì demo chỉ đọc. Phần khoá sổ,
  kết chuyển và sổ bất biến chưa thấy chạy thật trên demo, chỉ dựa vào mã và bộ test.
- Mẫu báo cáo tài chính dựng được B01, B02, B03: kết luận từ mã và các mẫu quốc tế, chưa dựng thử.
- Chênh lệch tỷ giá cuối kỳ và kết chuyển qua 911: phần "Việt Nam làm thế nào" là hiểu biết của tôi về Thông tư 200, chưa
  đối chiếu văn bản Thông tư 99/2025. Cần kế toán xác nhận.
- Chưa đọc: thuật toán thuế khấu trừ tại nguồn, điều kiện của giá đã gồm thuế, bút toán loại trừ khi hợp nhất, chi tiết
  việc ghi lại sổ.
- Tài khoản demo không đọc được: chi tiết thẻ tài sản, dòng hàng của hoá đơn (để biết dòng nào bật phân bổ nhiều kỳ),
  các bảng con của phiếu thu chi, lịch sử ghi lại sổ, nhập sao kê.
- Lưu chuyển tiền tệ năm 2026 có đầu tư bằng 0 dù đầu kỳ có nhập tài sản cố định. Có thể vì bút toán đầu kỳ không tính
  vào lưu chuyển, chưa kiểm.
- Mẫu thuế mua 5 % và 8 %: suy ra cùng cấu trúc với mẫu 10 %, chưa mở từng mẫu.
- Mọi đọc trên demo đều chỉ đọc. Không có dữ liệu nào bị tạo hay sửa.
