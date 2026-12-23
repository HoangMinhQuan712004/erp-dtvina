# Mua hàng: thiết kế màn hình (16/12/2026)

> **Phạm vi (chủ dự án 2026-12-22):** bố cục trong tệp này chỉ đúng cho bản đủ. Dự án đóng `fullEntry` theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md) và các mẫu ghi ở đó, ở cả màn nhập lẫn màn xem. Luồng, trạng thái và luật nghiệp vụ đúng cho cả hai bản.

Mẫu HTML tĩnh ở `docs/design/mockups/mua-hang/`. Mở thẳng file trong trình duyệt, thêm `?s=<trạng thái>` để chọn trạng
thái, `&t=dark` để xem nền tối, `&shot=1` để ẩn bảng chọn trạng thái. Ảnh chụp ở
`storage/ui-workflow/mua-hang/mau/<màn>-<trạng thái>-<khổ>.png` (nền tối có đuôi `-toi`), ảnh tham khảo ở `storage/ui-workflow/mua-hang/refs/`.
Nghiệp vụ ở [mua-hang.md](mua-hang.md). Khung, bảng, ngăn bản ghi và thẻ điện thoại dùng lại của mẫu Kho.

Mặc định vẽ **bản tắt Kế toán**: không có tài khoản, bút toán, kỳ kê khai. Trạng thái có đuôi `kt` là bản bật Kế toán,
chỉ chụp khổ 1440.

| Màn                 | File                   | Trạng thái (`?s=`)                                                                               |
| ------------------- | ---------------------- | ------------------------------------------------------------------------------------------------ |
| Trang chủ           | `trang-chu.html`       | `mac-dinh`, `moi`                                                                                |
| Yêu cầu vật tư      | `yeu-cau.html`         | `list`, `duyet`                                                                                  |
| So sánh báo giá     | `so-sanh.html`         | `mac-dinh`                                                                                       |
| Đơn mua hàng        | `don-mua.html`         | `list`, `nhap`, `nhan-mot-phan`, `co-phieu-nhap`, `dong`                                         |
| Phiếu nhận hàng     | `phieu-nhan.html`      | `list`, `nhap`, `qua-so`, `qua-so-khoa`, `qua-so-kt`, `duyet`, `tra-lai`, `tren-phieu`, `tra`    |
| Hoá đơn mua hàng    | `hoa-don.html`         | `list`, `tu-phieu`, `thieu`, `kiem-nhap`, `kt`, `thieu-kt`, `tra`, `bang-ke`, `bang-ke-tien-mat` |
| Trả hàng            | `tra-hang.html`        | `tu-phieu`, `co-hoa-don`, `da-tra-tien`, `qua-so`, `duyet`                                       |
| Phân bổ chi phí mua | `phan-bo-chi-phi.html` | `nhap`, `hang-da-ban`, `nhap-khau`, `duyet`                                                      |
| Trả tiền            | `tra-tien.html`        | `list`, `nhap`, `tien-mat`, `tien-mat-gop`, `tra-truoc`, `kt`                                    |
| Công nợ phải trả    | `cong-no.html`         | `list`                                                                                           |
| Nhà cung cấp        | `nha-cung-cap.html`    | `cong-no`, `hang-mua`                                                                            |
| Thiết lập mua hàng  | `thiet-lap.html`       | `form`                                                                                           |

## Dữ liệu giả

Hôm nay là thứ Tư 16/12/2026. Một công ty xây dựng mua vật liệu về Kho Bình Chánh, thuế 8%, riêng thép 10%. Sợi dây đi
qua các màn: đơn DMH-31 của Vật liệu Minh Phát (225.396.000 đ) đã nhận hai lần là PNH-57 và PNH-60 (129.500.000 đ chưa
thuế), đang ghi phiếu nhận thứ ba PNH-62, đang lập hoá đơn HDM-40 cho hai phiếu đầu. Minh Phát còn nợ theo hoá đơn
149.000.000 đ. Cả công ty phải trả đến hết tuần này 196.740.000 đ, gồm 55.040.000 đ quá hạn và 141.700.000 đ tới hạn; hai
số này khớp giữa trang chủ, danh sách hoá đơn, Công nợ phải trả, Nhà cung cấp và Trả tiền.

## Danh sách

Bốn danh sách (đơn mua, phiếu nhận, hoá đơn, trả tiền) cùng một khuôn: thẻ lọc nhanh có số ở việc còn phải làm, thanh tìm
và lọc, bảng xếp việc chưa xong lên đầu. Từ 768 đến 900px danh sách thành thẻ hai cột, điện thoại một cột. Khổ 1024 bỏ một
cột ít dùng thay vì cuộn ngang.

- **Phiếu nhận**: lọc nhanh "Chờ hoá đơn" và "Còn hàng chờ trả". Cột "Hàng chờ trả người bán" ghi rõ số lượng và tên hàng. Cột
  tiền ẩn với người không có quyền xem giá.
- **Hoá đơn**: lọc nhanh "Quá hạn", "Tới hạn tuần này", "Chờ điều chỉnh". Hoá đơn chờ điều chỉnh có "Còn nợ" thấp hơn "Tổng tiền"
  vì chưa nợ tiền phần hàng thiếu.
- **Trả tiền**: lọc nhanh "Nháp", "Trả trước", "Tiền mặt", "Ngân hàng". Cột "Trả cho" ghi hoá đơn, số hoá đơn, hoặc đơn được trả trước.

## 1. Đơn mua hàng

**Đến để làm gì.** Đặt hàng, và biết đơn nào trễ, còn thiếu gì, đã có hoá đơn chưa.

**Các bước.** Chọn nhà cung cấp, thêm mặt hàng, gõ số lượng. Giá mua gần nhất điền sẵn; gõ cao hơn thì máy báo "nay tăng
50.000" cạnh giá cũ. Tồn hiện có và số đang về nằm cùng dòng để khỏi đặt thừa. Bấm Xác nhận. Sau đó đơn mở ra là thấy từng
dòng còn thiếu bao nhiêu, trễ mấy ngày, nút chính là "Nhận hàng".

**Trạng thái phụ.** `co-phieu-nhap`: thủ kho đang ghi dở một phiếu nhận, đơn báo trước để người mua không gọi giục hay lập
phiếu thứ hai. `dong`: hộp Đóng đơn liệt kê đúng phần sẽ thôi chờ và số tiền.

**Khác ERPNext.** Danh sách xếp đơn trễ lên đầu, thay vì ngày sửa gần nhất. Cột thuế không hiện khi mọi dòng cùng thuế
suất; dòng khác thuế sửa trong khung chi tiết của dòng. Đóng đơn phải qua hộp xác nhận vì ERPNext đóng ngay, không nói mất gì.

## 2. Phiếu nhận hàng

**Đến để làm gì.** Thủ kho đứng cạnh xe, đếm và ghi.

**Các bước.** Phiếu mở từ đơn mua, dòng đã có sẵn số còn phải nhận. Gõ số trên phiếu giao, số đạt, số không đạt và lý do.
Cột cuối nói sau lần này còn thiếu hay đủ. Thiếu so với phiếu giao thì có nút in biên bản kiểm nghiệm. Bấm Xác nhận.

**Hàng không đạt** không vào kho nào. Phiếu đã xác nhận giữ số đó ở khối "Giữ hộ, chờ trả người bán". Bấm "Ghi đã trả lại" mở hộp
`tra-lai`: số lượng điền sẵn bằng số còn giữ, ngày trả, số phiếu trả. Đây là lệnh trên phiếu, không sinh chứng từ riêng.

**Giao thừa** (`qua-so`): chỉ hỏi khi số nhận vượt mức cho phép ở Thiết lập. Chọn Trả lại hay Mua luôn. Người không có vai trò
được nhận quá số thấy "Mua luôn" bị khoá kèm lý do (`qua-so-khoa`). Bật Kế toán có thêm "Chưa rõ nguyên nhân", ghi vào 3381, cũng cần vai trò đó vì phần thừa vào kho.

**Điện thoại.** Ô số cao 48px, mỗi mặt hàng một thẻ, Lưu nháp và Xác nhận nằm ở thanh dưới cùng trong tầm ngón cái.

**Khác ERPNext.** Không có ô Kho hàng loại. Đơn đặt theo tấn nhưng phiếu cho đếm theo bao, số quy đổi ở dòng phụ. Phiếu
không có cột giá lúc đang nhập vì thủ kho không cần; giá chỉ hiện khi đã xác nhận.

## 3. Hoá đơn mua hàng

**Đến để làm gì.** Ghi hoá đơn của nhà cung cấp thành khoản phải trả, và bắt được chỗ lệch với đơn và phiếu nhận.

**Các bước.** Lập từ một hay nhiều phiếu nhận, gõ số và ngày hoá đơn. Hạn trả tự tính theo điều khoản. Dòng đắt hơn giá
trên đơn được tô và có nút "Lấy giá trên đơn". Tiền trả trước tự trừ, sửa được. Bấm Xác nhận.

**Hoá đơn ghi nhiều hơn đã nhận** (`thieu`): chọn "Chờ giao nốt" hoặc "Người bán sẽ điều chỉnh hoá đơn", mỗi lựa chọn nói
luôn số nợ sẽ ghi. Ở lựa chọn thứ hai, thuế vẫn ghi đủ theo hoá đơn (55.615.000 đ), có hoá đơn điều chỉnh mới bớt. Bật Kế toán có thêm "Chưa rõ nguyên nhân", ghi vào 1381. Câu hỏi nằm trên bảng để người dùng điện thoại thấy
trước khi xác nhận.

**Kiêm nhập kho** (`kiem-nhap`): mua lẻ có hoá đơn ngay. Bật "Nhập kho luôn" và "Trả tiền luôn" thì một chứng từ làm cả ba việc.

**Bật Kế toán** (`kt`): thêm khối tài khoản, kỳ kê khai, bút toán xem trước và tab Bút toán. Phần còn lại giữ nguyên chỗ.

Chốt 18/12: ô "Kỳ kê khai thuế" làm cùng tờ khai thuế, vì trước đó chưa có chỗ nào đọc nó. Sau khi duyệt, trung tâm chi phí,
dự án và chiều phân tích còn trống vẫn chọn được từ khối Kế toán.

**Khác ERPNext.** ERPNext chỉ chặn hay cho qua khi lệch số lượng; ở đây hỏi nguyên nhân vì mỗi nguyên nhân ghi nợ một kiểu.

## 4. Trả tiền

**Đến để làm gì.** Trả đúng hoá đơn, đúng hạn, không phải tự cộng.

**Các bước.** Chọn nhà cung cấp. Máy tích sẵn các hoá đơn quá hạn và tới hạn trong tuần, điền tổng tiền. Đổi nhanh bằng Quá
hạn, Đến hết tuần này, Tất cả, hoặc sửa từng dòng. Chọn nguồn tiền: Tiền mặt, hoặc tên ngân hàng kèm số tài khoản. Xác nhận.

**Tiền mặt từ 5 triệu** (`tien-mat`): vẫn cho trả. Hộp báo nói 400.000 đ thuế không được khấu trừ và máy chuyển vào giá
hàng, 5.400.000 đ không được trừ khi tính thuế thu nhập doanh nghiệp. Nút chính là "Trả qua ngân hàng"; "Vẫn trả tiền mặt"
là nút phụ.

**Gộp hoá đơn cùng ngày** (`tien-mat-gop`): ba hoá đơn cùng ngày của một người bán, mỗi cái dưới 5 triệu, cộng lại 12.960.000 đ. Hộp
báo nói lý do là cộng các hoá đơn cùng ngày và số thuế mất khấu trừ là 960.000 đ. Hộp cũng nói 12.960.000 đ không
được trừ khi tính thuế thu nhập doanh nghiệp, vì NĐ 320 Điều 9 khoản 1 điểm c1 cũng cộng cả ngày.

**Trả trước** (`tra-truoc`): mở từ đơn mua, số tiền điền theo điều khoản 30%. Cột phải nhắc nhà này còn hoá đơn hạn ngày mai.

**Khác ERPNext.** ERPNext bắt bấm lấy chứng từ còn nợ rồi lọc; ở đây máy gợi ý trước. Không có ô tài khoản, loại thanh
toán hay tỷ giá khi không cần.

## 5. Công nợ phải trả

**Đến để làm gì.** Trả lời "tuần này phải trả ai, bao nhiêu". Câu trả lời là con số lớn đầu trang và cột đầu của bảng.

Mỗi nhà cung cấp một dòng, khoản tới hạn đứng trên, mở ra thấy từng hoá đơn, bấm "Trả tiền" ngay tại dòng. Trên điện thoại,
mỗi nhà một thẻ, số phải trả to nhất.

**Khác ERPNext.** Báo cáo tuổi nợ chia theo 30, 60, 90 ngày đã qua; màn này chia theo tuần sắp tới vì người dùng cần chuẩn
bị tiền. Báo cáo tuổi nợ vẫn nằm ở Báo cáo.

## 6. Nhà cung cấp

`cong-no`: hoá đơn còn nợ, hàng nhận chưa có hoá đơn, tiền đã trả trước. Tổng của ba phần chỉ nằm ở cột phải.

`hang-mua`: giá lần cuối của từng mặt hàng, tăng giảm trong sáu tháng, và nơi khác nào rẻ hơn. Mở dòng ra thấy từng lần mua.

**Khác ERPNext.** ERPNext không có hai tab này; người dùng phải mở báo cáo rồi lọc theo nhà cung cấp.

## 7. Trang chủ Mua hàng

Sơ đồ quy trình bên trái, Cần chú ý và Mới cập nhật bên phải, theo khuôn các trang chủ phân hệ khác. Cần chú ý có thêm dòng
"Hoá đơn chờ người bán điều chỉnh". `moi`: công ty mới thấy ba việc bắt đầu thay cho Cần chú ý.

## 8. So sánh báo giá

Chọn người bán cho từng mặt hàng, mặc định là giá thấp nhất. Thanh dưới cùng cộng tiền theo từng nhà và lập đủ số đơn mua
bằng một lần bấm. Máy chỉ nhắc một điều: mua hết của một nhà chỉ đắt hơn 1.200.000 đ thì nên cân nhắc. Ô không báo giá
ghi rõ chữ và không chọn được.

**Khác ERPNext.** ERPNext là một báo cáo; chọn từng món ở từng nhà rồi vẫn phải tự lập từng đơn.

## 9. Yêu cầu vật tư

`list`: yêu cầu còn phải đặt đứng trước, kèm phần đã đặt. `duyet`: yêu cầu máy tự lập vì hàng xuống dưới mức đặt lại, đã
đặt một phần. Dòng nào còn phải đặt thì có sẵn nhà cung cấp gần nhất, bấm "Lập 2 đơn mua" là xong.

**Khác ERPNext.** Nhà cung cấp chọn ngay trên dòng, nên một yêu cầu tách thành nhiều đơn chỉ bằng một lần bấm.

## 10. Thiết lập mua hàng

Theo khuôn form thiết lập: sửa thẳng, gợi ý chỉ ở ô dễ hiểu sai. Không có ô kho hàng loại. "Cho nhận vượt" là 0%, và "Vai trò
được nhận quá số" quyết ai được bấm "Mua luôn" ở phiếu nhận.

## 11. Trả hàng

Mẫu mục 11 đến 13 đã duyệt 17/12/2026. Các điểm nghiệp vụ chốt thêm ở `mua-hang.md` mục 3.11.

**Đến để làm gì.** Trả lại hàng đã vào kho, và biết ngay trả xong còn nợ bao nhiêu, đơn còn thiếu bao nhiêu.

**Các bước.** Mở phiếu nhận hoặc hoá đơn đã xác nhận, vào trình đơn ba chấm, chọn "Trả hàng" (trạng thái `tra` ở hai mẫu đó). Dòng hàng
có sẵn số còn trả được. Gõ số trả, chọn lý do, bấm Xác nhận. Số còn trả được là số nhỏ hơn giữa "đã nhận trừ đã trả" và tồn trong kho.
Chứng từ dùng dãy số của chứng từ gốc: PNH khi trả từ phiếu, HDM khi trả từ hoá đơn.

Phiếu nhận có hai việc dễ lẫn. "Ghi đã trả lại" ở cột phải là cho hàng không đạt, chưa từng vào kho. "Trả hàng" là cho hàng đạt đã vào
kho; câu phụ trong trình đơn nói rõ điều này.

**Trạng thái.**

- `tu-phieu`: chưa có hoá đơn. Cột phải trừ thẳng vào nợ tạm tính của phiếu, 81.500.000 đ còn 77.675.000 đ.
- `co-hoa-don`: trừ vào nợ hoá đơn gốc. Chưa có hoá đơn điều chỉnh thì nay mới bớt 2.900.000 đ tiền hàng, có rồi bớt tiếp 232.000 đ thuế.
  Ô số hoá đơn được để trống. Lựa chọn thứ hai là công ty mình lập hoá đơn khi hai bên đã thoả thuận.
- `da-tra-tien`: hoá đơn gốc đã trả đủ nên thành khoản Minh Phát nợ lại 3.412.800 đ, lần trả tiền sau được đề nghị trừ.
- `qua-so`: ô sai viền đỏ, câu báo nói số tối đa và vì sao, có nút điền lại. Chưa sửa thì nút Xác nhận tắt và cột phải ghi "Chưa tính".
- `duyet`: nhãn "Chờ hoá đơn điều chỉnh", nút chính "Nhập hoá đơn điều chỉnh".

Người không có quyền xem giá vẫn lập được phiếu trả từ phiếu nhận, chỉ không thấy khối nợ ở cột phải.

**Khác ERPNext.** ERPNext bắt gõ số âm và để treo hai số dư riêng; ở đây gõ số dương và trừ thẳng. ERPNext điền sẵn trả hết mọi
dòng; ở đây ô trả để 0, số còn trả được nằm ở cột bên cạnh, để khỏi trả nhầm cả phiếu.

## 12. Phân bổ chi phí mua

**Đến để làm gì.** Đưa tiền vận chuyển, bốc xếp vào giá hàng để biết giá nhập thật.

**Các bước.** Vào từ trình đơn ba chấm của phiếu nhận hoặc hoá đơn, hoặc từ mục "Chi phí mua hàng" ở trình đơn trái. Thêm khoản chi: gõ tay khi trả tiền ngay, hoặc "Lấy từ hoá đơn" khi đơn vị
vận chuyển đã gửi hoá đơn. Chọn chia theo giá trị hàng, số lượng hoặc gõ tay. Bảng dưới cho thấy từng mặt hàng thêm bao nhiêu, giá nhập mới
là bao nhiêu. Chọn "Gõ tay" thì cột "Thêm chi phí" thành ô nhập.

**Trạng thái.**

- `nhap`: hàng còn nguyên trong kho.
- `hang-da-ban`: hai cột tách phần vào hàng còn trong kho (439.200 đ) và phần vào giá vốn hàng đã xuất (1.190.800 đ).
- `nhap-khau`: chỉ phí hải quan và vận chuyển. Thuế nhập khẩu đã nằm trong giá nhập từ hoá đơn nhập khẩu, màn chỉ ra hoá đơn đó.
- `duyet`: chỉ đọc.
- `tren-phieu` (ở `phieu-nhan.html`): bấm "Thêm tiền vận chuyển, bốc xếp" dưới bảng hàng của phiếu nhận. Thủ kho gõ khoản chi, không thấy giá
  hàng sau khi chia. Liên kết này cũng được thêm vào trạng thái `nhap` đã duyệt.

**Khác ERPNext.** ERPNext phải bấm "Get Items" rồi mới thấy dòng hàng, và không cho biết giá nhập mới. Phần của hàng đã xuất ghi vào ngày
của phiếu phân bổ, không tính lại từ ngày nhận.

## 13. Bảng kê thu mua

**Đến để làm gì.** Mua của người không lập hoá đơn mà vẫn đủ giấy tờ cho thuế.

**Các bước.** Lập hoá đơn, ô "Loại" chọn "Bảng kê thu mua". Chọn người bán quen thì địa chỉ, số căn cước, số điện thoại và nơi thu mua điền sẵn từ
lần trước; người mới thì gõ, lần sau khỏi gõ. Gõ số lượng, đơn giá, bấm Xác nhận. Nhập kho và trả tiền nằm trong cùng lần bấm đó.
Trên điện thoại, bốn ô của người bán nằm dưới dòng hàng để tới chỗ gõ số lượng nhanh hơn.

Cột ghi chú của mẫu 02/TNDN nằm trong chi tiết dòng. Sau khi xác nhận, nút in có hai mẫu: 02/TNDN và 06-VT. Tên, mã số thuế, địa chỉ, điện thoại
của công ty lấy từ trang Công ty. Khi dựng, ô "Loại" có ở mọi hoá đơn không lập từ phiếu nhận, kể cả `kiem-nhap`.

**Trạng thái.** `bang-ke`: 4.285.000 đ, trả tiền mặt được. `bang-ke-tien-mat`: sáng mua 3.770.000 đ, chiều mua thêm 1.740.000 đ của cùng một người, cộng
5.510.000 đ. Hộp báo gợi ý trả qua ngân hàng, "Vẫn trả tiền mặt" là nút phụ, giống màn Trả tiền. Câu báo chỉ nhắc thuế thu nhập doanh nghiệp
vì bảng kê không có thuế được khấu trừ.

**Khác ERPNext.** ERPNext không có loại chứng từ này.

## Tham khảo

[Zoho Billing](https://www.zoho.com/billpay/) (gom khoản theo hạn), [Ramp](https://ramp.com/accounts-payable) (một việc chính
mỗi màn), [Dribbble, purchase order](https://dribbble.com/search/purchase-order) (tiến độ nhận trên đơn).
