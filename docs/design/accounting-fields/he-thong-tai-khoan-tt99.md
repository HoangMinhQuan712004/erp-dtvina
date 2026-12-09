# Hệ thống tài khoản theo Thông tư 99/2025/TT-BTC

Bộ chuẩn gồm 184 tài khoản (71 cấp 1, 101 cấp 2, 10 cấp 3, 2 cấp 4; 30 nhóm, 154 tài khoản chi tiết) dưới năm gốc ERPNext, đọc từ Phụ lục II của Thông tư. Dữ liệu nằm ở `server/accounting/charts/vn_tt99_2025.json` (cây, đúng định dạng tệp mẫu của ERPNext) và `vn_tt99_2025.defaults.json` (ánh xạ ô tài khoản mặc định của Company sang số hiệu).

## Điều phối chốt (2026-12-09) — thay mục 2026-11-27 bên dưới

Chủ dự án ra lệnh "chuẩn thông tin theo thông tư, cấm thừa, cấm thiếu". Bộ đi kèm app khớp Phụ lục II, KHÔNG còn tài khoản thêm:

- Bỏ 6321, 6322, 33881, 33882, 4131. 632, 3388 và 413 là tài khoản chi tiết (lá). 632 mang loại Cost of Goods Sold; chi phí mặc định
  và chênh lệch kho đều là 632 (Thông tư, TK 632 điểm 1.d: hàng thiếu hụt, hao hụt ghi thẳng vào 632). Chênh lệch tỷ giá chưa thực hiện
  là 413 (loại Equity). Loại Stock Adjustment không còn trong các loại bắt buộc của bộ tài khoản nạp từ tệp.
- Thông tư không có tài khoản tạm đầu kỳ. Công cụ "Công nợ đầu kỳ" dùng 3388 loại Temporary (nằm trong mã 320 của B01, nên B01 vẫn cân)
  và cảnh báo số dư còn treo ở 3388.
- Năm gốc đặt tên theo Thông tư ("Loại tài khoản tài sản", …); 911 vẫn nằm dưới Vốn chủ sở hữu.
- Dữ liệu đã nạp (dev, staging): migration `202612090100_tt99_exact_chart` gộp sổ cái và mọi cột trỏ tài khoản sang tài khoản còn lại,
  xoá năm tài khoản, đổi tên năm gốc, nạp lại bốn mẫu báo cáo. Sổ cái không khôi phục được về tài khoản cũ khi `down`.

## Điều phối chốt (2026-11-27, ĐÃ THAY bằng mục trên)

Bộ đi kèm app có thêm bốn tài khoản chi tiết ngoài Phụ lục II, theo cách bản demo ERPNext đã làm, vì ERPNext cần mỗi
công dụng một tài khoản riêng và công cụ hoá đơn đầu kỳ cần tài khoản loại Temporary:

- 632 thành tài khoản tổng hợp: 6321 Giá vốn hàng bán (chi tiết), loại Cost of Goods Sold; 6322 Chênh lệch giá trị kho,
  loại Stock Adjustment (demo dùng 6321, 6322). 811 bỏ loại Stock Adjustment.
- 3388 thành tài khoản tổng hợp: 33881 Các khoản phải trả, phải nộp khác; 33882 Tài khoản tạm đầu kỳ, loại Temporary
  (demo dùng 33884).
- Tài khoản mặc định: chi phí mặc định 6321, chênh lệch kho 6322. Hàng nhận chưa có hoá đơn để tới phần Kho.

Tổng: 188 tài khoản. Các mục dưới đây viết trước lúc chốt; chỗ nào nói 811 là chênh lệch kho hay chưa có tài khoản đầu kỳ
thì theo mục này.

## Nguồn

Đọc ngày 2026-11-27, đối chiếu hai bản:

- Bản chính thức: tệp PDF 778 trang của Bộ Tài chính, ký số ngày 30/10/2025 ("Ký bởi: BỘ TÀI CHÍNH"), tải từ https://einvoice.vn/FileUpload/images/File/dd667042-286c-40c7-b29b-e7744329f28f.pdf (trang dẫn từ https://einvoice.vn/van-ban-hddt/thong-tu-99-2025-tt-btc-hd-che-do-ke-toan). Đây là bản scan, không có lớp chữ nên không chép tự động được; đã mở và đọc bằng mắt các trang 93 đến 99 của tệp (Phụ lục II, mục A "Danh mục tài khoản kế toán", số trang 1 đến 7 của phụ lục), cùng vài trang hướng dẫn: TK 413 (tr. 296 của tệp), TK 635 (tr. 351-352).
- Bản gõ lại để lấy chữ cho từng dòng: https://docs.google.com/document/d/14NeM16EEKMINCoSraTafe0w_iySTX1Ub/export?format=pdf (bản Google Docs, không chính thức) và https://ketoanleanh.edu.vn/kinh-nghiem-ke-toan/he-thong-tai-khoan-ke-toan-theo-thong-tu-992025tt-btc.html. Mọi dòng trong bản gõ lại đã được so với bản scan: số hiệu, thứ tự, và tên khớp. Chỗ hai bản lệch chính tả (ví dụ "vốn hoá" ở 1363 và 3363, bản scan viết "hoá") thì theo bản scan.

Các trang vbpl.vn, thuvienphapluat.vn, chinhphu.vn, mof.gov.vn không tải được hoặc chỉ cho bản không có nội dung (403, trang khung); không dùng.

## Cách dựng cây

Văn bản chỉ chia tài khoản thành "Loại" và hai cột số hiệu, không có tài khoản tổng hợp nào ngoài cấp 1. Cây giữ nguyên số hiệu và tên văn bản, không thêm nhóm trung gian (không có "Loại 1" đến "Loại 8"), nên dưới mỗi gốc là các tài khoản cấp 1 nằm ngang hàng. Nút nào có con thì `is_group: 1`. Mỗi tài khoản của Thông tư dùng `account_number` làm số hiệu và tên văn bản làm khoá; trùng tên chỉ xảy ra giữa cha và con (ví dụ 228 và 2288 cùng tên "Đầu tư khác"), không trùng cùng cấp, và ERPNext đặt tên bản ghi theo "số hiệu - tên" nên không va.

Công dụng (`account_type`) chỉ gắn ở tài khoản chi tiết, không gắn ở nhóm, vì ERPNext cấm đổi tài khoản có loại thành nhóm. Bộ chuẩn không có tài khoản nào ngoài Phụ lục II.

## Quyết định về gốc

Năm gốc đặt tên tiếng Việt: Tài sản (Asset), Nợ phải trả (Liability), Vốn chủ sở hữu (Equity), "Doanh thu và thu nhập khác" (Income), Chi phí (Expense).

Loại 1 và 2 cùng một gốc Tài sản vì văn bản chỉ có một "Loại tài khoản tài sản" cho cả hai. Loại 5 và 7 cùng gốc Income, loại 6 và 8 cùng gốc Expense, vì ERPNext chỉ có hai gốc lãi lỗ và loại 7/8 là thu nhập/chi phí ngoài hoạt động chính, không khác bản chất.

Tài khoản điều chỉnh giảm nằm dưới gốc của thứ chúng điều chỉnh, số dư ngược chiều là bình thường: hao mòn 214 và dự phòng tổn thất tài sản 229 dưới Tài sản; cổ phiếu mua lại 419 dưới Vốn chủ sở hữu; giảm trừ doanh thu 521 dưới Doanh thu. Lý do: báo cáo tài chính Việt Nam trình bày chúng ngay trong nhóm đó (giá trị ròng), và ERPNext tính số dư bằng nợ trừ có nên không cần đặt gốc đối nghịch.

911 "Xác định kết quả kinh doanh" là tài khoản kết chuyển trung gian, số dư luôn bằng không sau kết chuyển. Đặt dưới Vốn chủ sở hữu, không gắn công dụng. Nếu để dưới Income hay Expense, bút toán đóng kỳ của ERPNext sẽ chuyển cả 911 vào lợi nhuận và tính đôi. ERPNext đóng kỳ thẳng từ doanh thu, chi phí sang tài khoản đóng kỳ (4212 hoặc 4211) nên 911 có thể không bao giờ có bút toán; để đó cho đủ danh mục.

Tài khoản lưỡng tính (số dư có thể cả Nợ lẫn Có, như 131, 331, 413, 4212): đặt theo bản chất chính, 131 dưới Tài sản, 331 dưới Nợ phải trả, 413 và 4211/4212 dưới Vốn chủ sở hữu. ERPNext cho số dư ngược chiều trên mọi tài khoản bảng cân đối, nên dư Có trên 131 hay dư Nợ trên 331 không cần xử lý riêng.

## Quyết định về công dụng

Công dụng là giá trị `account_type` của ERPNext. Quy tắc chung: gắn ở tài khoản chi tiết đủ làm đích hạch toán.

Mọi loại bắt buộc của `get_mandatory_account_types` đều có: Cash 111, Bank 112, Receivable 131, Payable 331, Stock (151, 152, 153, 154, 155, 156, 157, 158), Fixed Asset (211, 212, 213, 217, 215121), Depreciation (6234, 6274, 6414, 6424), Cost of Goods Sold 632, Stock Adjustment 811.

Stock Adjustment: Thông tư không có tài khoản riêng cho chênh lệch kiểm kho. Hàng thiếu hụt trong định mức thường ghi 632, nhưng 632 phải mang loại Cost of Goods Sold, mà mỗi tài khoản chỉ có một loại. Chọn 811 Chi phí khác (nhận cả thiếu và thừa). Nếu chủ app muốn tách riêng thì phương án là mở tài khoản con dưới 632 (như bản demo: 6321/6322), phải là quyết định riêng vì Phụ lục II không có.

Các loại khác: Accumulated Depreciation gắn 2141, 2142, 2143, 2147 và 215122; Capital Work in Progress gắn 2411 và 2412; Tax gắn các thuế dùng trong mẫu thuế bán mua (1331, 1332, 33311, 33312, 3332, 3333, 3335, 33381); Equity gắn các tài khoản vốn chi tiết; Income Account gắn 511, 515, 711; Expense Account gắn chi phí chi tiết nhóm 62x, 635, 64x. 214, 229, 521 và các tài khoản thuế TNDN (3334, 8211...) không gắn loại. Các tài khoản phải thu/trả nội bộ, tạm ứng (141), đặt cọc không gắn Receivable hoặc Payable vì ERPNext bắt buộc nhập đối tác trên dòng của loại này.

## Tài khoản mặc định của công ty

| Ô của Company                    | Số hiệu | Lý do                                                                                                                                                          |
| -------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| default_receivable_account       | 131     | Phải thu của khách hàng.                                                                                                                                       |
| default_payable_account          | 331     | Phải trả cho người bán.                                                                                                                                        |
| default_cash_account             | 111     | Tiền mặt.                                                                                                                                                      |
| default_bank_account             | 112     | Tiền gửi không kỳ hạn (tiền gửi có kỳ hạn thuộc 1281, là đầu tư, không dùng thanh toán).                                                                       |
| default_income_account           | 511     | Doanh thu bán hàng và cung cấp dịch vụ; Thông tư không còn tài khoản con.                                                                                      |
| round_off_account                | 811     | Chênh lệch làm tròn nhỏ, hai chiều; Thông tư không có chỗ riêng, dùng chi phí khác. Chưa kiểm hướng dẫn 811 trong văn bản.                                     |
| write_off_account                | 811     | Xoá số dư nhỏ khi thanh toán lệch; cùng lý do. Nợ khó đòi lớn đi qua dự phòng 2293, không qua ô này.                                                           |
| bank_charges_account             | 6427    | Phí ngân hàng thường vào dịch vụ mua ngoài của chi phí quản lý. Chưa tìm thấy dòng nào của văn bản nêu phí ngân hàng; xem "Chỗ chưa chắc".                     |
| default_discount_account         | 635     | Chiết khấu thanh toán cho người mua nằm bên Nợ 635 (đã đọc ở trang 351 của tệp). Chiết khấu được hưởng từ người bán thuộc 515, không phản ánh được bằng một ô. |
| default_advance_received_account | 131     | Thông tư không có tài khoản người mua trả trước riêng; theo dõi bằng dư Có 131 theo từng khách.                                                                |
| default_advance_paid_account     | 331     | Tương tự, dư Nợ 331 theo từng nhà cung cấp.                                                                                                                    |
| exchange_gain_account            | 515     | Lãi tỷ giá thực hiện vào doanh thu tài chính.                                                                                                                  |
| exchange_loss_account            | 635     | Lỗ tỷ giá thực hiện vào chi phí tài chính (đã đọc: bên Nợ 635 có "Lỗ tỷ giá hối đoái phát sinh trong kỳ" và lỗ đánh giá lại cuối kỳ).                          |
| default_deferred_revenue_account | 3387    | Doanh thu chờ phân bổ.                                                                                                                                         |
| default_deferred_expense_account | 242     | Chi phí chờ phân bổ (TT 200 gọi là chi phí trả trước).                                                                                                         |
| default_expense_account          | 6321    | Giá vốn hàng bán.                                                                                                                                              |
| stock_adjustment_account         | 6322    | Xem phần công dụng.                                                                                                                                            |
| default_inventory_account        | 156     | Mặc định theo hàng hoá; nguyên liệu 152 và sản phẩm 155 chọn theo kho.                                                                                         |
| accumulated_depreciation_account | 2141    | Hao mòn TSCĐ hữu hình, loại tài sản phổ biến nhất; từng danh mục tài sản có thể chọn khác.                                                                     |
| depreciation_expense_account     | 6424    | Khấu hao ở chi phí quản lý; bộ phận sản xuất/bán hàng dùng 6274/6414 theo danh mục tài sản.                                                                    |
| capital_work_in_progress_account | 2411    | Mua sắm TSCĐ chờ đưa vào sử dụng.                                                                                                                              |

Ô để trống, có lý do:

- `exchange_gain_loss_account`: ERPNext cần một tài khoản ròng, Thông tư tách lãi (515) và lỗ (635); đã điền hai ô tách ở trên.
- `unrealized_exchange_gain_loss_account`: hướng dẫn TK 413 (tr. 296 của tệp) cho thấy đánh giá lại số dư ngoại tệ cuối kỳ ghi thẳng 515 hoặc 635, không qua 413 (413 chỉ cho trường hợp đặc thù). Cũng cần một ô ròng, không có. Phiên nạp code quyết định: tách đánh giá lại thành hai dòng 515/635, hoặc chọn một tài khoản.
- `disposal_account`: lãi thanh lý ở 711, lỗ ở 811; một ô không đủ.
- Tài khoản "hàng nhận chưa có hoá đơn" (Stock Received But Not Billed, Asset Received But Not Billed): Phụ lục II không có; ngoài thực hành là ghi có 331 theo giá tạm tính hoặc dùng một tài khoản con của 3388 (bản demo dùng 33882, 33883). Chưa chọn, cần quyết định riêng.
- Tài khoản đầu kỳ (loại Temporary): không có tài khoản nào hợp; bản demo mở 33884. Chưa chọn.

## Khác biệt so với Thông tư 200

Chỉ phần đọc được trong Phụ lục II, đối chiếu với Thông tư 200 theo trí nhớ (chưa mở lại văn bản đó), nên chỉ nêu điều chắc: 112 đổi tên từ "Tiền gửi ngân hàng" thành "Tiền gửi không kỳ hạn", tiền gửi có kỳ hạn nằm ở 1281; 242 đổi tên từ "Chi phí trả trước" thành "Chi phí chờ phân bổ"; 821 có tài khoản con mới 82111 và 82112 cho thuế TNDN bổ sung theo quy định thuế tối thiểu toàn cầu; không còn tài khoản con của 511, 521, 152 đến 156, 211, 213, 334, không còn 631. Các điểm khác (như 1362, 1363, 1383, 2295, 2414, 3525) có thể cũng mới nhưng chưa xác nhận, không khẳng định.

## Khác biệt so với bộ của demo

Demo ghi 243 tài khoản, bộ chuẩn này 184. Demo có tài khoản riêng của công ty không nằm trong Phụ lục II (1111 đến 1115 tiền mặt theo nơi, 1121 đến 1123 ngân hàng, 1311/1312, 3311/3312, 5111 đến 5118, 6321 đến 6323, 33882 đến 33884...), và có tài khoản con của 511, 152, 211, 213 đúng kiểu Thông tư 200 mà Thông tư 99 đã bỏ. Demo gán Stock Adjustment cho 6322 và chi phí tính vào giá kho 6323; bộ chuẩn không có các tài khoản đó nên dùng 811 và chưa gán loại cho chi phí tính vào giá kho. Demo dùng "Loại 1" đến "Loại 8" làm nhóm; bộ chuẩn không dựng nhóm nhân tạo.

## Chỗ chưa chắc

- Stock Adjustment trên 811 và round/write-off cùng 811 là lựa chọn của tôi, không phải ý văn bản. Chưa đọc hướng dẫn TK 811 và 632.
- Phí ngân hàng 6427: là thực hành, chưa có dòng văn bản nào xác nhận; có thể là 635 nếu chủ app muốn gom phí vào chi phí tài chính.
- Gán loại Tax cho 3332, 3333, 3335, 33381 và Equity cho các tài khoản vốn chi tiết là theo tính chất, chưa thử trên mẫu thuế thật.
- 215121/215122 gán Fixed Asset/Accumulated Depreciation theo tên "Nguyên giá" và "Giá trị khấu hao lũy kế", chưa đọc hướng dẫn TK 215.
- So sánh với Thông tư 200 dựa trí nhớ, chưa kiểm.
- Bản scan chính thức không có lớp chữ, nên việc khớp tên từng dòng là so mắt trang 93 đến 99 với bản gõ lại; một lỗi chính tả hiếm có thể lọt.

## Toàn bộ tài khoản

Cột Cấp: 1 là ba chữ số, 2 là bốn, 3 là năm, 4 là sáu. Cột Nhóm "có" nghĩa là có tài khoản con trong bộ này.

| Số hiệu | Tên tài khoản                                                                                  | Cấp | Gốc       | Nhóm | Công dụng                |
| ------- | ---------------------------------------------------------------------------------------------- | --- | --------- | ---- | ------------------------ |
| 111     | Tiền mặt                                                                                       | 1   | Asset     |      | Cash                     |
| 112     | Tiền gửi không kỳ hạn                                                                          | 1   | Asset     |      | Bank                     |
| 113     | Tiền đang chuyển                                                                               | 1   | Asset     |      |                          |
| 121     | Chứng khoán kinh doanh                                                                         | 1   | Asset     |      |                          |
| 128     | Đầu tư nắm giữ đến ngày đáo hạn                                                                | 1   | Asset     | có   |                          |
| 1281    | Tiền gửi có kỳ hạn                                                                             | 2   | Asset     |      |                          |
| 1282    | Trái phiếu                                                                                     | 2   | Asset     |      |                          |
| 1283    | Cho vay                                                                                        | 2   | Asset     |      |                          |
| 1288    | Các khoản đầu tư khác nắm giữ đến ngày đáo hạn                                                 | 2   | Asset     |      |                          |
| 131     | Phải thu của khách hàng                                                                        | 1   | Asset     |      | Receivable               |
| 133     | Thuế GTGT được khấu trừ                                                                        | 1   | Asset     | có   |                          |
| 1331    | Thuế GTGT được khấu trừ của hàng hóa, dịch vụ                                                  | 2   | Asset     |      | Tax                      |
| 1332    | Thuế GTGT được khấu trừ của TSCĐ                                                               | 2   | Asset     |      | Tax                      |
| 136     | Phải thu nội bộ                                                                                | 1   | Asset     | có   |                          |
| 1361    | Vốn kinh doanh ở đơn vị trực thuộc                                                             | 2   | Asset     |      |                          |
| 1362    | Phải thu nội bộ về chênh lệch tỷ giá                                                           | 2   | Asset     |      |                          |
| 1363    | Phải thu nội bộ về chi phí đi vay đủ điều kiện được vốn hoá                                    | 2   | Asset     |      |                          |
| 1368    | Phải thu nội bộ khác                                                                           | 2   | Asset     |      |                          |
| 138     | Phải thu khác                                                                                  | 1   | Asset     | có   |                          |
| 1381    | Tài sản thiếu chờ xử lý                                                                        | 2   | Asset     |      |                          |
| 1383    | Thuế TTĐB của hàng nhập khẩu                                                                   | 2   | Asset     |      |                          |
| 1388    | Phải thu khác                                                                                  | 2   | Asset     |      |                          |
| 141     | Tạm ứng                                                                                        | 1   | Asset     |      |                          |
| 151     | Hàng mua đang đi đường                                                                         | 1   | Asset     |      | Stock                    |
| 152     | Nguyên liệu, vật liệu                                                                          | 1   | Asset     |      | Stock                    |
| 153     | Công cụ, dụng cụ                                                                               | 1   | Asset     |      | Stock                    |
| 154     | Chi phí sản xuất, kinh doanh dở dang                                                           | 1   | Asset     |      | Stock                    |
| 155     | Sản phẩm                                                                                       | 1   | Asset     |      | Stock                    |
| 156     | Hàng hóa                                                                                       | 1   | Asset     |      | Stock                    |
| 157     | Hàng gửi đi bán                                                                                | 1   | Asset     |      | Stock                    |
| 158     | Nguyên liệu, vật tư tại kho bảo thuế                                                           | 1   | Asset     |      | Stock                    |
| 171     | Giao dịch mua, bán lại trái phiếu chính phủ                                                    | 1   | Asset     |      |                          |
| 211     | Tài sản cố định hữu hình                                                                       | 1   | Asset     |      | Fixed Asset              |
| 212     | Tài sản cố định thuê tài chính                                                                 | 1   | Asset     |      | Fixed Asset              |
| 213     | Tài sản cố định vô hình                                                                        | 1   | Asset     |      | Fixed Asset              |
| 214     | Hao mòn tài sản cố định                                                                        | 1   | Asset     | có   |                          |
| 2141    | Hao mòn TSCĐ hữu hình                                                                          | 2   | Asset     |      | Accumulated Depreciation |
| 2142    | Hao mòn TSCĐ thuê tài chính                                                                    | 2   | Asset     |      | Accumulated Depreciation |
| 2143    | Hao mòn TSCĐ vô hình                                                                           | 2   | Asset     |      | Accumulated Depreciation |
| 2147    | Hao mòn BĐSĐT                                                                                  | 2   | Asset     |      | Accumulated Depreciation |
| 215     | Tài sản sinh học                                                                               | 1   | Asset     | có   |                          |
| 2151    | Súc vật nuôi cho sản phẩm định kỳ                                                              | 2   | Asset     | có   |                          |
| 21511   | Súc vật nuôi cho sản phẩm định kỳ chưa đạt đến giai đoạn trưởng thành                          | 3   | Asset     |      |                          |
| 21512   | Súc vật nuôi cho sản phẩm định kỳ đạt đến giai đoạn trưởng thành                               | 3   | Asset     | có   |                          |
| 215121  | Nguyên giá                                                                                     | 4   | Asset     |      | Fixed Asset              |
| 215122  | Giá trị khấu hao lũy kế                                                                        | 4   | Asset     |      | Accumulated Depreciation |
| 2152    | Súc vật nuôi lấy sản phẩm một lần                                                              | 2   | Asset     |      |                          |
| 2153    | Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần                                                | 2   | Asset     |      |                          |
| 217     | Bất động sản đầu tư                                                                            | 1   | Asset     |      | Fixed Asset              |
| 221     | Đầu tư vào công ty con                                                                         | 1   | Asset     |      |                          |
| 222     | Đầu tư vào công ty liên doanh, liên kết                                                        | 1   | Asset     |      |                          |
| 228     | Đầu tư khác                                                                                    | 1   | Asset     | có   |                          |
| 2281    | Đầu tư góp vốn vào đơn vị khác                                                                 | 2   | Asset     |      |                          |
| 2288    | Đầu tư khác                                                                                    | 2   | Asset     |      |                          |
| 229     | Dự phòng tổn thất tài sản                                                                      | 1   | Asset     | có   |                          |
| 2291    | Dự phòng giảm giá chứng khoán kinh doanh                                                       | 2   | Asset     |      |                          |
| 2292    | Dự phòng tổn thất đầu tư vào đơn vị khác                                                       | 2   | Asset     |      |                          |
| 2293    | Dự phòng phải thu khó đòi                                                                      | 2   | Asset     |      |                          |
| 2294    | Dự phòng giảm giá hàng tồn kho                                                                 | 2   | Asset     |      |                          |
| 2295    | Dự phòng tổn thất tài sản sinh học                                                             | 2   | Asset     |      |                          |
| 241     | Xây dựng cơ bản dở dang                                                                        | 1   | Asset     | có   |                          |
| 2411    | Mua sắm TSCĐ                                                                                   | 2   | Asset     |      | Capital Work in Progress |
| 2412    | Xây dựng cơ bản                                                                                | 2   | Asset     |      | Capital Work in Progress |
| 2413    | Sửa chữa, bảo dưỡng định kỳ TSCĐ                                                               | 2   | Asset     |      |                          |
| 2414    | Nâng cấp, cải tạo TSCĐ                                                                         | 2   | Asset     |      |                          |
| 242     | Chi phí chờ phân bổ                                                                            | 1   | Asset     |      |                          |
| 243     | Tài sản thuế thu nhập hoãn lại                                                                 | 1   | Asset     |      |                          |
| 244     | Ký quỹ, ký cược                                                                                | 1   | Asset     |      |                          |
| 331     | Phải trả cho người bán                                                                         | 1   | Liability |      | Payable                  |
| 332     | Phải trả cổ tức, lợi nhuận                                                                     | 1   | Liability |      |                          |
| 333     | Thuế và các khoản phải nộp Nhà nước                                                            | 1   | Liability | có   |                          |
| 3331    | Thuế giá trị gia tăng phải nộp                                                                 | 2   | Liability | có   |                          |
| 33311   | Thuế GTGT đầu ra                                                                               | 3   | Liability |      | Tax                      |
| 33312   | Thuế GTGT hàng nhập khẩu                                                                       | 3   | Liability |      | Tax                      |
| 3332    | Thuế tiêu thụ đặc biệt                                                                         | 2   | Liability |      | Tax                      |
| 3333    | Thuế xuất, nhập khẩu                                                                           | 2   | Liability |      | Tax                      |
| 3334    | Thuế thu nhập doanh nghiệp                                                                     | 2   | Liability |      |                          |
| 3335    | Thuế thu nhập cá nhân                                                                          | 2   | Liability |      | Tax                      |
| 3336    | Thuế tài nguyên                                                                                | 2   | Liability |      |                          |
| 3337    | Thuế nhà đất, tiền thuê đất                                                                    | 2   | Liability |      |                          |
| 3338    | Thuế bảo vệ môi trường và các loại thuế khác                                                   | 2   | Liability | có   |                          |
| 33381   | Thuế bảo vệ môi trường                                                                         | 3   | Liability |      | Tax                      |
| 33382   | Các loại thuế khác                                                                             | 3   | Liability |      |                          |
| 3339    | Phí, lệ phí và các khoản phải nộp khác                                                         | 2   | Liability |      |                          |
| 334     | Phải trả người lao động                                                                        | 1   | Liability |      |                          |
| 335     | Chi phí phải trả                                                                               | 1   | Liability |      |                          |
| 336     | Phải trả nội bộ                                                                                | 1   | Liability | có   |                          |
| 3361    | Phải trả nội bộ về vốn kinh doanh                                                              | 2   | Liability |      |                          |
| 3362    | Phải trả nội bộ về chênh lệch tỷ giá                                                           | 2   | Liability |      |                          |
| 3363    | Phải trả nội bộ về chi phí đi vay đủ điều kiện được vốn hoá                                    | 2   | Liability |      |                          |
| 3368    | Phải trả nội bộ khác                                                                           | 2   | Liability |      |                          |
| 337     | Thanh toán theo tiến độ hợp đồng xây dựng                                                      | 1   | Liability |      |                          |
| 338     | Phải trả, phải nộp khác                                                                        | 1   | Liability | có   |                          |
| 3381    | Tài sản thừa chờ giải quyết                                                                    | 2   | Liability |      |                          |
| 3382    | Kinh phí công đoàn                                                                             | 2   | Liability |      |                          |
| 3383    | Bảo hiểm xã hội                                                                                | 2   | Liability |      |                          |
| 3384    | Bảo hiểm y tế                                                                                  | 2   | Liability |      |                          |
| 3386    | Bảo hiểm thất nghiệp                                                                           | 2   | Liability |      |                          |
| 3387    | Doanh thu chờ phân bổ                                                                          | 2   | Liability |      |                          |
| 3388    | Phải trả, phải nộp khác                                                                        | 2   | Liability | có   |                          |
| 33881   | Các khoản phải trả, phải nộp khác (thêm, ngoài Phụ lục II)                                     | 3   | Liability |      |                          |
| 33882   | Tài khoản tạm đầu kỳ (thêm, ngoài Phụ lục II)                                                  | 3   | Liability |      | Temporary                |
| 341     | Vay và nợ thuê tài chính                                                                       | 1   | Liability | có   |                          |
| 3411    | Các khoản đi vay                                                                               | 2   | Liability |      |                          |
| 3412    | Nợ thuê tài chính                                                                              | 2   | Liability |      |                          |
| 343     | Trái phiếu phát hành                                                                           | 1   | Liability | có   |                          |
| 3431    | Trái phiếu thường                                                                              | 2   | Liability |      |                          |
| 3432    | Trái phiếu chuyển đổi                                                                          | 2   | Liability |      |                          |
| 344     | Nhận ký quỹ, ký cược                                                                           | 1   | Liability |      |                          |
| 347     | Thuế thu nhập hoãn lại phải trả                                                                | 1   | Liability |      |                          |
| 352     | Dự phòng phải trả                                                                              | 1   | Liability | có   |                          |
| 3521    | Dự phòng bảo hành sản phẩm, hàng hóa                                                           | 2   | Liability |      |                          |
| 3522    | Dự phòng bảo hành công trình xây dựng                                                          | 2   | Liability |      |                          |
| 3523    | Dự phòng tái cơ cấu doanh nghiệp                                                               | 2   | Liability |      |                          |
| 3525    | Dự phòng phải trả khác                                                                         | 2   | Liability |      |                          |
| 353     | Quỹ khen thưởng, phúc lợi                                                                      | 1   | Liability | có   |                          |
| 3531    | Quỹ khen thưởng                                                                                | 2   | Liability |      |                          |
| 3532    | Quỹ phúc lợi                                                                                   | 2   | Liability |      |                          |
| 3533    | Quỹ phúc lợi đã hình thành TSCĐ                                                                | 2   | Liability |      |                          |
| 3534    | Quỹ thưởng ban quản lý điều hành công ty                                                       | 2   | Liability |      |                          |
| 356     | Quỹ phát triển khoa học và công nghệ                                                           | 1   | Liability | có   |                          |
| 3561    | Quỹ phát triển khoa học và công nghệ                                                           | 2   | Liability |      |                          |
| 3562    | Quỹ phát triển khoa học và công nghệ đã hình thành tài sản                                     | 2   | Liability |      |                          |
| 357     | Quỹ bình ổn giá                                                                                | 1   | Liability |      |                          |
| 411     | Vốn đầu tư của chủ sở hữu                                                                      | 1   | Equity    | có   |                          |
| 4111    | Vốn góp của chủ sở hữu                                                                         | 2   | Equity    | có   |                          |
| 41111   | Cổ phiếu phổ thông có quyền biểu quyết                                                         | 3   | Equity    |      | Equity                   |
| 41112   | Cổ phiếu ưu đãi                                                                                | 3   | Equity    |      | Equity                   |
| 4112    | Thặng dư vốn                                                                                   | 2   | Equity    |      | Equity                   |
| 4113    | Quyền chọn chuyển đổi trái phiếu                                                               | 2   | Equity    |      | Equity                   |
| 4118    | Vốn khác                                                                                       | 2   | Equity    |      | Equity                   |
| 412     | Chênh lệch đánh giá lại tài sản                                                                | 1   | Equity    |      | Equity                   |
| 413     | Chênh lệch tỷ giá hối đoái                                                                     | 1   | Equity    |      | Equity                   |
| 414     | Quỹ đầu tư phát triển                                                                          | 1   | Equity    |      | Equity                   |
| 418     | Các quỹ khác thuộc vốn chủ sở hữu                                                              | 1   | Equity    |      | Equity                   |
| 419     | Cổ phiếu mua lại của chính mình                                                                | 1   | Equity    |      | Equity                   |
| 421     | Lợi nhuận sau thuế chưa phân phối                                                              | 1   | Equity    | có   |                          |
| 4211    | Lợi nhuận sau thuế chưa phân phối lũy kế đến cuối năm trước                                    | 2   | Equity    |      | Equity                   |
| 4212    | Lợi nhuận sau thuế chưa phân phối năm nay                                                      | 2   | Equity    |      | Equity                   |
| 511     | Doanh thu bán hàng và cung cấp dịch vụ                                                         | 1   | Income    |      | Income Account           |
| 515     | Doanh thu hoạt động tài chính                                                                  | 1   | Income    |      | Income Account           |
| 521     | Các khoản giảm trừ doanh thu                                                                   | 1   | Income    |      |                          |
| 621     | Chi phí nguyên liệu, vật liệu trực tiếp                                                        | 1   | Expense   |      | Expense Account          |
| 622     | Chi phí nhân công trực tiếp                                                                    | 1   | Expense   |      | Expense Account          |
| 623     | Chi phí sử dụng máy thi công                                                                   | 1   | Expense   | có   |                          |
| 6231    | Chi phí nhân công                                                                              | 2   | Expense   |      | Expense Account          |
| 6232    | Chi phí vật liệu                                                                               | 2   | Expense   |      | Expense Account          |
| 6233    | Chi phí dụng cụ sản xuất                                                                       | 2   | Expense   |      | Expense Account          |
| 6234    | Chi phí khấu hao máy thi công                                                                  | 2   | Expense   |      | Depreciation             |
| 6237    | Chi phí dịch vụ mua ngoài                                                                      | 2   | Expense   |      | Expense Account          |
| 6238    | Chi phí bằng tiền khác                                                                         | 2   | Expense   |      | Expense Account          |
| 627     | Chi phí sản xuất chung                                                                         | 1   | Expense   | có   |                          |
| 6271    | Chi phí nhân viên phân xưởng                                                                   | 2   | Expense   |      | Expense Account          |
| 6272    | Chi phí vật liệu                                                                               | 2   | Expense   |      | Expense Account          |
| 6273    | Chi phí dụng cụ sản xuất                                                                       | 2   | Expense   |      | Expense Account          |
| 6274    | Chi phí khấu hao TSCĐ                                                                          | 2   | Expense   |      | Depreciation             |
| 6275    | Thuế, phí, lệ phí                                                                              | 2   | Expense   |      | Expense Account          |
| 6277    | Chi phí dịch vụ mua ngoài                                                                      | 2   | Expense   |      | Expense Account          |
| 6278    | Chi phí bằng tiền khác                                                                         | 2   | Expense   |      | Expense Account          |
| 632     | Giá vốn hàng bán                                                                               | 1   | Expense   | có   |                          |
| 6321    | Giá vốn hàng bán (chi tiết) (thêm, ngoài Phụ lục II)                                           | 2   | Expense   |      | Cost of Goods Sold       |
| 6322    | Chênh lệch giá trị kho (thêm, ngoài Phụ lục II)                                                | 2   | Expense   |      | Stock Adjustment         |
| 635     | Chi phí tài chính                                                                              | 1   | Expense   |      | Expense Account          |
| 641     | Chi phí bán hàng                                                                               | 1   | Expense   | có   |                          |
| 6411    | Chi phí nhân viên                                                                              | 2   | Expense   |      | Expense Account          |
| 6412    | Chi phí vật liệu, bao bì                                                                       | 2   | Expense   |      | Expense Account          |
| 6413    | Chi phí dụng cụ, đồ dùng                                                                       | 2   | Expense   |      | Expense Account          |
| 6414    | Chi phí khấu hao TSCĐ                                                                          | 2   | Expense   |      | Depreciation             |
| 6415    | Thuế, phí, lệ phí                                                                              | 2   | Expense   |      | Expense Account          |
| 6417    | Chi phí dịch vụ mua ngoài                                                                      | 2   | Expense   |      | Expense Account          |
| 6418    | Chi phí bằng tiền khác                                                                         | 2   | Expense   |      | Expense Account          |
| 642     | Chi phí quản lý doanh nghiệp                                                                   | 1   | Expense   | có   |                          |
| 6421    | Chi phí nhân viên quản lý                                                                      | 2   | Expense   |      | Expense Account          |
| 6422    | Chi phí vật liệu quản lý                                                                       | 2   | Expense   |      | Expense Account          |
| 6423    | Chi phí đồ dùng văn phòng                                                                      | 2   | Expense   |      | Expense Account          |
| 6424    | Chi phí khấu hao TSCĐ                                                                          | 2   | Expense   |      | Depreciation             |
| 6425    | Thuế, phí và lệ phí                                                                            | 2   | Expense   |      | Expense Account          |
| 6426    | Chi phí dự phòng                                                                               | 2   | Expense   |      | Expense Account          |
| 6427    | Chi phí dịch vụ mua ngoài                                                                      | 2   | Expense   |      | Expense Account          |
| 6428    | Chi phí bằng tiền khác                                                                         | 2   | Expense   |      | Expense Account          |
| 711     | Thu nhập khác                                                                                  | 1   | Income    |      | Income Account           |
| 811     | Chi phí khác                                                                                   | 1   | Expense   |      | Expense Account          |
| 821     | Chi phí thuế thu nhập doanh nghiệp                                                             | 1   | Expense   | có   |                          |
| 8211    | Chi phí thuế TNDN hiện hành                                                                    | 2   | Expense   | có   |                          |
| 82111   | Chi phí thuế thu nhập doanh nghiệp hiện hành theo quy định của Luật thuế thu nhập doanh nghiệp | 3   | Expense   |      |                          |
| 82112   | Chi phí thuế thu nhập doanh nghiệp bổ sung theo quy định về thuế tối thiểu toàn cầu            | 3   | Expense   |      |                          |
| 8212    | Chi phí thuế TNDN hoãn lại                                                                     | 2   | Expense   |      |                          |
| 911     | Xác định kết quả kinh doanh                                                                    | 1   | Equity    |      |                          |

## Số dư một bên (`balance_must_be`) và khoản phải trả đầu tư (2026-12-09)

Mười sáu tài khoản mà phần "Kết cấu và nội dung phản ánh" của TT99 chỉ ghi số dư MỘT bên (không có câu "có thể có số dư bên ...") mang `balance_must_be` ngay trong sơ đồ (`vn_tt99_2025.json`, bộ nạp `chart.ts` + `chart-load.ts` đọc cột; migration `202612090200_tt99_balance_must_be` đặt cho công ty đã nạp). Bút toán làm số dư đổi sang bên kia bị `posting.ts` từ chối (`ACCOUNTING_GL_BALANCE_MUST_BE`). Nợ: 1362, 1363, 1368 (TK 136, Công báo 1565+1566 tr. 78), 1388 (TK 138, tr. 84), 141 (tr. 90), 244 (Công báo 1569+1570 tr. 63). Có: 335 (Công báo 1571+1572 tr. 6), 3362, 3363, 3368 (TK 336, tr. 8), 3412 (TK 341, tr. 25), 3431 (TK 343, tr. 36), 3521, 3522, 3523, 3525 (TK 352, tr. 52). Nguồn và số trang ở `tests/fixtures/circulars/tt99/accounts.json` (`balanceMustBe`), đối chiếu máy bởi `tt99-compare.mjs --strict`.

3387 KHÔNG nằm trong số đó: TK 338 ghi "có thể có số dư bên Nợ" (Công báo 1571+1572 tr. 15) và hướng dẫn mã 135, 215 của B01 lấy "số dư Nợ" của 338; B01 hiện chưa có dòng cho số dư Nợ của 3387 (nhóm TT99-319 chỉ đọc bên Có). Việc này chờ chủ app quyết.

B03 gián tiếp, mã 11: khoản phải trả người bán phát sinh khi mua TSCĐ chịu (phiếu ghi Có phải trả người bán, Nợ 211, 213, 217 hoặc nhóm 241) và các phiếu thanh toán, giấy báo trỏ vào phiếu đó (`against_voucher`) thuộc hoạt động đầu tư, không thuộc "tăng, giảm các khoản phải trả" của hoạt động kinh doanh (hướng dẫn mã 21, Công báo 1581+1582 tr. 25 đến 26). `tt99.accountMovement` có tham số `excludeInvestingPayables` (đặt cho mã 11 bởi migration `202612090300_tt99_b03_investing_payables`) và `tt99.cashDirect` đưa tiền trả người bán loại đó vào mã 21 ở cả hai phương pháp. Chưa tách: tiền ứng trước cho nhà thầu không trỏ vào phiếu nào (vẫn ở kinh doanh) và TK 242.
