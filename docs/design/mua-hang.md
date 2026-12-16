# Mua hàng: thiết kế (2026-12-16)

Trạng thái: bản phác xong 16/12/2026, đã đưa chủ xem. **Chưa viết mã cho tới khi chủ xem bản phác và đồng ý.**

Nguồn, đều ở `storage/ui-workflow/mua-hang/`:

- `pham-vi.md`: phạm vi chủ đã chốt.
- `erpnext-chay-that.md` (chạy thật, có số) và `erpnext-mua-hang.md` (đọc mã).
- `luat-mua-hang.md`: câu trích luật kèm file và dòng. "Luật mục N" dưới đây là mục của file này.
- `hien-trang-app.md`: app đang có gì, vướng gì. "Hiện trạng mục N" là mục của file này.

Thứ tự quyết định: luật Việt Nam, rồi ERPNext. Giao diện theo quy tắc của app.

## 1. Các chứng từ

| Chứng từ              | ERPNext               | Tiền tố số             | Ghi sổ                               | Tắt được                         |
| --------------------- | --------------------- | ---------------------- | ------------------------------------ | -------------------------------- |
| Yêu cầu vật tư        | Material Request      | YCVT                   | không                                | có                               |
| Yêu cầu báo giá       | Request for Quotation | YCBG                   | không                                | có, đi cùng Báo giá nhà cung cấp |
| Báo giá nhà cung cấp  | Supplier Quotation    | BGNCC                  | không                                | có                               |
| Đơn mua hàng          | Purchase Order        | DMH                    | không                                | không                            |
| Phiếu nhận hàng       | Purchase Receipt      | PNH, in theo mẫu 01-VT | kho và công nợ tạm tính              | theo Kho                         |
| Hoá đơn mua hàng      | Purchase Invoice      | HDM (đang có)          | công nợ, thuế, kho nếu kiêm nhập kho | không                            |
| Trả tiền nhà cung cấp | Payment Entry (Pay)   | TT (đang có)           | có                                   | không                            |
| Trả hàng mua          | Return / Debit Note   | số của chứng từ gốc    | có                                   | không                            |
| Phân bổ chi phí mua   | Landed Cost Voucher   | PBCP                   | có                                   | có                               |

Vào từ bước nào cũng được. Công ty nhỏ chỉ lập hoá đơn kiêm nhập kho rồi trả tiền.

## 2. Khi tắt Kế toán

Người dùng vẫn lập đơn, nhận hàng, nhập hoá đơn, xem nợ và hạn trả, trả tiền. Tài khoản, Nợ và Có, trung tâm chi phí, tab Bút toán,
sổ cái, tờ khai và báo cáo tài chính biến mất. Bút toán vẫn ghi ngầm, đủ để bật lại Kế toán là sổ có số từ ngày đầu.

- `purchasing` bỏ `needs: ['accounting']`. Các loại dùng chung (phiếu chi, yêu cầu thanh toán, điều khoản, phương thức, ngân hàng, mẫu thuế,
  tỷ giá) rời danh sách của Kế toán; phần tài khoản của chúng khai ở `hiddenFields` (hiện trạng mục 2).
- Máy tự điền mọi tài khoản. Tài khoản thuế lấy theo mẫu thuế, không có thì 1331. Không lỗi nào gửi cho người dùng bản gọn được nhắc tới
  tài khoản mà họ không thấy.
- API riêng dưới `/api/purchasing/…` và quyền riêng của Mua hàng cho công nợ, trả tiền, đối trừ, thiết lập. Migration cấp quyền mới cho
  người đang giữ quyền tương ứng bên Kế toán. Trang nằm dưới `/purchasing/…`.
- Người không có quyền xem giá (thủ kho) vẫn nhận được hàng: giá nằm trong nhóm thông tin riêng của chứng từ.
- Thông báo dùng kiểu `erp2.purchasing.*`.
- Tắt Kho thì không còn Phiếu nhận hàng; hoá đơn không nhập kho và đơn chỉ theo dõi phần lập hoá đơn.

## 3. Mười chỗ khó, quyết thế nào

### 3.1 Hàng về, chưa có hoá đơn

Luật (mục 2): ghi công nợ 331 theo giá tạm tính, có hoá đơn thì điều chỉnh. Không dùng tài khoản trung gian như ERPNext.

- Duyệt phiếu nhận: Nợ tài khoản kho / Có 331 theo giá trên đơn, chưa thuế. Không có đơn thì theo giá gõ trên phiếu.
- Kiểm kê định kỳ: TT133 Nợ 611 (thành phẩm 632), TT99 Nợ tài khoản kho, cùng quy tắc `buildStockGl`.
- Sổ công nợ chi tiết ghi khoản này là "Hàng nhận chưa có hoá đơn": không có hạn trả, không trả tiền thẳng vào được. Màn công nợ tách hai
  số: nợ theo hoá đơn và chưa có hoá đơn. Cuối mỗi tháng tổng bằng số dư 331; giữa tháng lệch đúng bằng phần hàng đang đi đường chưa vào
  sổ (3.3). Bật Kế toán thì màn công nợ ghi rõ phần lệch này.
- Duyệt hoá đơn nối với phiếu nhận: sổ cái chỉ ghi thuế và phần chênh lên 331, đúng câu "điều chỉnh số chênh lệch". Sổ chi tiết tất toán
  khoản tạm tính và mở khoản nợ theo hoá đơn, có hạn trả.

### 3.2 Giá trị hàng thay đổi sau khi đã nhập

Dùng chung cho ba việc: hoá đơn khác giá tạm tính, giảm giá hoặc chiết khấu thương mại nhận sau khi mua, chi phí mua về muộn.

- Ghi vào **ngày của chứng từ làm thay đổi**, không sửa lại phiếu nhận. Nhờ vậy tháng đã chốt không bị đụng.
- Chia theo hàng còn và hàng đã xuất, theo luật mục 1 (TK 156 bút toán 3.3, TT133 Điều 22 khoản 6). Phần còn tồn vào tài khoản kho bằng
  một dòng sổ kho chỉ có giá trị, số lượng 0. Phần đã xuất vào tài khoản của các phiếu xuất, mặc định 632.
- Số còn tồn: FIFO theo lớp còn lại, đích danh theo lô. Các cách bình quân lấy số nhỏ hơn giữa tồn hiện có ở mọi kho và số đã nhận. Bình
  quân cuối kỳ tính phần chênh vào giá trị nhập của tháng.
- Luật không nói riêng về chênh giá tạm tính của hàng đã xuất (luật mục 13). Đây là cách áp theo quy định gần nhất, ghi rõ trong tài liệu
  người dùng.
- Khác ERPNext: ERPNext tính lại từ ngày nhận.

### 3.3 Hoá đơn về trước hàng

Luật mục 3: trong kỳ chưa ghi sổ, cuối kỳ hàng chưa về thì ghi 151.

- Duyệt hoá đơn: nợ và hạn trả hiện ngay ở Mua hàng. Phần hàng chưa về nằm ở danh sách "Hàng mua đang đi đường", chưa vào sổ cái.
- Hàng về trong kỳ: ghi Nợ kho, Nợ 133 / Có 331 theo ngày nhận.
- Hết tháng chưa về: việc nền ghi Nợ 151, Nợ 133 / Có 331 ngày cuối tháng. Hàng về sau: Nợ kho / Có 151.
- Dòng dịch vụ không chờ hàng, ghi sổ ngay.

### 3.4 Số nhận khác số đặt, khác số trên hoá đơn

Mỗi dòng phiếu nhận có số theo chứng từ người giao, số đạt, số bị loại và lý do loại.

- Số bị loại **không** vào sổ kho, không tính là đã nhận, không tính nợ: luật không cho phản ánh hàng không thuộc sở hữu là hàng tồn kho
  (luật mục 4). Phiếu nhận giữ số này ở trạng thái "chờ trả người bán"; trả xong thì ghi ngày và số phiếu trả. Đơn vẫn báo thiếu phần đó. ERPNext tính là đã nhận
  và treo tiền ở tài khoản trung gian (`erpnext-chay-that.md` mục 0.1), app không làm theo.
- Hoá đơn lấy số đạt. Khi hoá đơn nhiều hơn số đã nhận, người dùng chọn cho dòng đó: _chờ giao nốt_ (theo 3.3), _người bán sẽ điều chỉnh
  hoá đơn_ (không nợ tiền hàng phần thiếu) hoặc _chưa rõ nguyên nhân_ (1381).
- Hàng giao thừa trong mức cho phép của Thiết lập (mặc định 0%, tính trên số đặt của dòng): nhận luôn, không hỏi. Vượt mức thì hỏi: _trả lại_
  (giữ hộ như hàng bị loại), _mua luôn_ (nợ tạm tính, chờ hoá đơn) hoặc _chưa rõ nguyên nhân_ (3381). _Mua luôn_ và _chưa rõ nguyên nhân_ đều đưa phần thừa vào kho nên chỉ chọn được khi người
  nhận có vai trò được nhận quá số, như ERPNext; người khác thấy hai lựa chọn này bị khoá kèm lý do.
- "Ghi đã trả lại" là một lệnh trên phiếu nhận, hỏi số lượng, ngày trả, số phiếu trả. Không lập chứng từ riêng vì hàng chưa từng vào kho. Trả
  nhiều lần được. Danh sách phiếu nhận lọc được "Còn hàng chờ trả".
- Hoá đơn có dòng _người bán sẽ điều chỉnh_ mang nhãn "Chờ hoá đơn điều chỉnh" cho tới khi nhập hoá đơn đó; lọc được ở danh sách và có một dòng
  ở "Cần chú ý" của trang chủ.
- Tắt Kế toán thì không có lựa chọn "chưa rõ nguyên nhân", vì không có màn nào để xử lý tiếp 1381 và 3381.
- Thuế của hoá đơn luôn ghi đủ theo hoá đơn, trừ phần _chờ giao nốt_ ghi khi hàng về hoặc cuối tháng. Hoá đơn điều chỉnh của người bán giảm
  thuế ở kỳ nhận được nó (luật mục 8).
- In được biên bản kiểm nghiệm 03-VT.

### 3.5 Đơn còn thiếu bao nhiêu

- Hai con số trên đơn: đã nhận và đã lập hoá đơn. Cả phiếu nhận và hoá đơn kiêm nhập kho cùng cộng vào "đã nhận".
- Đã lập hoá đơn tính theo **số lượng**. ERPNext tính theo tiền nên đơn có giá hoá đơn thấp hơn sẽ chờ mãi. Giá khác đơn kiểm riêng theo
  thiết lập "giữ nguyên giá".
- Chỉ chứng từ đã duyệt mới trừ vào số còn lại, như ERPNext. Đang có phiếu nháp khác thì màn báo số nháp. Kiểm lại số còn lại lúc duyệt,
  sau khi khoá đơn, nên hai người duyệt cùng lúc không thể nhận quá.
- Trạng thái: Nháp, Chờ nhận hàng, Nhận một phần, Chờ hoá đơn, Hoàn thành, Tạm giữ, Đã đóng, Đã huỷ. Đóng đơn thì thôi chờ phần còn thiếu;
  mở lại được.
- Đơn đã duyệt vẫn sửa được dòng: tăng, giảm không dưới số đã nhận, thêm dòng, xoá dòng chưa nhận, đổi giá khi dòng chưa lập hoá đơn.
  ERPNext cho đổi giá cả khi đã lập hoá đơn; app chặn vì hai chứng từ sẽ lệch nhau. Sửa đơn đã duyệt cần quyền duyệt đơn mua.
- Dòng dịch vụ không tính vào "đã nhận".
- Phần trăm của cả đơn cân theo tiền: tổng (số đã nhận / số đặt × tiền hàng của dòng) chia tổng tiền hàng, vì các dòng khác đơn vị không cộng
  số lượng với nhau được. Một dòng nhận quá chỉ tính tối đa 100%. Đơn toàn giá 0 thì mỗi dòng nặng như nhau. Trạng thái "đủ" xét theo từng dòng,
  không xét theo phần trăm đã làm tròn.
- Huỷ đơn đã có phiếu nhận thì chặn và liệt kê phiếu, không huỷ cả chuỗi.

### 3.6 Đơn vị mua khác đơn vị kho

Làm trước đợt 1. Có bảng quy đổi chung (1 tấn = 1.000 kg) như ERPNext, dùng khi mặt hàng không khai riêng. Mặt hàng có bảng quy đổi (thùng = 24 chai) và đơn vị mua mặc định. Dòng chứng từ giữ số lượng, đơn vị, hệ số và số
lượng theo đơn vị kho. Hệ số chụp vào dòng, sau này đổi bảng quy đổi thì phiếu cũ giữ nguyên. Sổ kho chỉ nhận đơn vị kho.

### 3.7 Trả tiền nhà cung cấp

- Một màn: chọn nhà cung cấp, máy liệt kê hoá đơn còn nợ theo hạn và gợi ý trả khoản tới hạn trước. Trả một phần, trả nhiều hoá đơn một
  lần, trả trước theo đơn.
- Nguồn tiền là "Tiền mặt" hoặc một tài khoản ngân hàng của công ty, gọi bằng tên ngân hàng và số tài khoản. Trả qua ngân hàng hỏi "Số giao
  dịch" và "Ngày giao dịch". Tài khoản ngân hàng chưa gắn tài khoản sổ riêng thì ghi vào tài khoản tiền gửi mặc định của công ty (TT99 112,
  TT133 1121); phiếu chi giữ tài khoản ngân hàng để sau này tách chi tiết. Bật Kế toán thì kế toán mở tài khoản con và gắn vào.
- Trả tiền mặt cho hoá đơn từ 5 triệu đồng đã gồm thuế, hoặc nhiều hoá đơn cùng ngày của một người bán cộng lại từ 5 triệu: hộp báo nói rõ
  số thuế sẽ mất khấu trừ, gợi ý trả qua ngân hàng, vẫn cho trả. Đã trả tiền mặt thì máy chuyển phần thuế đó khỏi 133 vào giá hàng theo 3.2,
  vào ngày trả, và tờ khai kỳ đó giảm theo (luật mục 5, 5a). Huỷ phiếu chi thì đảo lại.
- "Trả tiền luôn" trên hoá đơn kiêm nhập kho theo cùng quy tắc tiền mặt từ 5 triệu.
- Cộng các hoá đơn cùng ngày áp cho cả hai thuế: thuế GTGT (luật mục 5) và thuế thu nhập doanh nghiệp (NĐ 320 Điều 9 khoản 1 điểm c1: mua
  nhiều lần trong cùng một ngày của một người bán, cộng lại từ 5 triệu thì phải trả không dùng tiền mặt). Câu báo nói cả hai. Mua chịu rồi
  mới trả tiền mặt thì khoản chi bị loại ở kỳ trả tiền (điểm c3).
- Khoản trả trước hiện sẵn trên hoá đơn mới và được đề nghị trừ. Phiếu chi là chứng từ đang có, Kế toán bật thì thấy thêm tài khoản và
  bút toán.
- Chiết khấu thanh toán vào 515, không giảm giá hàng.

### 3.8 Trả hàng

- Trả từ phiếu nhận hoặc hoá đơn. Giảm kho theo giá lúc nhận, giảm "đã nhận" của đơn.
- Chưa có hoá đơn: giảm nợ tạm tính, và hoá đơn lập sau chỉ lấy số còn giữ lại.
- Đã có hoá đơn: mặc định trừ vào nợ của hoá đơn gốc; hoá đơn gốc trả xong rồi thì thành khoản nhà cung cấp còn nợ lại. ERPNext để treo
  hai số dư riêng, app không làm theo.
- Nhập số hoá đơn điều chỉnh do người bán lập, hoặc chọn "hai bên thoả thuận người mua lập hoá đơn" (luật mục 8). Thuế giảm ở kỳ nhận hoá
  đơn điều chỉnh.

### 3.9 Chi phí mua

Phân bổ theo số lượng, giá trị hoặc gõ tay. Ghi thẳng Nợ kho / Có 331, 111, 112, không tài khoản trung gian. Chi phí biết ngay lúc nhận thì gõ
trên phiếu nhận. Về muộn thì lập phiếu phân bổ, chia theo 3.2. Dòng thuế không hoàn lại (nhập khẩu, tiêu thụ đặc biệt, bảo vệ môi trường, GTGT
không được khấu trừ) vào giá nhập.

### 3.10 Mua của người không lập hoá đơn

Hoá đơn mua có loại "Bảng kê thu mua": đủ ô của mẫu 02/TNDN (tên, địa chỉ, số căn cước người bán), không có thuế được khấu trừ, in 02/TNDN và
06-VT. Cùng một người bán trong ngày từ 5 triệu mà trả tiền mặt thì cảnh báo.

### 3.11 Trả hàng, chi phí mua, bảng kê: điều phối chốt sau khi duyệt mẫu (17/12)

1. **Phiếu nhận đã nằm trong hoá đơn nháp.** Không tự sửa hoá đơn nháp của người khác: hoá đơn giấy của người bán có thể vẫn ghi đủ số. Màn trả
   hàng báo có hoá đơn nháp; mở hoá đơn đó thì thấy số đã đổi và chọn _lấy lại số lượng_ hoặc _người bán sẽ điều chỉnh hoá đơn_ (3.4). Chưa chọn
   thì không xác nhận được hoá đơn.
2. **Còn trả được** là số nhỏ hơn giữa số đã nhận chưa trả và tồn ở kho đó; hàng theo lô thì tính theo lô. Ô trả để 0.
3. **Trả hàng sau khi đã phân bổ chi phí.** Kho giảm theo giá đã gồm chi phí, nợ giảm theo giá mua, phần chi phí chênh vào 632.
4. **Cước đã có hoá đơn.** "Lấy từ hoá đơn" lấy dòng dịch vụ của hoá đơn đã xác nhận, ghi Có đúng tài khoản mà hoá đơn đã ghi Nợ ở dòng đó, không ghi
   331 lần hai. Dòng chỉ lấy được phần chưa phân bổ; huỷ hoá đơn khi dòng đã phân bổ thì chặn và nêu số phiếu. Gõ tay và chưa trả tiền thì ghi Có 331
   của người được trả, nên khi đó phải chọn một nhà cung cấp; trả ngay thì ghi Có 111 hoặc 112.
5. **Thuế nhập khẩu** ghi Có 3333 và giữ số tờ khai. Phiếu nhận hoặc hoá đơn đã có dòng thuế nhập khẩu, hoặc tờ khai đã nằm ở phiếu phân bổ khác, thì
   chặn và chỉ ra chứng từ đó. Gõ theo từng mặt hàng vì mỗi mặt hàng một thuế suất.
6. **Chia theo số lượng** chỉ mở khi mọi dòng quy được về cùng một đơn vị (tấn và kg thì được). Không được thì nút khoá kèm lý do.
7. **Vào từ đâu.** Trình đơn trái có thêm "Chi phí mua hàng" dưới "Hoá đơn mua hàng", là một mục bật tắt được; danh sách theo mẫu danh sách chung. Trả
   hàng nằm trong danh sách phiếu nhận và hoá đơn, lọc bằng "Loại".
8. **Bảng kê 02/TNDN** in được từng chứng từ và in gộp: ở danh sách hoá đơn, lọc loại "Bảng kê thu mua", chọn tháng và nơi thu mua. Mẫu yêu cầu
   ghi theo thứ tự ngày mua, tổng hợp hằng tháng, mỗi trạm một bảng và một bảng chung.
9. **Tiền mặt cho người bán không có hoá đơn** xét theo tổng mua trong ngày của từng người (NĐ 320 Điều 9 khoản 1 điểm b).

## 4. Trường chính của từng chứng từ

Bảng trường đầy đủ ở `docs/design/mua-hang-fields/`. Phần dưới là ô người dùng thấy đầu tiên.

- **Đơn mua hàng.** Đầu: nhà cung cấp, ngày đặt, ngày cần hàng, kho nhận, tiền tệ. Dòng: mặt hàng, số lượng, đơn vị, đơn giá, chiết khấu,
  thuế suất, thành tiền, đã nhận, đã lập hoá đơn. Chi tiết dòng: kho, ngày cần riêng, giá mua gần nhất, tồn hiện có. Cột bên: tổng tiền, tiến
  độ, điều khoản thanh toán, đã trả trước.
- **Phiếu nhận hàng.** Đầu: nhà cung cấp, đơn mua (nhiều đơn được), ngày giờ nhận, kho nhận, số phiếu giao hàng, người giao. Dòng: mặt hàng,
  còn phải nhận, số theo phiếu giao, số đạt, số loại, đơn vị, lô khi cần. Giá ẩn với người không có quyền.
- **Hoá đơn mua hàng.** Đang có. Thêm: lấy từ đơn hoặc phiếu nhận, ô "Nhập kho luôn", ba ngày riêng (ngày hoá đơn, ngày ghi sổ, kỳ kê khai
  thuế), cách xử lý phần thiếu, hàng nông sản không phải kê khai thuế.
- **Trả tiền.** Nhà cung cấp, ngày, số tiền, nguồn tiền, bảng hoá đơn được trả.
- **Yêu cầu vật tư.** Mục đích (mua, chuyển kho, xuất dùng), ngày cần, kho, dòng hàng. Từ yêu cầu lập được đơn mua theo từng nhà cung cấp.
- **Yêu cầu báo giá, Báo giá, So sánh.** Một yêu cầu gửi nhiều nhà cung cấp. So sánh đặt các báo giá cạnh nhau theo mặt hàng, quy về cùng
  đơn vị kho và cùng tiền tệ.

## 5. Thiết lập mua hàng

Bắt buộc đơn mua trước khi nhận hoặc lập hoá đơn; bắt buộc phiếu nhận trước hoá đơn (hoá đơn kiêm nhập kho được miễn); giữ nguyên giá theo
đơn (không kiểm, cảnh báo, chặn, vai trò được bỏ qua); cho nhận vượt và lập hoá đơn vượt bao nhiêu %; cho một mặt hàng nằm nhiều dòng;
tự điền giá mua gần nhất; bảng giá mặc định; nhóm nhà cung cấp mặc định; kiểm trùng số hoá đơn nhà cung cấp. Mặc định
theo mã ERPNext.

## 6. Báo cáo

Công nợ phải trả (theo nhà cung cấp, theo hạn), sổ chi tiết một nhà cung cấp, đơn mua còn thiếu, yêu cầu còn phải đặt và nhận, hàng nhận chưa
có hoá đơn, hàng mua đang đi đường, lịch sử mua theo mặt hàng, phân tích mua theo kỳ, so sánh báo giá. Sổ theo mẫu khi bật Kế toán: S03a3, S31-DN và S12-DNN,
S32-DN và S13-DNN.

## 7. Bốn đợt

0. Quy đổi đơn vị; gỡ Mua hàng khỏi Kế toán.
1. Đơn mua, Phiếu nhận hàng.
2. Hoá đơn nối chuỗi, hoá đơn kiêm nhập kho, nợ đầu kỳ của nhà cung cấp, điều chỉnh giá trị (3.2), đi đường (3.3), công nợ, trả tiền.
3. Yêu cầu vật tư, tự nhắc khi sắp hết hàng, hỏi giá, so sánh.
4. Trả hàng, phân bổ chi phí mua, bảng kê thu mua, báo cáo.

Ngoại tệ (công tắc, tỷ giá ngân hàng, hoá đơn ngoại tệ với tài khoản công nợ VND) đi cùng đợt 1 và 2: [ngoai-te.md](ngoai-te.md).

Đợt 1 chỉ đưa lên bản thử cùng phần hoá đơn nối với phiếu nhận của đợt 2. Nếu không, phiếu nhận sẽ để lại nợ tạm tính mà không hoá đơn nào tất
toán được.

Để sau: gia công ngoài, chấm điểm nhà cung cấp, đơn mua khung, cổng nhà cung cấp.

## 8. Phải kiểm khi dựng

- Chạy lại mọi tình huống của `erpnext-chay-that.md` trên app, so từng số. Chỗ khác phải nằm trong mục 3.
- Mỗi tình huống chạy cả khi bật và tắt Kế toán, TT99 và TT133, kê khai thường xuyên và kiểm kê định kỳ.
- 331 trên sổ cái bằng tổng sổ công nợ ở cuối mỗi tháng. Giá trị kho bằng tài khoản kho.
- Hai người cùng nhận một đơn, cùng trả một hoá đơn: chạy trên PostgreSQL.
