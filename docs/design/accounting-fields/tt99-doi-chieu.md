# Đối chiếu erp2 với văn bản gốc Thông tư 99/2025/TT-BTC

Lập 2026-12-09 theo lệnh của chủ dự án: mọi thứ erp2 nói là "theo Thông tư 99" phải đúng từng chữ, từng số hiệu với thông tư, cấm thừa, cấm thiếu. Đợt này chỉ đối chiếu và viết tài liệu; chưa sửa mã, sơ đồ, khuôn, mẫu in, migration. Phần Thông tư 133 do phiên khác làm.

## 0. Kết quả trong một đoạn

Sơ đồ tài khoản của erp2 có đủ 184 tài khoản của Phụ lục II, đúng số hiệu, đúng tên từng chữ, đúng cha và đúng thứ tự, nhưng thêm 5 tài khoản không có trong thông tư (6321, 6322, 33881, 33882, 4131) và đổi 3 tài khoản lá của thông tư thành nhóm (632, 3388, 413). B01 đủ 126 mã số, đúng thứ tự, sai chữ ở 7 dòng, và có 24 chỉ tiêu mà nhóm của chúng không có tài khoản nào (luôn bằng 0 nếu không có nguồn khác). B02 thiếu mã số 70 và 71. B03 (hai khuôn) đủ mã số nhưng thiếu các dòng tiêu đề I, II, III (và "2. Điều chỉnh cho các khoản" ở gián tiếp), một dòng sai chữ ("Thuế TNDN đã nộp"). Cả ba báo cáo có thêm dòng kiểm và dòng trợ giúp không có trong mẫu. Sáu mẫu in (B01, B02, B03 hai phương pháp, 01-TT, 02-TT) đều không chép đúng dòng ban hành, thêm dòng "Mã số thuế" mà mẫu không có, và 01-TT, 02-TT thiếu ba dòng của mẫu, sai chữ ký Giám đốc, 02-TT sai thứ tự ký.

## 1. Nguồn và độ tin cậy

| Nguồn                                                                                                                                                                                                                                                              | Dùng làm gì                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Công báo, trang văn bản https://congbao.chinhphu.vn/van-ban/thong-tu-so-99-2025-tt-btc-46529.htm (lấy 2026-12-09) và 10 tệp PDF có lớp chữ kèm theo, Công báo số 1563+1564 đến 1581+1582 ngày 16-11-2025 (đường dẫn trong `source.documents` của từng tệp fixture) | Chữ máy đọc được. Đối chiếu máy mọi mã số, tên, hướng dẫn lập                                                                       |
| PDF ký số của Bộ Tài chính, 778 trang, ký 30/10/2025, https://einvoice.vn/FileUpload/images/File/dd667042-286c-40c7-b29b-e7744329f28f.pdf (lấy 2026-12-09)                                                                                                         | Bản scan không có lớp chữ. Trích bằng mắt từ ảnh trang (`pdftoppm -r 100`), là bản theo đúng chỉ dẫn "khác nhau thì theo PDF ký số" |
| Bản gõ lại Phụ lục II, Google Docs (không chính thức)                                                                                                                                                                                                              | Chỉ để lấy chữ cho 184 tài khoản, sau đó so từng dòng với ảnh bảy trang PDF ký số và với Công báo                                   |

Văn bản sửa đổi, đính chính: trang Công báo của Thông tư 99 ghi 0 văn bản ở mục "Văn bản sửa đổi bổ sung/đính chính" và 0 ở "Văn bản bị sửa đổi bổ xung/được đính chính" (lấy 2026-12-09); một tìm kiếm trên mạng cũng không thấy thông tư sửa đổi hay đính chính. Do đó áp bản gốc. vbpl.vn, mof.gov.vn trả trang khung, thuvienphapluat.vn trả 403: không dùng.

Độ chính xác của fixture:

- `accounts.json`: 184 trên 184 số hiệu khớp Công báo; 170 tên khớp từng chữ, các tên còn lại khác chỉ do dòng gập khi đọc máy; hai tên khác thật là 1363 và 3363 ("vốn hoá" ở PDF ký số, "vốn hóa" ở Công báo và bản gõ lại; theo PDF ký số).
- `b01-dn.json`, `b02-dn.json`, `b03-dn-*.json`: mọi mã số và tên khớp Công báo từng chữ, trừ "luỹ" (PDF ký số) và "lũy" (Công báo) ở 223, 226, 229, 242 của B01, và khoảng trắng quanh dấu phép tính trong tên dòng (PDF ký số: `(50 = 20+30+40)`, `{30 = 20 +21 + 22 ...}`; Công báo thêm khoảng trắng đều). Theo PDF ký số.
- `howTo` (hướng dẫn lập, Phụ lục IV mục 2): chép bằng mắt rồi so máy với Công báo: 904 câu, 894 khớp từng chữ; 10 câu lệch do bố cục công thức hoặc phân số, khoảng trắng, hoặc lỗi in của Công báo ("chi tiêu").
- `forms.json`: nhãn, dòng đầu mẫu, thứ tự ký, dòng ban hành khớp Công báo. Số dấu chấm của dòng chấm không chép đúng số lượng.

Phạm vi đã lấy: Phụ lục II mục A (tài khoản), Phụ lục IV mục 1 (B01-DN, B02-DN, B03-DN hai phương pháp), Phụ lục IV mục 2 (hướng dẫn lập các mẫu đó), Phụ lục I mẫu 01-TT, 02-TT. Các mẫu còn lại của Phụ lục IV mục 1 (B01-DNKLT, B01a/b, B02a/b, B03a/b, B09-DN, B09-DNKLT, B09a-DN) đã chép vào fixture ở đợt sau, xem mục 12; erp2 chưa có các mẫu đó (xem 8).

## 2. Sơ đồ tài khoản (Phụ lục II, trang tệp PDF 93 đến 99)

Chạy `node --no-warnings scripts/circulars/tt99-compare.mjs` để lấy lại mọi con số dưới đây.

### 2.1 Số đếm

|                                           | Thông tư (cấp 1/2/3/4) | erp2 |
| ----------------------------------------- | ---------------------- | ---- |
| Tài khoản                                 | 184 (71/101/10/2)      | 189  |
| Thiếu                                     |                        | 0    |
| Sai số hiệu, sai cha, sai thứ tự, sai tên |                        | 0    |
| Thừa                                      |                        | 5    |
| Lá của thông tư thành nhóm                |                        | 3    |

### 2.2 Thừa

| Số hiệu | Tên trong erp2                            | Dưới | Loại ERPNext       | Vì sao có                                                                                 |
| ------- | ----------------------------------------- | ---- | ------------------ | ----------------------------------------------------------------------------------------- |
| 6321    | Giá vốn hàng bán (chi tiết)               | 632  | Cost of Goods Sold | ERPNext cần loại này; mặc định `default_expense_account`                                  |
| 6322    | Chênh lệch giá trị kho                    | 632  | Stock Adjustment   | cần loại Stock Adjustment; `stock_adjustment_account`                                     |
| 33881   | Các khoản phải trả, phải nộp khác         | 3388 |                    | tách 3388 ra để có 33882                                                                  |
| 33882   | Tài khoản tạm đầu kỳ                      | 3388 | Temporary          | công cụ hoá đơn đầu kỳ cần tài khoản Temporary                                            |
| 4131    | Chênh lệch tỷ giá do đánh giá lại cuối kỳ | 413  | Equity             | `unrealized_exchange_gain_loss_account`; thêm ở B17, tài liệu cũ chỉ ghi 4 tài khoản thêm |

Ba tài khoản lá của thông tư thành nhóm vì có con thêm: 632, 3388, 413. Hai tài khoản đó trong thông tư là tài khoản cấp 2 hoặc cấp 1 không có con ở các dòng đó (Phụ lục II tr. 3 đến 7).

Ghi chú pháp lý để điều phối cân nhắc: Điều 11 khoản 2 của thông tư (Công báo 1563+1564 tr. 29) cho doanh nghiệp "sửa đổi, bổ sung về tên, số hiệu, kết cấu và nội dung phản ánh" của tài khoản miễn là không làm thay đổi hay ảnh hưởng chỉ tiêu trên báo cáo tài chính và doanh nghiệp ban hành Quy chế hạch toán kế toán. Riêng tài khoản 632 thông tư viết "Doanh nghiệp có thể mở thêm các tài khoản chi tiết giá vốn hàng bán cho phù hợp với đặc điểm hoạt động ... (như: giá vốn hàng hóa, sản phẩm, dịch vụ, BĐSĐT,...)" (Công báo 1573+1574 tr. 56). Nghĩa là việc thêm tài khoản là hợp pháp có điều kiện; việc cấm thừa là quyết định của chủ dự án, không phải của thông tư. Đề xuất dưới đây theo lệnh của chủ dự án (không thêm).

### 2.3 Gốc cây

Thông tư không có "gốc" mà có tám dòng tiêu đề loại: "Loại tài khoản tài sản", "Loại tài khoản nợ phải trả", "Loại tài khoản vốn chủ sở hữu", "Loại tài khoản doanh thu", "Loại tài khoản chi phí sản xuất, kinh doanh", "Loại tài khoản thu nhập khác", "Loại tài khoản chi phí khác", "Tài khoản xác định kết quả kinh doanh" (Phụ lục II tr. 1, 3, 4, 5, 6, 7). erp2 có năm gốc ERPNext tên "Tài sản", "Nợ phải trả", "Vốn chủ sở hữu", "Doanh thu và thu nhập khác", "Chi phí": các tên này không phải cách thông tư gọi.

Đề xuất tên gốc, chỉ dùng chữ của thông tư:

- Asset: "Loại tài khoản tài sản"
- Liability: "Loại tài khoản nợ phải trả"
- Equity: "Loại tài khoản vốn chủ sở hữu"
- Income: "Loại tài khoản doanh thu, loại tài khoản thu nhập khác" (gộp hai loại 5 và 7 vào một gốc, vì ERPNext chỉ có hai gốc lãi lỗ)
- Expense: "Loại tài khoản chi phí sản xuất, kinh doanh, loại tài khoản chi phí khác" (loại 6 và 8)

Xung đột điều phối quyết: 911 "Xác định kết quả kinh doanh" là một loại riêng trong thông tư nhưng ERPNext buộc nó dưới một trong năm gốc. erp2 đang đặt dưới Vốn chủ sở hữu (tài liệu `he-thong-tai-khoan-tt99.md`, mục "Quyết định về gốc", giữ nguyên được vì không thêm nút nào); nếu muốn tên gốc đúng từng chữ thì cần quyết định gốc nào chứa 911.

### 2.4 Tài khoản mặc định của công ty (`vn_tt99_2025.defaults.json`)

Ba giá trị trỏ vào tài khoản không có trong thông tư: `unrealized_exchange_gain_loss_account` = 4131, `default_expense_account` = 6321, `stock_adjustment_account` = 6322. Các số còn lại (131, 331, 111, 112, 511, 811, 635, 515, 3387, 242, 156, 2141, 6424, 2411, 6427) đều là tài khoản của thông tư. Ghi chú: làm tròn (`round_off_account`) và xoá nợ (`write_off_account`) cùng đặt 811; thông tư không có tài khoản làm tròn riêng, 811 "Chi phí khác" (Công báo 1573+1574 tr. 81) và 711 "Thu nhập khác" là nơi hạch toán các khoản này nên đủ cơ sở, nhưng ERPNext chỉ nhận một tài khoản làm tròn, nên chênh lệch dương cũng đi vào 811 (số âm).

Thuế mẫu (`vn_tt99_2025.taxes.json`): chỉ dùng 33311 và 1331 (cả hai có trong thông tư). Tên mẫu "Thuế GTGT 10%", "5%", "8%", "0%" là thuế suất theo luật thuế, không thuộc nội dung TT99; không đối chiếu.

### 2.5 Các loại tài khoản bắt buộc của ERPNext (`constants.ts`) và đề xuất gán cho tài khoản có sẵn

`MANDATORY_ACCOUNT_TYPES`: Cost of Goods Sold, Depreciation, Fixed Asset, Payable, Receivable, Stock Adjustment, Bank, Cash, Stock. Hiện bảy trong chín đã nằm trên tài khoản của thông tư (Cash 111, Bank 112, Receivable 131, Payable 331, Stock 151 đến 158, Fixed Asset 211, 212, 213, 217, 215121, Depreciation 6234, 6274, 6414, 6424). Hai loại còn lại và `Temporary` nằm trên tài khoản thêm:

| Loại ERPNext                            | Hiện ở       | Đề xuất                               | Vì sao đúng theo giải thích nội dung kết cấu tài khoản                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | ------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cost of Goods Sold                      | 6321 (thừa)  | 632                                   | 632 "Giá vốn hàng bán" phản ánh trị giá vốn hàng bán và là tài khoản kết chuyển sang 911 (Công báo 1573+1574 tr. 54 đến 55). Bỏ 6321; 632 trở lại là lá                                                                                                                                                                                                                         |
| Stock Adjustment                        | 6322 (thừa)  | XUNG ĐỘT, điều phối quyết (cách dưới) | Thông tư không có tài khoản chênh lệch kiểm kho. Hao hụt, mất mát hàng tồn kho "phải tính ngay vào giá vốn hàng bán" nên về 632 (632 điểm 1.d, tr. 54); mà 632 đã mang loại Cost of Goods Sold, và mỗi tài khoản một loại. Hàng thừa chưa rõ nguyên nhân vào 3381 "Tài sản thừa chờ giải quyết", đã rõ thì vào ngay tài khoản liên quan (338 điểm 2, Công báo 1571+1572 tr. 16) |
| Temporary                               | 33882 (thừa) | XUNG ĐỘT, điều phối quyết (cách dưới) | Thông tư không có tài khoản tạm đầu kỳ; số dư đầu kỳ được chuyển thẳng vào từng tài khoản (Điều 29, Công báo 1563+1564 tr. 52 đến 53)                                                                                                                                                                                                                                           |
| `unrealized_exchange_gain_loss_account` | 4131 (thừa)  | 413                                   | 413 "Chênh lệch tỷ giá hối đoái" là chính tài khoản phản ánh chênh lệch đánh giá lại cuối kỳ (Phụ lục II tr. 5); bỏ 4131, 413 lại là lá (loại Equity gắn 413)                                                                                                                                                                                                                   |
| `default_expense_account`               | 6321 (thừa)  | 632                                   | như trên                                                                                                                                                                                                                                                                                                                                                                        |

Hai xung đột, các cách:

1. Stock Adjustment. (a) Không gán loại này cho tài khoản nào; `stock_adjustment_account` trỏ 632 qua tệp `.defaults.json`; bỏ Stock Adjustment khỏi `MANDATORY_ACCOUNT_TYPES` cho sơ đồ TT99 (cần sửa `assertChartComplete`, chấp nhận "tệp mặc định nêu tài khoản"). Đây là cách tôi khuyến nghị: hợp với 632 điểm 1.d và không thêm tài khoản. (b) Gán loại cho 811 như quyết định cũ (đã ghi ở `he-thong-tai-khoan-tt99.md`): mâu thuẫn 632 điểm 1.d vì hao hụt trong định mức phải vào giá vốn, không vào 811. (c) Dùng Điều 11.2 để mở tài khoản con của 632 kèm Quy chế hạch toán: trái lệnh cấm thừa.
2. Temporary. (a) Gán cho 3388 "Phải trả, phải nộp khác" ("các khoản phải trả khác ngoài nội dung 3381 đến 3387", Công báo 1571+1572 tr. 17): là tài khoản phải trả không thuộc nhóm nào, hợp làm tài khoản treo; 3388 đã vào B01 mã 320 nên B01 không lệch như tình trạng dev hiện nay (33882 chưa gán nhóm khiến 280 và 440 lệch 954,5 triệu). Điểm yếu: một tài khoản thật của thông tư bị dùng làm tài khoản treo, số dư thật của 3388 lẫn với số treo. (b) Bỏ công cụ hoá đơn đầu kỳ dùng tài khoản Temporary, nhập số dư đầu kỳ bằng bút toán thẳng như Điều 29. (c) Giữ 33882: trái lệnh cấm thừa. Khuyến nghị (a) kèm điều kiện cuối kỳ nhập liệu số dư treo phải bằng 0.

### 2.6 Loại tài khoản khác, không đụng

Accumulated Depreciation (2141, 2142, 2143, 2147, 215122), Capital Work in Progress (2411, 2412), Tax (1331, 1332, 33311, 33312, 3332, 3333, 3335, 33381), Equity, Income Account (511, 515, 711), Expense Account, đều ở tài khoản của thông tư. Các loại `Asset Received But Not Billed`, `Stock Received But Not Billed`, `Expenses Included In Valuation`, `Service Received But Not Billed`, `Round Off`: chưa có tài khoản nào mang loại này (`assetReceivedButNotBilled` trong `COMPANY_ACCOUNT_FIELDS` để trống). Thông tư cũng không có tài khoản tương ứng; khi phần Kho/Tài sản cần, xử lý như mục 2.5, không thêm tài khoản.

## 3. Nhóm chỉ tiêu `TT99-...` (`tt99-categories.ts`, 108 nhóm)

Đây là nhóm nội bộ của erp2 để cộng tài khoản vào chỉ tiêu, không phải nội dung thông tư; đối chiếu qua kết quả cộng ra mã số. 24 chỉ tiêu B01, 2 chỉ tiêu B02, 4 dòng B03 gián tiếp, 1 dòng B03 trực tiếp có nhóm không gắn với tài khoản nào trong sơ đồ (nên bằng 0 nếu không có nguồn khác). Danh sách đầy đủ: `node --no-warnings scripts/circulars/tt99-compare.mjs | grep "nhóm không gắn"`.

- B01: 112 (cần chi tiết 1281, 1288 theo kỳ hạn), 124, 125, 126, 151, 152, 165, 214, 215, 216, 238, 251, 265, 266, 271, 273, 333, 334, 336, 337, 338, 339, 341, 343. Phần lớn là dòng dài hạn và dòng tách theo kỳ hạn hoặc theo chi tiết của một tài khoản; hướng dẫn lập của thông tư dựa vào "số dư chi tiết" của tài khoản (ví dụ mã 271 là chi tiết của 242 trên 12 tháng, mã 333 là số dư Có chi tiết của 333). Nếu tài liệu 6.6 của `gd2-bao-cao.md` coi các dòng này lấy từ nguồn tuỳ biến thì phải kiểm lại; theo mã hiện tại các dòng này đọc nhóm trống.
- B02: mã 21 "Lãi/lỗ của hoạt động bán, thanh lý bất động sản đầu tư" và mã 24 "Trong đó: Chi phí đi vay" (thông tư lấy từ chi tiết của 635 và từ 511, 632 của hoạt động BĐSĐT); cả hai luôn bằng 0 vì không tài khoản nào mang nhóm đó.
- B03 gián tiếp: mã 03, 06, 12 và 60 (dòng 60 cần nhóm 112 "tương đương tiền", cũng rỗng ở trực tiếp).

Ngoài ra script in "tín hiệu cho người rà": tài khoản mà hướng dẫn lập nêu nhưng nhóm erp2 không cộng, và ngược lại. Đó là phép so cơ học tài khoản nêu trong văn xuôi với tài khoản trong nhóm. Từ 2026-12-10 mỗi tín hiệu có một phán quyết kèm lý do trong `tests/fixtures/circulars/tt99/howto-verdicts.json` (TT133: `tests/fixtures/circulars/tt133/howto-verdicts.json`); `--strict` đỏ khi thiếu phán quyết, khi phán quyết khác `khớp` (không còn loại "chủ đích": lệch chữ hướng dẫn thì sửa mã) hoặc khi phán quyết không còn tín hiệu. Cách lấy số từng chỉ tiêu nằm ở `cach-lay-so.md` mục 7.

## 4. B01-DN (Phụ lục IV mục 1, trang tệp PDF 602 đến 606; hướng dẫn lập trang tệp 688 đến 721)

|                                     | Thông tư | erp2 |
| ----------------------------------- | -------- | ---- |
| Chỉ tiêu có mã số                   | 126      | 126  |
| Thiếu, thừa mã số, sai thứ tự mã số |          | 0    |
| Dòng tiêu đề không mã số            | 0        | 0    |

Sai chữ (7 dòng):

- 223, 226, 229, 242: thông tư "- Giá trị hao mòn luỹ kế (*)", erp2 "lũy" (PDF tr. 3 của phụ lục).
- 232: thông tư "a) Súc vật nuôi cho sản phẩm định kỳ chưa đến giai đoạn trưởng thành", erp2 "a) Chưa đến giai đoạn trưởng thành".
- 233: thông tư "b) Súc vật nuôi cho sản phẩm định kỳ đến giai đoạn trưởng thành", erp2 "b) Đến giai đoạn trưởng thành".
- 300: thông tư "C – NỢ PHẢI TRẢ" (gạch dài), erp2 "C - NỢ PHẢI TRẢ".
  Dòng 235 và 420a viết "lũy" trong thông tư, erp2 đúng.

Thừa: 6 dòng trợ giúp ẩn (`h163_ad`, `h163_s`, `h420a_ad`, `h420a_u`, `h420b_ad`, `h420b_u`) và dòng hiện ra `check_balance` "Chênh lệch kiểm: tổng tài sản trừ tổng nguồn vốn". Mẫu của thông tư không có. Dòng trợ giúp chỉ phục vụ tính; dòng kiểm hiện ra là thừa so với mẫu.

Công thức tổng: 100, 110, 120, ... 440 và 280 đúng với hướng dẫn lập và với tên dòng; không có công thức nào lệch.

Cột: thông tư "Số cuối năm (3)" và "Số đầu năm (3)" (ghi chú 3: kỳ năm dương lịch có thể ghi "31.12.X", "01.01.X"). erp2 in `tt99ColumnTitles`: "Số cuối năm", "Số đầu năm"; khi so sánh năm trước hoặc kỳ trước đổi thành "Cùng kỳ năm trước", "Kỳ trước": không phải chữ của mẫu.

## 5. B02-DN (Phụ lục IV mục 1, trang tệp 610; hướng dẫn lập trang tệp 722 đến 733)

|                   | Thông tư | erp2                                                                           |
| ----------------- | -------- | ------------------------------------------------------------------------------ |
| Chỉ tiêu có mã số | 21       | 19                                                                             |
| Thiếu             |          | 70 "19. Lãi cơ bản trên cổ phiếu (_)", 71 "20. Lãi suy giảm trên cổ phiếu (_)" |

Thừa: ba dòng trợ giúp ẩn (`h23_a`, `h23_b`, `h_check_all`) và dòng hiện ra `check_pl` "Chênh lệch kiểm: tài khoản doanh thu, chi phí chưa gán nhóm hoặc chưa kết chuyển sang 154".

Sai chữ (khoảng trắng, dấu gạch): mã 10 "(10 = 01 – 02)" (gạch dài), mã 30 "{30 = 20 +21 + 22 - (23 + 25 + 26)}", mã 60 "(60 = 50 – 51 - 52)": erp2 dùng gạch ngắn và khoảng trắng đều. Mức "dấu", ghi để chuẩn tuyệt đối.

Chú thích dưới mẫu "(*) Chỉ áp dụng tại công ty cổ phần" chỉ đi cùng 70, 71: thông tư coi hai dòng này thuộc mẫu; việc ẩn với công ty không phải cổ phần là quyền của doanh nghiệp theo Điều 17 khoản 4 (miễn trình bày chỉ tiêu không có số liệu, không đánh lại mã số; Công báo 1563+1564 tr. 33). Sửa: thêm hai dòng vào khuôn, giá trị tính theo hướng dẫn 3.20, 3.21 (Công báo 1581+1582), ẩn khi trống.

Công thức: 10, 20, 30, 40, 50, 60 đúng với tên dòng của thông tư.

Cột: "Năm nay", "Năm trước" đúng.

## 6. B03-DN, hai phương pháp (Phụ lục IV mục 1, trang tệp 611 đến 614; hướng dẫn lập trang tệp 733 đến 762)

|                          | Thông tư gián tiếp | erp2 | Thông tư trực tiếp | erp2 |
| ------------------------ | ------------------ | ---- | ------------------ | ---- |
| Chỉ tiêu có mã số        | 37                 | 37   | 27                 | 27   |
| Dòng tiêu đề không mã số | 4                  | 0    | 3                  | 0    |

Thiếu: "I. Lưu chuyển tiền từ hoạt động kinh doanh", "II. Lưu chuyển tiền từ hoạt động đầu tư", "III. Lưu chuyển tiền từ hoạt động tài chính" (cả hai khuôn) và "2. Điều chỉnh cho các khoản" (gián tiếp). Theo thông tư các dòng này không có mã số và không có số.

Sai chữ: trực tiếp mã 05 "5. Thuế thu nhập doanh nghiệp đã nộp", erp2 "5. Thuế TNDN đã nộp". Gián tiếp mã 05 đúng. Dấu: "(50 = 20+30+40)" và "(70 = 50+60+61)" trong thông tư không có khoảng trắng quanh dấu cộng; erp2 viết "20 + 30 + 40".

Thừa: B03 gián tiếp 5 dòng trợ giúp ẩn, `cash_unclassified` "Chưa phân loại", `check_cash` "Chênh lệch kiểm: dòng tiền chưa phân loại"; B03 trực tiếp 1 dòng trợ giúp ẩn, `cash_unclassified`, `check_cash`.

Dấu (_) và phụ đề: thông tư ghi "(Theo phương pháp trực tiếp) (_)" và "(Theo phương pháp gián tiếp) (*)".

Quy tắc dòng tiền trực tiếp (`FLOW_RULES` trong `flow-profiles.ts`, đối chiếu máy với hướng dẫn 4.1 đến 4.4): các điểm đã đưa kế toán xem (mã 01 thêm đối ứng 3387, 337; 02 thiếu 331; 04 nêu 335 và 341; 06 nêu 333; 21, 25, 26, 33, 34 nêu 331, 131, 171, 41112, 242, 3411) đã xử lý ở giai đoạn B của `cach-lay-so.md`: vai trò dòng tiền và cờ nợ trên tài khoản chi tiết, 331 và 131 của giao dịch đầu tư đọc theo hoá đơn, tài khoản không có quy tắc rơi vào mã thu khác hoặc chi khác. Mỗi điểm còn lại có phán quyết trong `howto-verdicts.json`.

## 7. Mẫu in (`server/print/templates/*.docx`, `scripts/print/build-templates.ts`)

Dòng ban hành trong mã `scripts/print/build-templates.ts:37`: "(Ban hành kèm theo Thông tư số 99/2025/TT-BTC ngày 27/10/2025 của Bộ trưởng Bộ Tài chính)". Mẫu của thông tư (cả sáu mẫu): "(Kèm theo Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)" (B01 PDF tr. 1 của phụ lục IV; 01-TT trang tệp 53, 02-TT trang tệp 54). Sai ở cả 6 mẫu.

| Mẫu                                                                            | Sai, thiếu, thừa                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B01-DN (`b01-dn.docx`)                                                         | dòng "Mẫu số B 01 - DN" thông tư "B 01 – DN" (gạch dài); dòng ban hành; thiếu phụ đề "(Áp dụng cho doanh nghiệp đáp ứng giả định hoạt động liên tục)"; thừa "Mã số thuế: {d.company.taxId}"; 223, 226, 229, 242 "lũy" thay "luỹ"; 232, 233 viết ngắn; 300 "C - NỢ PHẢI TRẢ"                                                                                                               |
| B02-DN (`b02-dn.docx`)                                                         | "Mẫu số" gạch; dòng ban hành; thừa dòng "Mã số thuế"; ba dòng công thức khác dấu như mục 5; thiếu dòng 70, 71                                                                                                                                                                                                                                                                             |
| B03-DN trực tiếp, gián tiếp (`b03-dn-truc-tiep.docx`, `b03-dn-gian-tiep.docx`) | "Mẫu số" gạch; dòng ban hành; thiếu "(*)" ở phụ đề; thừa dòng "Mã số thuế"; thiếu "I.", "II.", "III." (và "2. Điều chỉnh cho các khoản" ở gián tiếp); trực tiếp 05 "Thuế thu nhập doanh nghiệp đã nộp" so với erp2 "Thuế TNDN đã nộp"                                                                                                                                                     |
| 01-TT Phiếu thu (`phieu-thu-01-tt.docx`)                                       | dòng ban hành; thừa "Mã số thuế"; "+ Tỷ giá ngoại tệ (vàng, bạc, đá quý)" thông tư "(vàng bạc, đá quý)"; thiếu dòng "(Liên gửi ra ngoài phải đóng dấu)" và đoạn "Ghi chú: Tùy theo đặc điểm hoạt động sản xuất kinh doanh và yêu cầu quản lý của đơn vị mình, doanh nghiệp được xây dựng, thiết kế biểu mẫu chứng từ kế toán."; "Giám đốc (Ký, họ tên)" thông tư "(Ký, họ tên, đóng dấu)" |
| 02-TT Phiếu chi (`phieu-chi-02-tt.docx`)                                       | như 01-TT; thứ tự ký erp2 Giám đốc, Kế toán trưởng, Người lập phiếu, Thủ quỹ, Người nhận tiền; thông tư Giám đốc, Kế toán trưởng, Thủ quỹ, Người lập phiếu, Người nhận tiền                                                                                                                                                                                                               |

Ghi chú: dòng "Mã số thuế" có lý do thực dụng, nhưng thông tư không có nó. Điều 9 khoản 2 (Công báo 1563+1564 tr. 28) cho doanh nghiệp thiết kế thêm hay sửa biểu mẫu chứng từ nếu có Quy chế hạch toán, Điều 18 khoản 1 (tr. 34) cho bổ sung chỉ tiêu báo cáo; tức là thêm dòng là hợp pháp có điều kiện. Theo lệnh "cấm thừa" xếp vào thừa; điều phối quyết giữ hay bỏ.

Các tệp in `b01-dn.docx`... là tệp đã đóng gói trong `server/print/shipped-templates.ts` (sinh từ `build-templates.ts`); sửa nguồn rồi chạy lại script.

## 8. Chuỗi nhắc thông tư và mẫu thông tư erp2 không có

Chuỗi (vi-VN) nhắc "Thông tư 99": tên và mô tả của ba báo cáo trong `server/ai-reports/catalog-words.ts:62-75` ("Báo cáo tình hình tài chính B01-DN (Thông tư 99)", "theo mẫu B01-DN của Thông tư 99/2025"), `server/print/seeds.ts:34-95` ("Phiếu thu theo Thông tư 99/2025/TT-BTC", "Mẫu số B 01 - DN theo Thông tư 99/2025/TT-BTC"), `server/print/report-data.ts` (chú thích). Số hiệu và tên thông tư đúng ("99/2025/TT-BTC"); các chuỗi mô tả viết "Mẫu số B 01 - DN" bằng gạch ngắn trong khi mẫu là gạch dài, mức dấu. Không thấy chuỗi nào trong `server/locales/*` nêu số mẫu hay tên thông tư.

Thông tư có mà erp2 không có (Điều 17, Công báo 1563+1564 tr. 33): B01-DNKLT, B02-DNKLT, B03-DNKLT (doanh nghiệp không đáp ứng giả định hoạt động liên tục), B01a, B02a, B03a và B01b, B02b, B03b (giữa niên độ đầy đủ và tóm lược), B09-DN, B09-DNKLT, B09a-DN (thuyết minh). Lệnh của chủ dự án nói về phần erp2 đã tuyên bố theo TT99; erp2 chỉ tuyên bố ba báo cáo B01, B02, B03. Việc thiếu các mẫu còn lại là "thiếu" so với hệ thống báo cáo của thông tư (chủ dự án 2026-12-10: đầy đủ, không thừa, không thiếu theo thông tư); văn bản của mọi mẫu đã chép ở mục 12, B02-DNKLT và B03-DNKLT không có mẫu riêng (mục 12.3).

## 9. Kế hoạch sửa (chưa làm)

1. Sơ đồ `vn_tt99_2025.json`, `.defaults.json`: bỏ 6321, 6322, 33881, 33882, 4131; 632, 3388, 413 lại là lá. Gán Cost of Goods Sold cho 632, bỏ gắn loại cho 33882, 4131. Đặt `default_expense_account` = 632, `stock_adjustment_account` = 632 (mục 2.5 cách 1a, cần quyết), `unrealized_exchange_gain_loss_account` = 413, mục tạm đầu kỳ theo quyết (mục 2.5 cách 2). Đổi tên năm gốc (mục 2.3). Sửa `constants.ts`/`assertChartComplete` nếu bỏ Stock Adjustment khỏi bắt buộc.
2. Khuôn `tt99-templates.ts` (và `gd2-bao-cao.md` mục 6 trước theo quy ước "sửa bảng ở tài liệu trước"): sửa chữ 7 dòng B01 (luỹ, 232, 233, 300), thêm mã 70, 71 vào B02, thêm các dòng tiêu đề không mã số vào B03, sửa "Thuế thu nhập doanh nghiệp đã nộp" ở trực tiếp, đồng bộ khoảng trắng và gạch dài trong tên dòng; gán lại nhóm hoặc đổi nguồn cho 24 dòng B01, 2 dòng B02 và các dòng B03 đang rỗng (cần kế toán chốt từng dòng theo hướng dẫn lập). Dòng kiểm và dòng trợ giúp: quyết định (a) chuyển ra ngoài khuôn thành kiểm tra riêng, hoặc (b) giữ lại như dòng ẩn, kiểm hiện thành cảnh báo ngoài báo cáo.
3. Mẫu in: sửa `build-templates.ts` (dòng ban hành thành "Kèm theo ... ngày 27 tháng 10 năm 2025 ...", gạch dài, bỏ "Mã số thuế" nếu quyết định bỏ, phụ đề, thứ tự ký 02-TT, "đóng dấu", dòng "(Liên gửi ra ngoài phải đóng dấu)", "Ghi chú", "(vàng bạc, đá quý)"), chạy lại để sinh `.docx` và `shipped-templates.ts`.
4. Công ty đã nạp sơ đồ cũ trên dev, staging (đã có bút toán): `chart-load.ts` chỉ nạp khi chưa có bút toán nên không thể nạp lại. Cần migration mới, không sửa migration đã chạy. Với mỗi công ty:
   - Tài khoản chưa có bút toán (kiểm `general_ledger_entries`, `payment_ledger_entries`, mặc định công ty): xoá 33881, 33882, 4131, 6321, 6322, đặt lại `is_group` của 632, 3388, 413 và loại tài khoản, cập nhật cột mặc định của công ty trước khi xoá (`releaseAccountReferences` đã có trong `taxes-setup.ts`).
   - Tài khoản đã có phát sinh (không xoá được): tạo bút toán điều chỉnh chuyển số dư và phát sinh còn mở sang 632, 3388, 413; đặt `freezeAccount` = 'yes' cho tài khoản thừa; giữ lại tên để lịch sử đọc được; trên báo cáo chúng đã không thuộc nhóm nên không ảnh hưởng chỉ tiêu. Chủ dự án đã nói dữ liệu dev là dữ liệu thử, xoá thoải mái bằng migration mới: chỉ khi staging hay production có dữ liệu thật mới cần đường điều chỉnh.
   - Khuôn B01, B02, B03 đã nạp trong `financial_report_templates`/`rows`: `seedTt99` chỉ thêm cái thiếu, không sửa cái có sẵn (`.agents/rules/accounting.md`, B16), nên cần migration cập nhật `displayName`, thêm dòng 70, 71 và các dòng tiêu đề, và cập nhật gán nhóm cho tài khoản. Mẫu in đã nạp theo `seedKey` và không bị chạm lại (`seeds.ts` ghi chú): cần migration thay nội dung tệp của mẫu seed nếu người dùng chưa sửa mẫu, và báo người dùng đã sửa mẫu.
5. Test chặn tái phát (ở `tests/`, không phải `scripts/`): một test server đọc `tests/fixtures/circulars/tt99/*` và chạy lại phép so của `scripts/circulars/tt99-compare.mjs` ở chế độ `--strict` (thoát mã 1 nếu còn thừa, thiếu, sai chữ, sai số, sai cha, sai thứ tự, sai công thức, mẫu in lệch); nếu quyết định giữ dòng kiểm hoặc dòng trợ giúp ngoài mẫu thì test có danh sách miễn trừ nêu từng dòng và lý do. Test phải bằng nhau tuyệt đối, kể cả dấu gạch và "lũy/luỹ" như trong PDF ký số: nếu chủ dự án muốn theo chính tả Công báo thì đổi fixture một lần, có ghi chú.

## 10. Dạng tệp JSON dùng chung với phiên Thông tư 133

Thư mục `tests/fixtures/circulars/<thông tư>/` (ở đây `tt99`). Mọi tệp có khối `source`: `{ documents: [{ title, url, retrieved, pages }], verifiedAgainst }`.

- `accounts.json`: `{ source, accounts: [{ number, name, level, parent, group, stt? }] }`; `level` theo độ dài số hiệu (3 chữ số là 1, 4 là 2, 5 là 3, 6 là 4), `parent` null ở cấp 1, `group` là dòng tiêu đề loại tài khoản đứng trên, `stt` là cột Số TT ở cấp 1. Thứ tự mảng là thứ tự văn bản.
- Mỗi mẫu một tệp theo số mẫu viết thường: `b01-dn.json`, `b02-dn.json`, `b03-dn-direct.json`, `b03-dn-indirect.json`: `{ form, formLine, issuedLine, heading, title, dateLine, subtitle, source, columns, notes, generalGuidance?, rows: [{ order, code, name, note, pdfPage, bold, italic, negative, howTo, howToPdfPages }] }`. `code` null cho dòng tiêu đề không mã số, `note` null nếu không có (cột Thuyết minh để trống trong mẫu), `negative` true nếu số hiện trong ngoặc đơn (...), `howTo` chép nguyên văn hướng dẫn lập.
- `forms.json`: `{ source, forms: [{ form, title, formLine, issuedLine, headerLines, fields, signatureOrder, howTo, ... }] }`.

Script đọc các tệp này, chỉ đọc: `node --no-warnings scripts/circulars/tt99-compare.mjs [--json] [--strict]`. Một phiên khác có thể sao chép và đổi tên tệp/khuôn để so với Thông tư 133.

## 11. Luật áp trong đợt này

Quy tắc cấm thừa cấm thiếu của chủ dự án; chỉ đối chiếu và viết tài liệu, không sửa mã, khuôn, mẫu in, migration; mọi dòng nêu nguồn bằng số trang tệp PDF ký số hoặc số Công báo và trang; chữ theo PDF ký số khi khác Công báo, ghi lại chỗ khác; không cài gói hệ thống; không tự quyết các điểm xung đột (Stock Adjustment, Temporary, tên gốc Income/Expense, 911, giữ hay bỏ "Mã số thuế" và dòng kiểm).

## 12. Các mẫu còn lại của Phụ lục IV mục 1 (đợt 2026-12-10)

### 12.1 Tệp, số dòng, trang, soát

Mọi tệp ở `tests/fixtures/circulars/tt99/`, dạng như mục 10 (mẫu báo cáo) hoặc như `tests/fixtures/circulars/tt133/b09-dnn.json` (hai mẫu thuyết minh B09-DN, B09-DNKLT). Mẫu nào có hai phương pháp thì có hai tệp (B03a); B03b chỉ có một mẫu in. Số trang là trang tệp PDF ký số; trang in n của Phụ lục IV mục 1 là trang tệp n + 601. Cột "Soát" ghi cách soát: mọi trang đã xem ảnh trang (pdftoppm 75 đến 130 dpi) và so từng dòng với lớp chữ Công báo; ảnh thắng khi hai nguồn lệch.

| Tệp | Mẫu | Trang tệp | Dòng / bảng | Chỗ sửa so với lớp chữ Công báo |
| --- | --- | --- | --- | --- |
| `b01-dnklt.json` | B01-DNKLT | 607 đến 609 | 71 dòng chỉ tiêu | mã "suy ra từ tên chỉ tiêu" cho nhóm c, d, e; đánh số VI lặp theo bản in; "lũy" ở 418a (không phải "luỹ") |
| `b01a-dn.json` | B01a-DN | 679 | 4 dòng | "Luỹ kế" theo ảnh |
| `b02a-dn.json` | B02a-DN | 680 | 2 dòng | "quí này" theo ảnh |
| `b03a-dn-direct.json` | B03a-DN trực tiếp | 681 | 4 dòng | "quí này" theo ảnh |
| `b03a-dn-indirect.json` | B03a-DN gián tiếp | 682 | 5 dòng | "quí này" theo ảnh |
| `b09a-dn.json` | B09a-DN (dùng chung B01a/b, B02a/b, B03a/b) | 683 đến 684 | 25 dòng | đánh số IV rồi VI (không có V) theo bản in |
| `b01b-dn.json` | B01b-DN | 685 | 22 dòng | "1.Tiền" không cách; "(100=...+ 160)" có cách |
| `b02b-dn.json` | B02b-DN | 686 | 4 dòng | không |
| `b03b-dn.json` | B03b-DN | 687 | 8 dòng | tên mẫu không có chữ "GIỮA NIÊN ĐỘ" theo ảnh |
| `b09-dn.json` | B09-DN | 615 đến 648 | 728 dòng, 53 bảng, 232 đoạn hướng dẫn | 53 bảng viết tiêu đề cột từ ảnh; dòng tiêu đề lặp ở chỗ ngắt trang của Công báo đã bỏ; "Lí do" ở bảng 28, "hoá" và "xoá" ở mục 30, "tuỳ" ở hướng dẫn 4.9 |
| `b09-dnklt.json` | B09-DNKLT | 649 đến 678 | 659 dòng, 53 bảng | như B09-DN; ô gộp "Không trình bày" và "Trình bày theo giá trị có thể thu hồi" ở bảng V.13 ghi ở `mergedCell`; "Lí do", "hoá", "xoá" như B09-DN |

Soát bằng mắt: đã xem ảnh từng trang 607 đến 609, 615 đến 648, 649 đến 678 và 679 đến 687. Chỗ lệch giữa ảnh và Công báo tìm thấy ở các mẫu thuyết minh và B01-DNKLT: xem dòng "Chữ viết hai cách" bên dưới, mỗi chỗ ghi trong `source.verifiedAgainst.corrections` của tệp; cột đầu của các bảng V.30, VI.2, VI.7, VII.2 của B09-DNKLT để trống như in.

Chữ viết hai cách (lượt soát 2026-12-10, theo bản ký số thắng): soát hết 268 chữ in trong 11 tệp, đếm một lần mỗi chỗ in (lí/lý 169, luỹ/lũy 25, hoá/hóa 28, quí/quý 18, và họ chữ cùng loại tuỳ/tùy 9, thoả/thỏa 8, toả/tỏa 3, huỷ/hủy 2, uỷ/ủy 4, xoá/xóa 2), sửa 11 chỗ cho khớp bản ký số: B09-DN 5 ("Lí do thay đổi" ở bảng 28, "Hàng hoá nhận bán hộ", "loại hàng hoá;", "đã xoá sổ" ở mục 30, "tuỳ theo" ở hướng dẫn 4.9), B09-DNKLT 5 ("Lí do thay đổi", "hàng hoá nhận giữ hộ", "Hàng hoá nhận bán hộ", "nhóm hàng hoá.", "đã xoá sổ"), B01-DNKLT 1 ("lũy kế" ở dòng 418a: lần soát đầu ở 100 dpi ghi nhầm là "luỹ", Công báo và bản ký số đều in "lũy"). 257 chỗ còn lại khớp bản ký số; số mỗi tệp ở `source.verifiedAgainst.spelling`. Cách viết trong bản ký số không đều (ví dụ B09a-DN in "luỹ kế" nhưng B09-DN và B09-DNKLT in "lũy kế"; B03a-DN in "quí" còn các mẫu khác in "quý"), nên không có quy tắc chung để áp.

Chỗ không đọc chắc: (1) chính tả hai cách viết đã soát hết (xem dòng "Chữ viết hai cách" ngay trên), nhưng không có OCR nên là soát bằng mắt: mỗi trang đọc ở 120 dpi, chỗ lệch hoặc khó đọc cắt vùng phóng 200 đến 300 dpi; chữ in trong bản scan không nhất quán từng từ ("hoá" và "hóa", "Lí" và "Lý" cùng xuất hiện trong một mục), nên mỗi chỗ phải đọc riêng, không suy từ chỗ bên cạnh; (2) chữ "đ)" và "d)" ở 75 dpi nhìn giống nhau; ở 170 dpi đã xác nhận "đ)" (mục "đ) Cổ tức, lợi nhuận", "đ) Ngoại tệ các loại"), các chỗ khác lấy theo Công báo; dòng "+ Cổ phiếu ưu đãi (loại được phân loại là vốn chủ sở hữu" của bảng V.27.d thiếu dấu ")" cả ở ảnh lẫn ở lớp chữ, giữ như in; (3) trang bắt đầu B09-DNKLT là trang tệp 649 (in số 48): đã xem trang đó, tiêu đề "6. Bản thuyết minh ... không đáp ứng giả định hoạt động liên tục" in ngay trên trang này; (4) ô giá trị của bảng V.2.c của B09-DN in hai dòng chấm trong một ô, giữ ở `valueLines`.

### 12.2 Danh sách mẫu theo Điều 17 và ai lập loại nào

Điều 17 khoản 1 đến 3 (Công báo 1563+1564, trang 32 đến 33), nguyên văn:

> "1. Hệ thống Báo cáo tài chính gồm: - Báo cáo tình hình tài chính; - Báo cáo kết quả hoạt động kinh doanh; - Báo cáo lưu chuyển tiền tệ; - Bản thuyết minh Báo cáo tài chính;"
>
> "2. Báo cáo tài chính năm: a) Báo cáo tài chính năm đối với doanh nghiệp đáp ứng giả định hoạt động liên tục, gồm: Báo cáo tình hình tài chính Mẫu số B 01 - DN; Báo cáo kết quả hoạt động kinh doanh Mẫu số B 02 - DN; Báo cáo lưu chuyển tiền tệ Mẫu số B 03 - DN; Bản thuyết minh Báo cáo tài chính Mẫu số B 09 - DN. b) Báo cáo tài chính năm đối với doanh nghiệp không đáp ứng giả định hoạt động liên tục, gồm: Báo cáo tình hình tài chính Mẫu số B 01 - DNKLT; Báo cáo kết quả hoạt động kinh doanh Mẫu số B 02 - DNKLT; Báo cáo lưu chuyển tiền tệ Mẫu số B 03 - DNKLT; Bản thuyết minh Báo cáo tài chính Mẫu số B 09 - DNKLT"
>
> "3. Báo cáo tài chính giữa niên độ gồm: a) Báo cáo tài chính giữa niên độ dạng đầy đủ, gồm: Báo cáo tình hình tài chính giữa niên độ Mẫu số B 01a - DN; Báo cáo kết quả hoạt động kinh doanh giữa niên độ Mẫu số B 02a - DN; Báo cáo lưu chuyển tiền tệ giữa niên độ Mẫu số B 03a - DN; Bản thuyết minh Báo cáo tài chính chọn lọc Mẫu số B 09a - DN. b) Báo cáo tài chính giữa niên độ dạng tóm lược, gồm: Báo cáo tình hình tài chính giữa niên độ Mẫu số B 01b - DN; Báo cáo kết quả hoạt động kinh doanh giữa niên độ Mẫu số B 02b - DN; Báo cáo lưu chuyển tiền tệ giữa niên độ Mẫu số B 03b - DN; Bản thuyết minh Báo cáo tài chính chọn lọc Mẫu số B 09a - DN."

Văn bản chia theo loại báo cáo, không có chữ "tự nguyện": báo cáo năm đáp ứng giả định hoạt động liên tục (B01, B02, B03, B09-DN); báo cáo năm không đáp ứng giả định (B01, B02, B03, B09-DNKLT); báo cáo giữa niên độ đầy đủ (B01a, B02a, B03a, B09a-DN) và tóm lược (B01b, B02b, B03b, B09a-DN). B09a-DN dùng chung cho cả hai dạng giữa niên độ; B03a-DN có hai phương pháp (trực tiếp, gián tiếp), B03b-DN chỉ có một mẫu in.

Ai phải lập loại nào, nguyên văn:

- Điều 15 khoản 1: "Kỳ lập Báo cáo tài chính năm: Các doanh nghiệp phải lập Báo cáo tài chính năm theo quy định của Luật Kế toán." Khoản 2: "Kỳ lập Báo cáo tài chính giữa niên độ: Báo cáo tài chính giữa niên độ gồm Báo cáo tài chính quý (bao gồm cả quý IV) và Báo cáo tài chính bán niên (Báo cáo tài chính 6 tháng)." Khoản 3 điểm a: "Doanh nghiệp lập Báo cáo tài chính theo kỳ kế toán khác (ví dụ Báo cáo tài chính tháng,...) theo yêu cầu của pháp luật, của công ty mẹ hoặc của chủ sở hữu." Điểm b: "Doanh nghiệp bị chia, bị hợp nhất, bị sáp nhập, chuyển đổi loại hình doanh nghiệp, giải thể, phá sản phải lập Báo cáo tài chính tại thời điểm chia, hợp nhất, sáp nhập, chuyển đổi loại hình doanh nghiệp, giải thể, phá sản theo quy định của pháp luật."
- Điều 16 khoản 1 (Công báo 1563+1564, trang 31 đến 32): "Các doanh nghiệp thuộc mọi lĩnh vực, mọi thành phần kinh tế phải lập Báo cáo tài chính năm dạng đầy đủ theo quy định tại Phụ lục IV ban hành kèm theo Thông tư này. Việc lập Báo cáo tài chính giữa niên độ, Báo cáo tài chính theo kỳ kế toán khác thực hiện theo quy định của pháp luật có liên quan hoặc yêu cầu quản lý của đơn vị. Trường hợp theo quy định của pháp luật có liên quan, doanh nghiệp thuộc đối tượng phải lập Báo cáo tài chính giữa niên độ nhưng pháp luật đó không có quy định cụ thể về loại Báo cáo tài chính giữa niên độ thì doanh nghiệp được lựa chọn lập Báo cáo tài chính giữa niên độ dưới dạng đầy đủ hoặc tóm lược."
- Điều 24 khoản 1 (Công báo 1563+1564): "Doanh nghiệp bị coi là không hoạt động liên tục nếu doanh nghiệp dự kiến bị giải thể hoặc phá sản hoặc ngừng sản xuất kinh doanh hoặc thu hẹp đáng kể quy mô hoạt động theo quy định trong thời hạn từ 12 tháng trở xuống kể từ thời điểm kết thúc kỳ kế toán." Khoản 3 (xem 12.3).
- Phụ lục IV mục 2 phần D điểm 1.1 (Công báo 1581+1582, trang 7), chép nguyên văn ở `b01a-dn.json` (`howToSection.statements`): "1.1. Việc lập và trình bày báo cáo lưu chuyển tiền tệ hàng năm và các kỳ kế toán giữa niên độ phải tuân thủ các quy định của Chuẩn mực kế toán Việt Nam số 24 - Báo cáo lưu chuyển tiền tệ và Chuẩn mực kế toán Việt Nam số 27 - Báo cáo tài chính giữa niên độ. ..." (đủ đoạn trong tệp).
- Phụ lục IV mục 2 phần E điểm 2.b (Công báo 1581+1582, trang 36): "b) Khi lập Báo cáo tài chính giữa niên độ (kể cả dạng đầy đủ và dạng tóm lược) doanh nghiệp phải lập Bản thuyết minh Báo cáo tài chính chọn lọc theo quy định của Chuẩn mực kế toán Việt Nam số 27 - Báo cáo tài chính giữa niên độ và Thông tư hướng dẫn chuẩn mực."

Không suy diễn thêm: văn bản không nói doanh nghiệp nào "tự nguyện" lập báo cáo giữa niên độ; nó nói việc lập giữa niên độ thực hiện theo pháp luật có liên quan hoặc yêu cầu quản lý của đơn vị, và chỉ cho chọn đầy đủ hoặc tóm lược khi pháp luật liên quan bắt lập mà không quy định loại.

### 12.3 B02-DNKLT, B03-DNKLT và mục 14

Điều 17 khoản 2b có tên B02-DNKLT và B03-DNKLT nhưng Phụ lục IV mục 1 không có mẫu riêng cho hai báo cáo này (thứ tự mẫu theo trang tệp: B01-DN 602 đến 606, B01-DNKLT 607 đến 609, B02-DN 610, B03-DN hai phương pháp 611 đến 614, B09-DN 615 đến 648, B09-DNKLT 649 đến 678, B01a 679 trở đi; không có trang nào cho B02-DNKLT hay B03-DNKLT). Điều 24 khoản 3 (Công báo 1563+1564, đọc trên ảnh trang tệp PDF 23) nói rõ, nguyên văn bảng bốn dòng:

> "3. Khi không đáp ứng giả định hoạt động liên tục, doanh nghiệp vẫn phải lập đầy đủ các Báo cáo tài chính sau:
> - Báo cáo tình hình tài chính áp dụng cho doanh nghiệp không đáp ứng giả định hoạt động liên tục | Mẫu B 01 - DNKLT và trình bày theo mẫu riêng
> - Báo cáo kết quả hoạt động kinh doanh áp dụng cho doanh nghiệp không đáp ứng giả định hoạt động liên tục | Mẫu B 02 - DNKLT và được trình bày theo mẫu chung tương tự doanh nghiệp đáp ứng giả định hoạt động liên tục
> - Báo cáo lưu chuyển tiền tệ áp dụng cho doanh nghiệp không đáp ứng giả định hoạt động liên tục | Mẫu B 03 - DNKLT và được trình bày theo mẫu chung tương tự doanh nghiệp đáp ứng giả định hoạt động liên tục
> - Thuyết minh Báo cáo tài chính áp dụng cho doanh nghiệp không đáp ứng giả định hoạt động liên tục | Mẫu B 09 - DNKLT và được trình bày theo mẫu riêng"

Nghĩa: B02-DNKLT và B03-DNKLT dùng mẫu chung B02-DN và B03-DN; chỉ B01-DNKLT và B09-DNKLT có mẫu riêng. Văn bản không nói "dùng phương pháp nào" của B03 (trực tiếp hay gián tiếp): vẫn là hai phương pháp của B03-DN.

Mục 14 của Phụ lục IV mục 1 (trang tệp 687, cuối B03b) chỉ là câu trỏ "Thực hiện theo Mẫu số B09a-DN", không phải mẫu: nằm trong `b09a-dn.json` (`note`).

### 12.4 Hướng dẫn lập của các mẫu này

- B01-DNKLT: chỉ ba chỉ tiêu có hướng dẫn riêng (121, 122, 140) nằm ở `howTo`; phần mục 2 và các nhóm c, d, e ở `howToSection`.
- Mẫu giữa niên độ: Phụ lục IV mục 2 không có hướng dẫn riêng và không nói dùng lại hướng dẫn của mẫu năm (đã đọc hết mục 2: chỉ hai chỗ nhắc báo cáo giữa niên độ, là D.1.1 và E.2.b trên). Vì vậy tệp giữa niên độ chỉ có `howToSection` chép hai chỗ đó, không có `howTo` theo từng chỉ tiêu. Điều 17 khoản 4 chỉ nói biểu mẫu "được hướng dẫn tại Phụ lục IV".
- B09-DN: hướng dẫn phần E (232 đoạn) ở `guide.paragraphs`. B09-DNKLT: phần E không nhắc tên mẫu này; chỉ có mục 4.5 (chính sách kế toán khi không đáp ứng giả định hoạt động liên tục), chép ở `guide.paragraphs` của `b09-dnklt.json` cùng tiêu đề phần E.

### 12.5 Việc còn lại và ghi chú cho người đọc sau

- `scripts/circulars/tt99-compare.mjs` chưa đọc các tệp mới (chỉ so B01/B02/B03-DN và các tệp cũ); `--strict` vẫn thoát 0 với cả hai hồ sơ (tt99 và tt133). Chưa có test đọc các tệp mới.
- Cách tái tạo: `scripts/circulars/tt99_forms.py` (B01-DNKLT và 8 mẫu giữa niên độ), `scripts/circulars/tt99_b09.py` (hai mẫu thuyết minh), `scripts/circulars/tt99_common.py` (dùng chung); đọc nguồn Công báo đã chạy qua `pdftotext -layout`.
- Cột của bảng thuyết minh ghi theo chỉ số (`columnGroups[].columns` là chỉ số vào `columns`) vì tiêu đề lặp ("Giá gốc" dưới "Cuối năm" và dưới "Đầu năm").
- Số thứ tự in sai của chính thông tư được giữ nguyên: B01-DNKLT phần II đánh số VI lặp, B09a-DN đánh IV rồi VI.
