# Cách lấy số của từng chỉ tiêu báo cáo tài chính (TT99/2025 và TT133/2016)

Ngày lập: 2026-12-09, hoàn tất giai đoạn B 2026-12-10. Giai đoạn A đối chiếu và chưa sửa mã; giai đoạn B đã sửa hết 134 chỉ tiêu lệch, nên mọi chỉ tiêu dưới đây đều **khớp**; các câu "lệch" còn lại là lý do trước khi sửa. Phạm vi: mọi chỉ tiêu có mã số của B01, B02, B03 (hai phương pháp) theo TT99, và B01a, B01b, B02, B03 (hai phương pháp) theo TT133. Chữ (sơ đồ, tên, mã, cột, mẫu in) đã khớp từ các giai đoạn trước; tài liệu này kiểm phần SỐ.

## 1. Kết quả

Tổng 396 chỉ tiêu có mã số: **396 khớp** (giai đoạn A: 262 khớp, 134 lệch; cả 134 đã sửa ở giai đoạn B). TT99: 211 chỉ tiêu, 128 khớp, 83 lệch. TT133: 185 chỉ tiêu, 134 khớp, 51 lệch.

| Báo cáo                 | Chỉ tiêu | Khớp | Lệch | Lệch ở giai đoạn A |
| ----------------------- | -------- | ---- | ---- | ------------------ |
| TT99 B01-DN             | 126      | 126  | 0    | 52                 |
| TT99 B02-DN             | 21       | 21   | 0    | 10                 |
| TT99 B03-DN gián tiếp   | 37       | 37   | 0    | 12                 |
| TT99 B03-DN trực tiếp   | 27       | 27   | 0    | 9                  |
| TT133 B01a-DNN          | 47       | 47   | 0    | 5                  |
| TT133 B01b-DNN          | 65       | 65   | 0    | 24                 |
| TT133 B02-DNN           | 16       | 16   | 0    | 4                  |
| TT133 B03-DNN gián tiếp | 33       | 33   | 0    | 11                 |
| TT133 B03-DNN trực tiếp | 24       | 24   | 0    | 7                  |

Lệch theo nhóm nguyên nhân: Thiếu phân loại trên tài khoản chi tiết 4; Thiếu nguồn kỳ hạn 75; Nhóm hoặc tài khoản sai 10; Công thức hoặc dữ liệu thiếu 10; Quy tắc dòng tiền thiếu hoặc thừa đối ứng 33; Phụ thuộc dòng khác 2. Danh sách đầy đủ ở mục 3; từng chỉ tiêu ở mục 6.

Chỉ tiêu "lệch" không có nghĩa là số sai ở mọi công ty: nhiều dòng lệch chỉ lộ ra khi công ty có số dư ở kỳ hạn hoặc loại nghiệp vụ mà erp2 chưa phân biệt (ví dụ vay dài hạn đến hạn trả trong 12 tháng). Nhưng theo lệnh "cấm thừa, cấm thiếu", mỗi dòng chưa thể tính đúng cho mọi trường hợp mà hướng dẫn nêu đều ghi là lệch.

## 2. Cách đọc và quy ước kết luận

Nguồn hướng dẫn: câu "Số liệu để ghi vào chỉ tiêu này…" của từng mã trong fixture `tests/fixtures/circulars/{tt99,tt133}/` (chép bằng mắt từ PDF Bộ Tài chính ký số, đã đối chiếu máy với Công báo; số trang PDF ghi ở từng chỉ tiêu). TT99: Phụ lục IV mục 2, PDF ký số trang tệp 688 đến 721; Công báo số 1577 + 1578, 1579 + 1580, 1581 + 1582 ngày 16-11-2025. TT133: Điều 81 (Công báo số 1099 + 1100 đến 1107 + 1108, ngày 12-10-2016; mẫu ở Công báo 1103 + 1104 tr. 82 đến 83).

Nguồn erp2: khuôn `tt99-templates.ts`, `tt133-templates.ts` (dòng nào lấy từ nhóm, nguồn nào), sơ đồ `vn_tt99_2025.json`, `vn_tt133_2016.json` (tài khoản nào thuộc nhóm nào, `[N]`/`[C]` là tài khoản chỉ có một bên), `tt99-sources.ts` (chín nguồn tính), `flow-profiles.ts` (quy tắc dòng tiền). Đã chạy `scripts/circulars/tt99-compare.mjs` cho cả hai hồ sơ: mọi tín hiệu "lấy số" và "nhóm trống" được kết luận trong tài liệu này, không còn tín hiệu chưa kết luận.

Kết luận **khớp** chỉ ghi khi lập luận được từ chữ hướng dẫn, theo một trong các cách sau, ghi ở từng chỉ tiêu: (a) công thức "Mã số X = …" của erp2 trùng chữ hướng dẫn từng mã và dấu; (b) tập tài khoản hướng dẫn nêu bằng tập tài khoản của nhóm, bên Nợ/Có và dấu khớp; (c) hướng dẫn mô tả bút toán kết chuyển (đối ứng với 911) còn erp2 đọc phát sinh thuần của chính tài khoản và loại đối ứng 911: hai cách cho cùng một số; (d) dòng tiền: mọi tài khoản hướng dẫn nêu đều có trong quy tắc, hoặc rơi vào phần thu/chi còn lại (mã 06, 07 đúng chữ hướng dẫn "các tài khoản khác có liên quan"). Không có "chấp nhận" hay "gần đúng".

Kết luận **khớp** (đã sửa, giai đoạn B) ghi nhóm nguyên nhân (mục 3), dòng đó đúng hoặc sai ở điều kiện nào, và cách sửa.

Hai điều đã kiểm bằng mã nguồn và dùng làm căn cứ: `plMovement` với `side: debit` là Nợ trừ Có (nên số âm của hướng dẫn mã 51, 52 ra đúng dấu), và bán TSCĐ ghi tổng vào 711 (giá bán) và 811 (giá trị còn lại) chứ không ghi chênh lệch (`asset-sale.ts`, khác ERPNext).

## 3. Danh sách chỉ tiêu lệch ở giai đoạn A (134, đã sửa hết)

### Thiếu phân loại trên tài khoản chi tiết (4)

| Báo cáo        | Mã  | Tên                         | Kỳ hạn   | Tóm tắt                                                                                                                                             |
| -------------- | --- | --------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| TT99 B01-DN    | 111 | 1. Tiền                     | bản chất | Hướng dẫn: "chỉ bao gồm các khoản tiền doanh nghiệp không bị hạn chế sử dụng". Nhóm TT99-111 cộng cả 111, 112, 113 không phân biệt tiền bị hạn chế. |
| TT99 B01-DN    | 165 | 5. Tài sản ngắn hạn khác    | bản chất | Hướng dẫn: "2288 ... và các khoản tiền và tương đương tiền doanh nghiệp bị hạn chế sử dụng trong ngắn hạn". Nhóm TT99-165 trống: không có nguồn…    |
| TT99 B01-DN    | 341 | 11. Cổ phiếu ưu đãi         | bản chất | Hướng dẫn: 41112 Cổ phiếu ưu đãi phân loại là nợ phải trả. 41112 là tài khoản vốn chủ sở hữu (mã 411b lấy chính nó); không có phân loại nợ/vốn cho… |
| TT133 B01a-DNN | 316 | 6. Vay và nợ thuê tài chính | bản chất | Hướng dẫn: dư Có chi tiết 341 và 4111 (cổ phiếu ưu đãi phân loại là nợ phải trả). Nhóm TT133-425 trống nên 4111 không vào.                          |

### Thiếu nguồn kỳ hạn (75)

| Báo cáo        | Mã  | Tên                                                         | Kỳ hạn  | Tóm tắt                                                                                                                                             |
| -------------- | --- | ----------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| TT99 B01-DN    | 112 | 2. Các khoản tương đương tiền                               | gốc     | Hướng dẫn: 1281 chi tiết "kỳ hạn gốc không quá 3 tháng" và 1288 chi tiết "đủ tiêu chuẩn tương đương tiền, không bị hạn chế"; khoản quá hạn chưa…    |
| TT99 B01-DN    | 123 | 3. Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn                 | còn lại | Hướng dẫn: "kỳ hạn còn lại từ 12 tháng trở xuống", không gồm phần đã vào mã 112. Nhóm TT99-123 nhận toàn bộ 1281, 1282, 1283, 1288; mã 265 (kỳ hạn… |
| TT99 B01-DN    | 124 | 4. Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn (*)    | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT99 B01-DN    | 125 | 5. Đầu tư ngắn hạn khác                                     | còn lại | Hướng dẫn: 2281 (BCC không đồng kiểm soát) "kỳ hạn còn lại không quá 12 tháng". Nhóm TT99-125 trống; toàn bộ 2281 đang vào mã 263.                  |
| TT99 B01-DN    | 126 | 6. Dự phòng tổn thất các khoản đầu tư ngắn hạn khác (*)     | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT99 B01-DN    | 131 | 1. Phải thu ngắn hạn của khách hàng                         | còn lại | Hướng dẫn: kỳ hạn thu hồi "còn lại từ 12 tháng trở xuống hoặc trong một chu kỳ kinh doanh thông thường". erp2 dùng partyBalance, nhưng nguồn…       |
| TT99 B01-DN    | 132 | 2. Trả trước cho người bán ngắn hạn                         | còn lại | Hướng dẫn: số tiền trả trước cho người bán "từ 12 tháng trở xuống hoặc trong một chu kỳ kinh doanh thông thường". Dòng ứng trước (người bán /…      |
| TT99 B01-DN    | 133 | 3. Phải thu nội bộ ngắn hạn                                 | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 135 | 5. Phải thu ngắn hạn khác                                   | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 136 | 6. Dự phòng phải thu ngắn hạn khó đòi (*)                   | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT99 B01-DN    | 141 | 1. Hàng tồn kho                                             | còn lại | Hướng dẫn mã 251 và mã 273 đưa 154 dở dang dài hạn (thời hạn thu hồi trên 12 tháng) và 153 phụ tùng dự trữ dài hạn sang dòng dài hạn; mã 141 chỉ…   |
| TT99 B01-DN    | 142 | 2. Dự phòng giảm giá hàng tồn kho (*)                       | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT99 B01-DN    | 151 | 1. Súc vật nuôi lấy sản phẩm một lần ngắn hạn               | còn lại | Hướng dẫn: 2152 "thời gian dự kiến thu hoạch từ 12 tháng trở xuống". Nhóm TT99-151 trống; toàn bộ 2152 đang vào mã 236 (dài hạn).                   |
| TT99 B01-DN    | 152 | 2. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn | còn lại | Hướng dẫn: 2153 "thời gian dự kiến thu hoạch từ 12 tháng trở xuống". Nhóm TT99-152 trống.                                                           |
| TT99 B01-DN    | 153 | 3. Dự phòng tổn thất tài sản sinh học ngắn hạn (*)          | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT99 B01-DN    | 161 | 1. Chi phí chờ phân bổ ngắn hạn                             | gốc     | Hướng dẫn: "thời gian phân bổ từ 12 tháng trở xuống ... kể từ thời điểm phát sinh chi phí" (kỳ hạn gốc, không tái phân loại). Nhóm TT99-271 trống…  |
| TT99 B01-DN    | 211 | 1. Phải thu dài hạn của khách hàng                          | còn lại | Hướng dẫn: số dư Nợ chi tiết 131 mở theo từng khách hàng, kỳ hạn còn lại trên 12 tháng. erp2 dùng partyBalance, nhưng nguồn partyBalance tách…      |
| TT99 B01-DN    | 212 | 2. Trả trước cho người bán dài hạn                          | còn lại | Hướng dẫn: trả trước cho người bán dài hạn (trên 12 tháng hoặc hơn một chu kỳ). Dòng ứng trước (người bán / người mua) tách theo thời hạn giao…     |
| TT99 B01-DN    | 214 | 4. Phải thu nội bộ dài hạn                                  | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 215 | 5. Phải thu dài hạn khác                                    | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 216 | 6. Dự phòng phải thu dài hạn khó đòi (*)                    | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT99 B01-DN    | 236 | 2. Súc vật nuôi lấy sản phẩm một lần dài hạn                | còn lại | Hướng dẫn: 2152 "thời gian dự kiến thu hoạch trên 12 tháng". Nhóm TT99-236 nhận toàn bộ 2152 trong khi mã 151 trống.                                |
| TT99 B01-DN    | 237 | 3. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn  | còn lại | Hướng dẫn: 2153 "thời gian dự kiến thu hoạch trên 12 tháng". Nhóm TT99-237 nhận toàn bộ 2153.                                                       |
| TT99 B01-DN    | 238 | 4. Dự phòng tổn thất tài sản sinh học dài hạn (*)           | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT99 B01-DN    | 251 | 1. Chi phí sản xuất, kinh doanh dở dang dài hạn             | còn lại | Hướng dẫn: 154 "sau khi trừ số dư Có 2294 (dự phòng cho chi phí dở dang dài hạn)", thời gian sản xuất trên 12 tháng. Nhóm TT99-251 trống.           |
| TT99 B01-DN    | 263 | 3. Đầu tư góp vốn vào đơn vị khác                           | còn lại | Hướng dẫn: 2281 BCC "kỳ hạn còn lại trên 12 tháng". Nhóm TT99-263 đang nhận toàn bộ 2281 trong khi mã 125 trống.                                    |
| TT99 B01-DN    | 264 | 4. Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn (*)     | còn lại | Hướng dẫn: 2292 chi tiết dự phòng đầu tư vào đơn vị khác dài hạn. Nhóm TT99-264 nhận toàn bộ 2292, còn mã 124, 126, 266 trống.                      |
| TT99 B01-DN    | 265 | 5. Đầu tư nắm giữ đến ngày đáo hạn dài hạn                  | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 266 | 6. Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn (*)     | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT99 B01-DN    | 271 | 1. Chi phí chờ phân bổ dài hạn                              | gốc     | Hướng dẫn: "thời gian dự kiến phân bổ trên 12 tháng ... kể từ thời điểm phát sinh chi phí chờ phân bổ" (kỳ hạn gốc). Nhóm trống.                    |
| TT99 B01-DN    | 273 | 3. Thiết bị, vật tư, phụ tùng thay thế dài hạn              | còn lại | Hướng dẫn: 153 chi tiết phụ tùng dự trữ "trên 12 tháng" sau khi trừ dự phòng 2294. Nhóm trống, nên 153 dài hạn đang nằm trong mã 141 (xem mã 141).  |
| TT99 B01-DN    | 311 | 1. Phải trả người bán ngắn hạn                              | còn lại | Hướng dẫn: số dư Có chi tiết 331 mở theo từng người bán, kỳ hạn thanh toán còn lại không quá 12 tháng. nguồn partyBalance tách 131/331 theo ngày…   |
| TT99 B01-DN    | 312 | 2. Người mua trả tiền trước ngắn hạn                        | còn lại | Hướng dẫn: số dư Có chi tiết 131 (người mua trả tiền trước), thời hạn giao hàng ngắn hạn. Dòng ứng trước (người bán / người mua) tách theo thời…    |
| TT99 B01-DN    | 314 | 4. Thuế và các khoản phải nộp Nhà nước ngắn hạn             | còn lại | Hướng dẫn: 333 "phải nộp trong thời hạn không quá 12 tháng" (mã 314) và dài hạn (mã 333). Nhóm của mã 333 trống nên toàn bộ 333 vào mã 314.         |
| TT99 B01-DN    | 316 | 6. Chi phí phải trả ngắn hạn                                | còn lại | Hướng dẫn: 335 "sẽ phải thanh toán với kỳ hạn không quá 12 tháng" (mã 316) và "sau 12 tháng" (mã 334). Nhóm mã 334 trống.                           |
| TT99 B01-DN    | 317 | 7. Phải trả nội bộ ngắn hạn                                 | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 319 | 9. Doanh thu chờ phân bổ ngắn hạn                           | còn lại | Hướng dẫn: 3387 "thời gian dự kiến phân bổ không quá 12 tháng". Nhóm mã 337 trống.                                                                  |
| TT99 B01-DN    | 320 | 10. Phải trả ngắn hạn khác                                  | còn lại | Hướng dẫn: số dư Có chi tiết 338, 138 và 344. (1) Thiếu 138: dư Có của 1388 phải vào dòng này, nhóm TT99-320 không có 138. (2) Tách theo kỳ hạn:…   |
| TT99 B01-DN    | 321 | 11. Vay và nợ thuê tài chính ngắn hạn                       | còn lại | Hướng dẫn: 341 và 343 "kỳ hạn thanh toán còn lại không quá 12 tháng". Nhóm mã 339 trống nên toàn bộ vay vào mã 321. Vay dài hạn đến hạn trả trong…  |
| TT99 B01-DN    | 322 | 12. Dự phòng phải trả ngắn hạn                              | còn lại | Hướng dẫn: 352 "dự kiến thời gian sẽ phát sinh không quá 12 tháng" (mã 322) và trên 12 tháng (mã 343). Nhóm mã 343 trống.                           |
| TT99 B01-DN    | 331 | 1. Phải trả người bán dài hạn                               | còn lại | Hướng dẫn: số dư Có chi tiết 331 mở theo từng người bán, kỳ hạn còn lại trên 12 tháng. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng… |
| TT99 B01-DN    | 332 | 2. Người mua trả tiền trước dài hạn                         | còn lại | Hướng dẫn: số dư Có chi tiết 131 (người mua trả tiền trước dài hạn). Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp… |
| TT99 B01-DN    | 333 | 3. Thuế và các khoản phải nộp Nhà nước dài hạn              | còn lại | Hướng dẫn: 333 "phải nộp sau 12 tháng". Nhóm trống.                                                                                                 |
| TT99 B01-DN    | 334 | 4. Chi phí phải trả dài hạn                                 | còn lại | Hướng dẫn: 335 "sẽ phải thanh toán sau 12 tháng" (ví dụ lãi vay phải trả). Nhóm trống.                                                              |
| TT99 B01-DN    | 336 | 6. Phải trả nội bộ dài hạn                                  | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 337 | 7. Doanh thu chờ phân bổ dài hạn                            | còn lại | Hướng dẫn: 3387 "thời gian phân bổ dự kiến trên 12 tháng". Nhóm trống.                                                                              |
| TT99 B01-DN    | 338 | 8. Phải trả dài hạn khác                                    | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 339 | 9. Vay và nợ thuê tài chính dài hạn                         | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT99 B01-DN    | 343 | 13. Dự phòng phải trả dài hạn                               | còn lại | Hướng dẫn: 352 "trên 12 tháng". Nhóm trống.                                                                                                         |
| TT133 B01a-DNN | 110 | I. Tiền và các khoản tương đương tiền                       | gốc     | Hướng dẫn: 111, 112, 1281 chi tiết kỳ hạn gốc không quá 3 tháng, 1288 chi tiết đủ tiêu chuẩn tương đương tiền. Nhóm TT133-110 chỉ có 111, 112;…     |
| TT133 B01a-DNN | 122 | 2. Đầu tư nắm giữ đến ngày đáo hạn                          | gốc     | Hướng dẫn: 1281, 1288 chi tiết (không phải tương đương tiền). Nhóm TT133-123 nhận toàn bộ 1281, 1288, kể cả phần tương đương tiền đã thuộc mã 110.  |
| TT133 B01b-DNN | 110 | I. Tiền và các khoản tương đương tiền                       | gốc     | Như B01a mã 110: nhóm TT133-110 thiếu 1281 gốc ≤ 3 tháng và 1288 tương đương tiền.                                                                  |
| TT133 B01b-DNN | 123 | 3. Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn                 | còn lại | Hướng dẫn: 1281, 1288 kỳ hạn còn lại không quá 12 tháng. Nhóm TT133-123 nhận toàn bộ; mã 253 trống.                                                 |
| TT133 B01b-DNN | 131 | 1. Phải thu ngắn hạn của khách hàng                         | còn lại | Hướng dẫn: 131 chi tiết ngắn hạn. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn…   |
| TT133 B01b-DNN | 132 | 2. Trả trước cho người bán ngắn hạn                         | còn lại | Hướng dẫn: trả trước cho người bán ngắn hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh… |
| TT133 B01b-DNN | 133 | 3. Phải thu ngắn hạn khác                                   | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT133 B01b-DNN | 135 | 5. Dự phòng phải thu ngắn hạn khó đòi (*)                   | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT133 B01b-DNN | 152 | 2. Tài sản ngắn hạn khác                                    | gốc     | Hướng dẫn: 242, 333 (dư Nợ). Nhóm mã 260 trống nên toàn bộ vào mã 152; 242 tách theo kỳ hạn gốc, 333 theo kỳ hạn còn lại.                           |
| TT133 B01b-DNN | 211 | 1. Phải thu dài hạn của khách hàng                          | còn lại | Hướng dẫn: 131 chi tiết dài hạn. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn…    |
| TT133 B01b-DNN | 212 | 2. Trả trước cho người bán dài hạn                          | còn lại | Hướng dẫn: trả trước cho người bán dài hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh…  |
| TT133 B01b-DNN | 214 | 4. Phải thu dài hạn khác                                    | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT133 B01b-DNN | 215 | 5. Dự phòng phải thu dài hạn khó đòi (*)                    | còn lại | Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ…    |
| TT133 B01b-DNN | 253 | 3. Đầu tư nắm giữ đến ngày đáo hạn dài hạn                  | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT133 B01b-DNN | 260 | VI. Tài sản dài hạn khác                                    | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT133 B01b-DNN | 411 | 1. Phải trả người bán ngắn hạn                              | còn lại | Hướng dẫn: dư Có chi tiết 331 ngắn hạn. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá… |
| TT133 B01b-DNN | 412 | 2. Người mua trả tiền trước ngắn hạn                        | còn lại | Hướng dẫn: người mua trả tiền trước ngắn hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ…      |
| TT133 B01b-DNN | 413 | 3. Thuế và các khoản phải nộp Nhà nước                      | còn lại | Hướng dẫn mã 413 là thuế phải nộp; B01b không có dòng 333 dài hạn riêng (333 dư Nợ dài hạn nằm ở mã 260). Không có dữ liệu kỳ hạn nộp.              |
| TT133 B01b-DNN | 415 | 5. Phải trả ngắn hạn khác                                   | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT133 B01b-DNN | 416 | 6. Vay và nợ thuê tài chính ngắn hạn                        | còn lại | Hướng dẫn: vay ngắn hạn. Nhóm mã 425 trống nên toàn bộ 3411, 3412 vào mã 416.                                                                       |
| TT133 B01b-DNN | 417 | 7. Dự phòng phải trả ngắn hạn                               | còn lại | Hướng dẫn: 352 ngắn hạn. Nhóm mã 426 trống.                                                                                                         |
| TT133 B01b-DNN | 421 | 1. Phải trả người bán dài hạn                               | còn lại | Hướng dẫn: dư Có chi tiết 331 dài hạn. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá…  |
| TT133 B01b-DNN | 422 | 2. Người mua trả tiền trước dài hạn                         | còn lại | Hướng dẫn: người mua trả tiền trước dài hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh… |
| TT133 B01b-DNN | 424 | 4. Phải trả dài hạn khác                                    | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT133 B01b-DNN | 425 | 5. Vay và nợ thuê tài chính dài hạn                         | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |
| TT133 B01b-DNN | 426 | 6. Dự phòng phải trả dài hạn                                | còn lại | Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn… |

### Nhóm hoặc tài khoản sai (10)

| Báo cáo                 | Mã  | Tên                                                       | Kỳ hạn | Tóm tắt                                                                                                                                            |
| ----------------------- | --- | --------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| TT99 B02-DN             | 01  | 1. Doanh thu bán hàng và cung cấp dịch vụ                 | -      | Hướng dẫn loại doanh thu và giá vốn thanh lý, nhượng bán BĐSĐT ra khỏi dòng này và đưa phần chênh lệch vào mã 21. Nhóm TT99-B02-21 trống nên toàn… |
| TT99 B02-DN             | 11  | 4. Giá vốn hàng bán                                       | -      | Hướng dẫn: giá vốn "không bao gồm giá trị còn lại và chi phí" của BĐSĐT thanh lý, nhượng bán (đưa vào mã 21). Nhóm TT99-B02-21 trống nên toàn bộ…  |
| TT99 B02-DN             | 21  | 6. Lãi/lỗ của hoạt động bán, thanh lý bất động sản đầu tư | -      | Hướng dẫn: chênh lệch giữa doanh thu thanh lý BĐSĐT với giá trị còn lại và chi phí (chi tiết 511, 632, 911). Nhóm TT99-B02-21 trống nên mã này…    |
| TT99 B02-DN             | 24  | - Trong đó: Chi phí đi vay                                | -      | Hướng dẫn: "sổ kế toán chi tiết tài khoản 635 (chi tiết chi phí đi vay)". Nhóm TT99-B02-24 trống nên mã 24 luôn bằng 0, và các dòng B03 dùng nó…   |
| TT99 B03-DN gián tiếp   | 06  | - Chi phí đi vay                                          | -      | Hướng dẫn: sổ chi tiết 635 (chi phí đi vay của kỳ). Nguồn lấy từ nhóm TT99-B02-24 đang trống nên luôn 0.                                           |
| TT133 B01a-DNN          | 134 | 4. Phải thu khác                                          | -      | Hướng dẫn: dư Nợ chi tiết 1288 (phải thu về cho vay), 1368, 1386, 1388, 334, 338, 141. Nhóm TT133-214/424 để lấy 1288 trống, nên 1288 cho vay…     |
| TT133 B01a-DNN          | 315 | 5. Phải trả khác                                          | -      | Hướng dẫn: dư Có chi tiết 335, 3368, 338, 1388. Nhóm dùng chung với mã 134 nên bên Có cộng thêm 1368, 1386, 141, 1381 mà hướng dẫn không nêu.      |
| TT133 B02-DNN           | 02  | 2. Các khoản giảm trừ doanh thu                           | -      | Hướng dẫn: phát sinh Nợ 511 "đối ứng với bên Có 111, 112, 131". erp2 chỉ loại đối ứng 911 và 333, nên gồm cả đối ứng khác (rộng hơn hướng dẫn).    |
| TT133 B02-DNN           | 23  | - Trong đó: Chi phí lãi vay                               | -      | Hướng dẫn: sổ chi tiết chi phí lãi vay trên 635. Nhóm TT133-B02-23 trống nên mã này luôn 0 (và mã 22 vẫn đúng vì cộng cả nhóm B02-22).             |
| TT133 B03-DNN gián tiếp | 07  | - Chi phí lãi vay                                         | -      | Hướng dẫn: sổ chi tiết 635 lãi vay. Nguồn lấy nhóm TT133-B02-23 trống nên luôn 0.                                                                  |

### Công thức hoặc dữ liệu thiếu (10)

| Báo cáo                 | Mã  | Tên                                      | Kỳ hạn | Tóm tắt                                                                                                                                             |
| ----------------------- | --- | ---------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| TT99 B02-DN             | 22  | 7. Doanh thu hoạt động tài chính         | -      | Hướng dẫn: nếu lãi lớn hơn lỗ chênh lệch tỷ giá do đánh giá lại khoản mục tiền tệ cuối kỳ thì chỉ trình bày lãi thuần vào dòng này (lỗ thuần vào…   |
| TT99 B02-DN             | 23  | 8. Chi phí tài chính                     | -      | Hướng dẫn: nếu lỗ lớn hơn lãi chênh lệch tỷ giá đánh giá lại thì chỉ trình bày lỗ thuần vào dòng này. erp2 cộng nguyên phát sinh 635, không bù lãi… |
| TT99 B02-DN             | 31  | 12. Thu nhập khác                        | -      | Hướng dẫn: giao dịch thanh lý, nhượng bán TSCĐ chỉ trình bày phần chênh lệch (dương ở dòng thu nhập khác, âm ở dòng chi phí khác). erp2 ghi bán…    |
| TT99 B02-DN             | 32  | 13. Chi phí khác                         | -      | Hướng dẫn: giao dịch thanh lý, nhượng bán TSCĐ chỉ trình bày phần chênh lệch (dương ở dòng thu nhập khác, âm ở dòng chi phí khác). erp2 ghi bán…    |
| TT99 B02-DN             | 70  | 19. Lãi cơ bản trên cổ phiếu (*)         | -      | Hướng dẫn: lãi cơ bản trên cổ phiếu = lợi nhuận phân bổ cho cổ đông phổ thông chia cho số cổ phiếu phổ thông bình quân. Công thức erp2 là hằng 0.   |
| TT99 B02-DN             | 71  | 20. Lãi suy giảm trên cổ phiếu (*)       | -      | Hướng dẫn: lãi suy giảm có tính các công cụ pha loãng (trái phiếu chuyển đổi, quyền chọn). Công thức erp2 là hằng 0.                                |
| TT99 B03-DN gián tiếp   | 05  | - Lãi, lỗ từ hoạt động đầu tư, tài chính | -      | Hướng dẫn: lãi lỗ phân loại là đầu tư, tài chính gồm thanh lý TSCĐ, BĐSĐT; đánh giá lại tài sản góp vốn; lãi lỗ chênh lệch tỷ giá khi thanh toán…   |
| TT133 B02-DNN           | 31  | 10. Thu nhập khác                        | -      | Hướng dẫn: giao dịch thanh lý, nhượng bán TSCĐ chỉ trình bày phần chênh lệch (dương ở dòng thu nhập khác, âm ở dòng chi phí khác). erp2 ghi bán…    |
| TT133 B02-DNN           | 32  | 11. Chi phí khác                         | -      | Hướng dẫn: giao dịch thanh lý, nhượng bán TSCĐ chỉ trình bày phần chênh lệch (dương ở dòng thu nhập khác, âm ở dòng chi phí khác). erp2 ghi bán…    |
| TT133 B03-DNN gián tiếp | 06  | - Lãi, lỗ từ hoạt động đầu tư            | -      | Như TT99 B03 gián tiếp mã 05 (hướng dẫn TT133 mã 06 cùng nội dung, thêm tổn thất BĐSĐT nắm giữ chờ tăng giá và đầu tư nắm giữ đến ngày đáo hạn).    |

### Quy tắc dòng tiền thiếu hoặc thừa đối ứng (33)

| Báo cáo                 | Mã  | Tên                                                          | Kỳ hạn | Tóm tắt                                                                                                                                             |
| ----------------------- | --- | ------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| TT99 B03-DN gián tiếp   | 09  | - Tăng, giảm các khoản phải thu                              | -      | Hướng dẫn mã 09 gồm cả 331 (số đã trả trước cho người bán, dư Nợ) và mã 11 gồm cả 131 (người mua trả tiền trước, dư Có). erp2 lấy từng nhóm theo…   |
| TT99 B03-DN gián tiếp   | 11  | - Tăng, giảm các khoản phải trả (Không kể lãi vay phải trả,  | -      | Xem mã 09: 131 dư Có thuộc mã 11, 331 dư Nợ thuộc mã 09.                                                                                            |
| TT99 B03-DN gián tiếp   | 14  | - Chi phí đi vay đã trả                                      | -      | Hướng dẫn: sau khi đối chiếu 335, 635, 341. Quy tắc (mã 04 của nguồn tiền) chỉ có 635 và nhóm TT99-B03LV (lãi vay phải trả) đang trống nên khoản…   |
| TT99 B03-DN gián tiếp   | 21  | 1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn | -      | Hướng dẫn nêu 3411 (vay chuyển trả ngay cho người bán), 331, 242 (tiền thuê đất trả một lần), 211, 213, 217, 241. Quy tắc thiếu 242, không có…      |
| TT99 B03-DN gián tiếp   | 25  | 5. Tiền chi đầu tư góp vốn vào đơn vị khác                   | -      | Hướng dẫn nêu tài khoản đối chiếu là phải trả người bán (hoặc phải thu khách hàng) cho khoản đầu tư; quy tắc chỉ nhận đối ứng là các tài khoản đầu… |
| TT99 B03-DN gián tiếp   | 26  | 6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác               | -      | Hướng dẫn nêu tài khoản đối chiếu là phải thu khách hàng cho khoản đầu tư; quy tắc chỉ nhận đối ứng là các tài khoản đầu tư, còn nguồn "trả nợ…     |
| TT99 B03-DN gián tiếp   | 33  | 3. Tiền thu từ đi vay                                        | -      | Hướng dẫn nêu 171, 3411, 343, 41112; mã 33 không gồm nợ thuê tài chính. Quy tắc thiếu 171 và 41112 (nhóm TT99-341 trống), cộng thừa 3412 (nợ thuê…  |
| TT99 B03-DN gián tiếp   | 34  | 4. Tiền trả nợ gốc vay                                       | -      | Hướng dẫn nêu 171, 3411, 343, 41112. Quy tắc mã 34 chỉ có 3411 và 3431.                                                                             |
| TT99 B03-DN gián tiếp   | 61  | Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ      | -      | Hướng dẫn: 111, 112, 113, 128 và "các tài khoản liên quan (chi tiết các khoản thoả mãn là tương đương tiền)". Nguồn lấy chứng từ chạm tài khoản…    |
| TT99 B03-DN trực tiếp   | 02  | 2. Tiền chi trả cho người cung cấp hàng hóa và dịch vụ       | -      | Hướng dẫn mã 07 gồm "tiền chi trực tiếp bằng nguồn dự phòng phải trả" và nêu 352; quy tắc mã 02 lại gồm nhóm TT99-322 (352x), nên chi từ dự phòng…  |
| TT99 B03-DN trực tiếp   | 04  | 4. Chi phí đi vay đã trả                                     | -      | Như B03 gián tiếp mã 14 (hướng dẫn nêu 335, 635, 341).                                                                                              |
| TT99 B03-DN trực tiếp   | 21  | 1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn | -      | Như B03 gián tiếp mã 21.                                                                                                                            |
| TT99 B03-DN trực tiếp   | 25  | 5. Tiền chi đầu tư góp vốn vào đơn vị khác                   | -      | Hướng dẫn nêu tài khoản đối chiếu là phải trả người bán (hoặc phải thu khách hàng) cho khoản đầu tư; quy tắc chỉ nhận đối ứng là các tài khoản đầu… |
| TT99 B03-DN trực tiếp   | 26  | 6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác               | -      | Hướng dẫn nêu tài khoản đối chiếu là phải thu khách hàng cho khoản đầu tư; quy tắc chỉ nhận đối ứng là các tài khoản đầu tư, còn nguồn "trả nợ…     |
| TT99 B03-DN trực tiếp   | 33  | 3. Tiền thu từ đi vay                                        | -      | Như B03 gián tiếp mã 33.                                                                                                                            |
| TT99 B03-DN trực tiếp   | 34  | 4. Tiền trả nợ gốc vay                                       | -      | Như B03 gián tiếp mã 34.                                                                                                                            |
| TT99 B03-DN trực tiếp   | 61  | Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ      | -      | Như B03 gián tiếp mã 61.                                                                                                                            |
| TT133 B03-DNN gián tiếp | 10  | - Tăng, giảm các khoản phải thu                              | -      | Hướng dẫn mã 10 gồm 131, 136, 138, 133, 141 và 331 (số đã trả trước cho người bán). 331 dư Nợ chỉ có ở mã 12 trong erp2.                            |
| TT133 B03-DNN gián tiếp | 12  | - Tăng, giảm các khoản phải trả (Không kể lãi vay phải trả,  | -      | Hướng dẫn mã 12 gồm 131 dư Có (người mua trả trước); erp2 để 131 ở mã 10.                                                                           |
| TT133 B03-DNN gián tiếp | 15  | - Tiền lãi vay đã trả                                        | -      | Hướng dẫn: đối chiếu 335, 635, 242. Quy tắc mã 04 gồm 635 và nhóm lãi vay phải trả (trống); 242 (lãi vay vốn hoá) không có.                         |
| TT133 B03-DNN gián tiếp | 21  | 1. Tiền chi để mua sắm, xây dựng TSCĐ, BĐSĐT và các tài sản  | -      | Hướng dẫn nêu 3411 (vay chuyển trả ngay người bán), 331. Quy tắc thiếu nguồn vay chuyển trả ngay và cộng 2152, 2153 là TT99, không áp cho TT133…    |
| TT133 B03-DNN gián tiếp | 23  | 3. Tiền chi cho vay, đầu tư góp vốn vào đơn vị khác          | -      | Hướng dẫn nêu 128, 228, 331. Quy tắc nhận đối ứng 1281, 1288, 2281, 2288, không nhận khoản trả qua 331.                                             |
| TT133 B03-DNN gián tiếp | 24  | 4. Tiền thu hồi cho vay, đầu tư góp vốn vào đơn vị khác      | -      | Hướng dẫn nêu 131 (thu hồi qua phải thu). Quy tắc không nhận khoản thu qua 131.                                                                     |
| TT133 B03-DNN gián tiếp | 33  | 3. Tiền thu từ đi vay                                        | -      | Hướng dẫn nêu 3411, 4111; mã 33 không gồm nợ thuê tài chính. Quy tắc cộng 3412 và thiếu 4111.                                                       |
| TT133 B03-DNN gián tiếp | 34  | 4. Tiền trả nợ gốc vay và nợ gốc thuê tài chính              | -      | Hướng dẫn nêu 341 và 4111. Quy tắc có 3411, 3412, thiếu 4111.                                                                                       |
| TT133 B03-DNN gián tiếp | 35  | 5. Cổ tức, lợi nhuận đã trả cho chủ sở hữu                   | -      | Hướng dẫn nêu 421 và 338 (chi tiết số đã trả về cổ tức và lợi nhuận). Quy tắc chỉ nhận đối ứng 4211, 4212.                                          |
| TT133 B03-DNN trực tiếp | 04  | 4. Tiền lãi vay đã trả                                       | -      | Như B03 gián tiếp mã 15 (hướng dẫn nêu 335, 635, 242).                                                                                              |
| TT133 B03-DNN trực tiếp | 21  | 1. Tiền chi để mua sắm, xây dựng TSCĐ, BĐSĐT và các tài sản  | -      | Như B03 gián tiếp mã 21.                                                                                                                            |
| TT133 B03-DNN trực tiếp | 23  | 3. Tiền chi cho vay, đầu tư góp vốn vào đơn vị khác          | -      | Như B03 gián tiếp mã 23.                                                                                                                            |
| TT133 B03-DNN trực tiếp | 24  | 4. Tiền thu hồi cho vay, đầu tư góp vốn vào đơn vị khác      | -      | Như B03 gián tiếp mã 24.                                                                                                                            |
| TT133 B03-DNN trực tiếp | 33  | 3. Tiền thu từ đi vay                                        | -      | Như B03 gián tiếp mã 33.                                                                                                                            |
| TT133 B03-DNN trực tiếp | 34  | 4. Tiền trả nợ gốc vay và nợ thuê tài chính                  | -      | Như B03 gián tiếp mã 34.                                                                                                                            |
| TT133 B03-DNN trực tiếp | 35  | 5. Cổ tức, lợi nhuận đã trả cho chủ sở hữu                   | -      | Như B03 gián tiếp mã 35.                                                                                                                            |

### Phụ thuộc dòng khác (2)

| Báo cáo               | Mã  | Tên                             | Kỳ hạn | Tóm tắt                                                                                                                                  |
| --------------------- | --- | ------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| TT99 B03-DN gián tiếp | 60  | Tiền và tương đương tiền đầu kỳ | -      | Hướng dẫn: bằng mã 110 đầu kỳ của B01. Số liệu lấy từ nhóm TT99-111 + TT99-112 (trống), nên thiếu tương đương tiền đầu kỳ (mã 112 lệch). |
| TT99 B03-DN trực tiếp | 60  | Tiền và tương đương tiền đầu kỳ | -      | Như B03 gián tiếp mã 60.                                                                                                                 |

## 4. Nhóm nguyên nhân và hướng sửa chung (cho giai đoạn B)

**Thiếu nguồn kỳ hạn (75).** Mọi cặp dòng ngắn hạn/dài hạn mà hướng dẫn tách theo thời gian: nhóm của dòng dài hạn trống nên toàn bộ số dư vào dòng ngắn hạn (hoặc ngược lại). Cách sửa là một nguồn tính kỳ hạn trung tính dùng chung hai thông tư (mục 5), không thêm 108 nhóm mới. Với 131/331 sửa lỗi gom `MIN(due_date)` theo chứng từ.

**Thiếu phân loại trên tài khoản chi tiết (4).** Tiền bị hạn chế sử dụng (111, 165), cổ phiếu ưu đãi phân loại nợ phải trả (41112, 4111). Cần một thuộc tính trên tài khoản chi tiết; để trống thì số vào dòng như hiện nay nên B01 vẫn cân.

**Quy tắc dòng tiền (33).** Thiếu hoặc thừa tài khoản đối ứng so với hướng dẫn: 352 ở mã 02 (phải sang 07), lãi vay phải trả 335 và 341 ở mã 04, 242 và vay chuyển trả ngay ở mã 21, đầu tư qua 331/131 ở mã 25/26 (TT133 23/24), 171 và 41112 ở mã 33/34, 338 cổ tức ở TT133 mã 35, dư Nợ 331 và dư Có 131 ở mã 09/11 (TT133 10/12). Sửa trong `flow-profiles.ts` và nguồn `accountMovement`.

**Nhóm hoặc tài khoản sai (10).** BĐSĐT chưa tách khỏi 511/632 (B02 mã 01, 11, 21), 635 chi phí đi vay chưa gán nhóm (B02 mã 24, B03 mã 06/07), cộng thừa 344, 335, 3368, 1386, 1381 vào nhóm dùng chung giữa bên Nợ và bên Có (TT133 B01 mã 134, 315, 133, 415), đối ứng B02 TT133 mã 02 rộng hơn hướng dẫn. Sửa nhóm trong sơ đồ và tham số nhóm riêng cho từng bên.

**Công thức hoặc dữ liệu (10).** B02 mã 70, 71 (lãi trên cổ phiếu, hiện là hằng 0), B02 mã 22, 23 (bù lãi lỗ chênh lệch tỷ giá đánh giá lại), B02 mã 31, 32 (thanh lý TSCĐ chỉ trình bày chênh lệch), B03 mã 05 (TT133 mã 06).

**Phụ thuộc dòng khác (2).** B03 mã 60 phụ thuộc mã 112 của B01; sửa mã 112 là hết.

## 5. Thiết kế dữ liệu kỳ hạn (đã làm, cách làm ở mục 7)

### 5.1 Hướng dẫn dùng kỳ hạn nào

Mỗi dòng ngắn/dài hạn thuộc đúng một trong ba loại, đọc từ chữ hướng dẫn của dòng đó:

- **Kỳ hạn gốc** (tính từ ngày đầu tư hoặc ngày phát sinh, cố định, không tái phân loại): TT99 B01-DN mã 112; TT99 B01-DN mã 161; TT99 B01-DN mã 271; TT133 B01a-DNN mã 110; TT133 B01a-DNN mã 122; TT133 B01b-DNN mã 110; TT133 B01b-DNN mã 152. Ví dụ tương đương tiền: "kỳ hạn gốc không quá 3 tháng", chi phí chờ phân bổ: "thời gian phân bổ … kể từ thời điểm phát sinh chi phí".
- **Kỳ hạn còn lại tại ngày kết thúc kỳ kế toán** (đổi theo thời gian: khoản vay dài hạn còn dưới 12 tháng sang dòng ngắn hạn): 68 dòng (mục 6, các dòng ghi "kỳ hạn còn lại"). Gồm cả các dòng hướng dẫn nói "thời gian dự kiến" tính "kể từ thời điểm kết thúc kỳ kế toán" (thu hoạch tài sản sinh học, phân bổ doanh thu chờ phân bổ, thời điểm phát sinh dự phòng phải trả, thời gian dự trữ phụ tùng).
- **Theo bản chất** (không theo thời gian): TT99 B01-DN mã 111; TT99 B01-DN mã 165; TT99 B01-DN mã 341; TT133 B01a-DNN mã 316. Các dòng này dùng một cờ cố định trên tài khoản chi tiết: "bị hạn chế sử dụng", "phân loại là nợ phải trả".

### 5.2 Dữ liệu để báo cáo tự tính tại ngày báo cáo

Ba nguồn, chọn theo tài khoản chi tiết:

1. **Sổ thanh toán theo chứng từ (ledger).** Cho tài khoản loại Receivable/Payable: hiện chỉ 131 và 331 có (`partyBalance` đọc `due_date` của sổ). Mở rộng cho mọi tài khoản mà công ty đặt loại Receivable/Payable, kể cả 1388, 3388 và 1362, 1363, 1368, 3362, 3363, 3368 khi có chứng từ mang ngày đến hạn. Hiện 1388 và 3388 thuộc loại Temporary nên không có sổ theo chứng từ; muốn tách kỳ hạn bằng ledger thì công ty đổi loại tài khoản chi tiết đó (không ép đổi mặc định).
2. **Lịch kỳ hạn trên tài khoản chi tiết (schedule).** Cho tài khoản không có chứng từ theo bên thứ ba: ngày bắt đầu, ngày đáo hạn, và với khoản trả nhiều kỳ (vay, thuế hoãn nộp, ký quỹ) lịch trả (ngày, số tiền gốc). Phần gốc đến hạn trong 12 tháng tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Dự phòng kế thừa kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (2292, 2293, 2294, 2295).
3. **Cờ cố định (fixed).** Cho các dòng "theo bản chất" và kỳ hạn gốc đã ghi một lần khi mở tài khoản chi tiết.

Chu kỳ kinh doanh: cài đặt công ty "chu kỳ kinh doanh thông thường (tháng, mặc định 12)", chỉ áp cho dòng có chữ "hoặc trong một chu kỳ kinh doanh thông thường".

### 5.3 Sửa nguồn đang có

- `partyBalance`: bỏ gom `MIN(due_date)` theo chứng từ; tách theo từng dòng sổ có `due_date` (`gl_entries.due_date` đã có theo dòng) hoặc theo lịch trả của hoá đơn; kỳ hạn còn lại tính từ ngày báo cáo; không có ngày đến hạn thì tính ngắn hạn.
- Dòng ứng trước (132, 212, 312, 332): cần ngày giao hàng, cung cấp dịch vụ dự kiến; phiếu thanh toán ứng trước hiện không có trường này (`payment-fields.ts` chỉ có `dueDate` của hoá đơn). Thêm trường trên chứng từ ứng trước hoặc trên tài khoản chi tiết.

### 5.4 Khi thuộc tính để trống, và cảnh báo

Dòng vẫn nhận số như hiện nay (số dư vào dòng mà tài khoản đang được gán nhóm), nên B01 vẫn cân. Màn báo cáo (không phải bản in) hiện cảnh báo nêu tên từng tài khoản có số dư mà thiếu dữ liệu kỳ hạn hoặc cờ phân loại, kèm liên kết mở tài khoản. Bản in không có cảnh báo. Số dòng "thiếu dữ liệu" của một báo cáo là con số kiểm tra của `--strict`.

### 5.5 Thiết kế màn hình (tóm tắt)

Trường kỳ hạn nằm trong biểu mẫu tài khoản chi tiết của công ty (theo `record-layout.md`: một dòng một thuộc tính, không gập), và có một danh sách "Tài khoản thiếu dữ liệu kỳ hạn" cho kế toán nhập hàng loạt. Chữ vi-VN, en-US, zh-CN theo `i18n-vi.md`. Chi tiết màn là việc của giai đoạn B sau khi duyệt mục này.

## 6. Từng chỉ tiêu

### TT99 · B01-DN

**100** A - TÀI SẢN NGẮN HẠN · PDF ký số: mẫu tr. 602, hướng dẫn tr. 689 · **khớp**

- Hướng dẫn: «Mã số 100 = Mã số 110 + Mã số 120 + Mã số 130 + Mã số 140 + Mã số 150 + Mã số 160.»
- erp2: công thức ms_110+ms_120+ms_130+ms_140+ms_150+ms_160
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 100 = Mã số 110 + Mã số 120 + Mã số 130 + Mã số 140 + Mã số 150 + Mã số 160" của hướng dẫn.

**110** I. Tiền và các khoản tương đương tiền · PDF ký số: mẫu tr. 602, hướng dẫn tr. 689-690 · **khớp**

- Hướng dẫn: «Mã số 110 = Mã số 111 + Mã số 112.»
- erp2: công thức ms_111+ms_112
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 110 = Mã số 111 + Mã số 112" của hướng dẫn.

**111** 1. Tiền · PDF ký số: mẫu tr. 602, hướng dẫn tr. 690 · **khớp** (đã sửa, nhóm 4: cờ theo bản chất trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu “Tiền” là tổng số dư Nợ chi tiết của các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn và Tài khoản 113 - Tiền đang chuyển (chỉ bao gồm các khoản tiền doanh nghiệp không bị hạn chế sử dụng) tại thời điểm kết thúc kỳ kế toán. Ngoài ra, trong quá trình lập Báo cáo tình hình tài chính nếu nhận thấy các khoản tiền được phản ánh ở chỉ tiêu khác thỏa mãn định nghĩa tiền thì được trình bày vào chỉ tiêu này.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-111{111, 112, 113}
- Vì sao lệch trước khi sửa: Hướng dẫn: "chỉ bao gồm các khoản tiền doanh nghiệp không bị hạn chế sử dụng". Nhóm TT99-111 cộng cả 111, 112, 113 không phân biệt tiền bị hạn chế.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm cờ "bị hạn chế sử dụng" trên tài khoản chi tiết; số dư có cờ chuyển sang mã 165 (ngắn hạn) hoặc mã 274 (dài hạn) theo hướng dẫn của hai dòng đó; không cờ thì như hiện nay.

**112** 2. Các khoản tương đương tiền · PDF ký số: mẫu tr. 602, hướng dẫn tr. 690-691 · **khớp** (đã sửa, nhóm 3: kỳ hạn gốc trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của Tài khoản 1281 - Tiền gửi có kỳ hạn (chi tiết các khoản tiền gửi có kỳ hạn gốc không quá 3 tháng) và Tài khoản 1288 - Các khoản đầu tư khác nắm giữ đến ngày đáo hạn (chi tiết các khoản đủ tiêu chuẩn phân loại là tương đương tiền nhưng doanh nghiệp không bị hạn chế sử dụng). Ngoài ra, trong quá trình lập Báo cáo tình hình tài chính, nếu nhận thấy các khoản được phản ánh ở các tài khoản khác thỏa mãn định nghĩa tương đương tiền thì doanh nghiệp được phép trình bày trong chỉ tiêu này. Các khoản tương đương tiền có thể bao gồm: Kỳ phiếu ngân hàng, tín phiếu kho bạc, tiền gửi có kỳ h …»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-112{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: 1281 chi tiết "kỳ hạn gốc không quá 3 tháng" và 1288 chi tiết "đủ tiêu chuẩn tương đương tiền, không bị hạn chế"; khoản quá hạn chưa thu hồi phải chuyển sang chỉ tiêu khác. Nhóm TT99-112 trống: tiền gửi có kỳ hạn gốc ≤ 3 tháng đang nằm ở mã 123.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tài khoản chi tiết 1281 có ngày bắt đầu và ngày đáo hạn: kỳ hạn gốc = đáo hạn − bắt đầu ≤ 3 tháng và chưa quá hạn tại ngày báo cáo thì vào mã 112, ngược lại mã 123/265. 1288 cần cờ "đủ tiêu chuẩn tương đương tiền".

**120** II. Đầu tư tài chính ngắn hạn · PDF ký số: mẫu tr. 602, hướng dẫn tr. 691 · **khớp**

- Hướng dẫn: «Mã số 120 = Mã số 121+ Mã số 122 + Mã số 123 + Mã số 124 + Mã số 125 + Mã số 126»
- erp2: công thức ms_121+ms_122+ms_123+ms_124+ms_125+ms_126
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 120 = Mã số 121+ Mã số 122 + Mã số 123 + Mã số 124 + Mã số 125 + Mã số 126" của hướng dẫn.

**121** 1. Chứng khoán kinh doanh · PDF ký số: mẫu tr. 602, hướng dẫn tr. 691 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 121 - Chứng khoán kinh doanh tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-121{121}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**122** 2. Dự phòng giảm giá chứng khoán kinh doanh (*) · PDF ký số: mẫu tr. 602, hướng dẫn tr. 691-692 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 2291 - Dự phòng giảm giá chứng khoán kinh doanh tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-122{2291}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**123** 3. Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn · PDF ký số: mẫu tr. 602, hướng dẫn tr. 692 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các Tài khoản 1281 - Tiền gửi có kỳ hạn, Tài khoản 1282 - Trái phiếu, Tài khoản 1283 - Cho vay, Tài khoản 1288 - Các khoản đầu tư khác nắm giữ đến ngày đáo hạn tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-123{1281, 1282, 1283, 1288}
- Vì sao lệch trước khi sửa: Hướng dẫn: "kỳ hạn còn lại từ 12 tháng trở xuống", không gồm phần đã vào mã 112. Nhóm TT99-123 nhận toàn bộ 1281, 1282, 1283, 1288; mã 265 (kỳ hạn còn lại trên 12 tháng) và mã 112 để trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo. Phần là tương đương tiền (mã 112) trừ ra trước.

**124** 4. Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn (*) · PDF ký số: mẫu tr. 602, hướng dẫn tr. 692 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2292 - Dự phòng tổn thất đầu tư vào đơn vị khác (dự phòng cho các khoản đầu tư nắm giữ đến ngày đáo hạn ngắn hạn) tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-124{trống}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. Toàn bộ 2292 hiện nằm ở mã 264.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**125** 5. Đầu tư ngắn hạn khác · PDF ký số: mẫu tr. 602, hướng dẫn tr. 692 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của Tài khoản 2281 - Đầu tư góp vốn vào đơn vị khác tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-125{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: 2281 (BCC không đồng kiểm soát) "kỳ hạn còn lại không quá 12 tháng". Nhóm TT99-125 trống; toàn bộ 2281 đang vào mã 263.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**126** 6. Dự phòng tổn thất các khoản đầu tư ngắn hạn khác (*) · PDF ký số: mẫu tr. 602, hướng dẫn tr. 692-693 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2292 - Dự phòng tổn thất đầu tư vào đơn vị khác tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-126{trống}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. Dự phòng 2292 cho khoản BCC ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**130** III. Các khoản phải thu ngắn hạn · PDF ký số: mẫu tr. 602, hướng dẫn tr. 693 · **khớp**

- Hướng dẫn: «Mã số 130 = Mã số 131 + Mã số 132 + Mã số 133 + Mã số 134 + Mã số 135 + Mã số 136 + Mã số 137.»
- erp2: công thức ms_131+ms_132+ms_133+ms_134+ms_135+ms_136+ms_137
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 130 = Mã số 131 + Mã số 132 + Mã số 133 + Mã số 134 + Mã số 135 + Mã số 136 + Mã số 137" của hướng dẫn.

**131** 1. Phải thu ngắn hạn của khách hàng · PDF ký số: mẫu tr. 602, hướng dẫn tr. 693 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của Tài khoản 131 - Phải thu của khách hàng mở theo từng khách hàng.»
- erp2: tt99.partyBalance: nhóm TT99-131{131}; side="debit"; term="short"
- Vì sao lệch trước khi sửa: Hướng dẫn: kỳ hạn thu hồi "còn lại từ 12 tháng trở xuống hoặc trong một chu kỳ kinh doanh thông thường". erp2 dùng partyBalance, nhưng nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn nhiều kỳ trả bị coi như đến hạn ở kỳ sớm nhất; không có ngày đến hạn thì tính ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo từng dòng sổ cái có due_date (gl_entries.due_date) hoặc theo lịch trả của hoá đơn, không gom MIN theo chứng từ; kỳ hạn còn lại tính từ ngày báo cáo. Thêm cài đặt "chu kỳ kinh doanh thông thường" (tháng, mặc định 12).

**132** 2. Trả trước cho người bán ngắn hạn · PDF ký số: mẫu tr. 602, hướng dẫn tr. 693 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của Tài khoản 331 - Phải trả cho người bán mở theo từng người bán.»
- erp2: tt99.partyBalance: nhóm TT99-311{331}; side="debit"; term="short"
- Vì sao lệch trước khi sửa: Hướng dẫn: số tiền trả trước cho người bán "từ 12 tháng trở xuống hoặc trong một chu kỳ kinh doanh thông thường". Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh toán ứng trước hiện không có ngày giao nhận, nên không có dữ liệu để tách.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm ngày dự kiến giao nhận / cung cấp trên chứng từ ứng trước (hoặc trên tài khoản chi tiết) và tách theo kỳ hạn còn lại; thiếu thì ngắn hạn, kèm cảnh báo.

**133** 3. Phải thu nội bộ ngắn hạn · PDF ký số: mẫu tr. 603, hướng dẫn tr. 693-694 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các Tài khoản 1362 - Phải thu nội bộ về chênh lệch tỷ giá, Tài khoản 1363 - Phải thu nội bộ về chi phí đi vay đủ điều kiện được vốn hóa, Tài khoản 1368 - Phải thu nội bộ khác tại thời điểm kết thúc kỳ kế toán. Khi doanh nghiệp lập Báo cáo tình hình tài chính tổng hợp với đơn vị trực thuộc, chỉ tiêu này được bù trừ với chỉ tiêu “Phải trả nội bộ ngắn hạn” trên Báo cáo tình hình tài chính của các đơn vị trực thuộc.»
- erp2: tt99.balanceBySide: nhóm TT99-133{1362[N], 1363[N], 1368[N]}; side="debit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (1362, 1363, 1368; mã 214 trống).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**134** 4. Phải thu theo tiến độ hợp đồng xây dựng · PDF ký số: mẫu tr. 603, hướng dẫn tr. 694 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của Tài khoản 337 - Thanh toán theo tiến độ hợp đồng xây dựng.»
- erp2: tt99.balanceBySide: nhóm TT99-318{337}; side="debit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**135** 5. Phải thu ngắn hạn khác · PDF ký số: mẫu tr. 603, hướng dẫn tr. 694 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các Tài khoản 1388 - Phải thu khác, Tài khoản 334 - Phải trả người lao động, Tài khoản 338 - Phải trả, phải nộp khác, Tài khoản 141 - Tạm ứng, Tài khoản 244 - Ký quỹ, ký cược tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-135{1388[N], 141[N], 244[N]} + TT99-315{334} + TT99-319{3387} + TT99-320{3381, 3382, 3383, 3384, 3386, 3388, 344}; side="debit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (1388, 334, 338, 141, 244; mã 215 trống). Ngoài ra nhóm của mã này còn cộng cả tài khoản 344 về bên Nợ (nhóm TT99-320 dùng chung), trong khi hướng dẫn mã 135 không nêu 344.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo. Tách riêng tham số nhóm bên Nợ cho mã 135: chỉ 1388, 334, 338, 141, 244.

**136** 6. Dự phòng phải thu ngắn hạn khó đòi (*) · PDF ký số: mẫu tr. 603, hướng dẫn tr. 694-695 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2293 - Dự phòng phải thu khó đòi tại thời điểm kết thúc kỳ kế toán (chi tiết dự phòng cho các khoản phải thu ngắn hạn khó đòi) và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-136{2293}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. (2293 hiện nằm ở mã 136; mã 216 trống).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**137** 7. Tài sản thiếu chờ xử lý · PDF ký số: mẫu tr. 603, hướng dẫn tr. 695 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ Tài khoản 1381 - Tài sản thiếu chờ xử lý tại thời điểm kết thúc kỳ kế toán. Khi lập Báo cáo tài chính, nếu doanh nghiệp không có bằng chứng chắc chắn cho thấy tài sản thiếu chờ xử lý có khả năng thu hồi thì doanh nghiệp phải ghi nhận giá trị tài sản thiếu đó vào chi phí để xác định kết quả kinh doanh trong kỳ. Đồng thời, doanh nghiệp phải thuyết minh trên Báo cáo tài chính về giá trị tài sản thiếu chờ xử lý đã được ghi nhận vào kết quả kinh doanh trong kỳ, thời hạn doanh nghiệp dự kiến sẽ xác định rõ được nguyên nhân của từng loại tài sản thiếu chờ xử lý trên Báo cáo tài chính kỳ này, kết quả xử lý …»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-137{1381}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**140** IV. Hàng tồn kho · PDF ký số: mẫu tr. 603, hướng dẫn tr. 695 · **khớp**

- Hướng dẫn: «Mã số 140 = Mã số 141 + Mã số 142.»
- erp2: công thức ms_141+ms_142
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 140 = Mã số 141 + Mã số 142" của hướng dẫn.

**141** 1. Hàng tồn kho · PDF ký số: mẫu tr. 603, hướng dẫn tr. 695-696 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các Tài khoản 151 - Hàng mua đang đi đường, Tài khoản 152 - Nguyên liệu, vật liệu, Tài khoản 153 - Công cụ, dụng cụ, Tài khoản 154 - Chi phí sản xuất, kinh doanh dở dang, Tài khoản 155 - Sản phẩm, Tài khoản 156 - Hàng hóa, Tài khoản 157 - Hàng gửi đi bán, Tài khoản 158 - Nguyên liệu, vật tư tại kho bảo thuế tại thời điểm kết thúc kỳ kế toán. Khoản chi phí sản xuất, kinh doanh dở dang có thời hạn thu hồi trên 12 tháng hoặc hơn một chu kỳ kinh doanh thông thường kể từ thời điểm kết thúc kỳ kế toán không thỏa mãn định nghĩa về hàng tồn kho theo Chuẩn mực kế toán Việt Nam thì không được trì …»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-141{151, 152, 153, 154, 155, 156, 157, 158}
- Vì sao lệch trước khi sửa: Hướng dẫn mã 251 và mã 273 đưa 154 dở dang dài hạn (thời hạn thu hồi trên 12 tháng) và 153 phụ tùng dự trữ dài hạn sang dòng dài hạn; mã 141 chỉ gồm hàng "có thời gian luân chuyển từ 12 tháng trở xuống". Nhóm TT99-141 gồm toàn bộ 151 đến 158 nên 154 và 153 dài hạn bị cộng hai lần ngay khi mã 251/273 có số.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo thuộc tính kỳ hạn của tài khoản chi tiết 154, 153 (mục 5); phần dài hạn vào 251/273, không vào 141.

**142** 2. Dự phòng giảm giá hàng tồn kho (*) · PDF ký số: mẫu tr. 603, hướng dẫn tr. 696 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2294 - Dự phòng giảm giá hàng tồn kho tại thời điểm kết thúc kỳ kế toán (chi tiết dự phòng cho các khoản mục được trình bày là hàng tồn kho trong chỉ tiêu Mã số 141) và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...). Chỉ tiêu này không bao gồm số dự phòng giảm giá của chi phí sản xuất, kinh doanh dở dang dài hạn và thiết bị, vật tư, phụ tùng thay thế dài hạn.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-142{2294}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. (2294 chi tiết cho hàng tồn kho; phần cho 154/153 dài hạn thuộc mã 251/273).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**150** V. Tài sản sinh học ngắn hạn · PDF ký số: mẫu tr. 603, hướng dẫn tr. 696-697 · **khớp**

- Hướng dẫn: «Mã số 150 = Mã số 151 + Mã số 152+ Mã số 153.»
- erp2: công thức ms_151+ms_152+ms_153
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 150 = Mã số 151 + Mã số 152+ Mã số 153" của hướng dẫn.

**151** 1. Súc vật nuôi lấy sản phẩm một lần ngắn hạn · PDF ký số: mẫu tr. 603, hướng dẫn tr. 697 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của Tài khoản 2152 - Súc vật nuôi lấy sản phẩm một lần tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-151{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: 2152 "thời gian dự kiến thu hoạch từ 12 tháng trở xuống". Nhóm TT99-151 trống; toàn bộ 2152 đang vào mã 236 (dài hạn).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Ngày dự kiến thu hoạch trên tài khoản chi tiết 2152 (dạng lịch): còn không quá 12 tháng tại ngày báo cáo vào mã 151, ngược lại mã 236.

**152** 2. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn · PDF ký số: mẫu tr. 603, hướng dẫn tr. 697 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của Tài khoản 2153 - Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-152{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: 2153 "thời gian dự kiến thu hoạch từ 12 tháng trở xuống". Nhóm TT99-152 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như mã 151, với 2153 và mã 237.

**153** 3. Dự phòng tổn thất tài sản sinh học ngắn hạn (*) · PDF ký số: mẫu tr. 603, hướng dẫn tr. 697 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2295 - Dự phòng tổn thất tài sản sinh học tại thời điểm kết thúc kỳ kế toán, chi tiết dự phòng cho các tài sản sinh học được trình bày trong chỉ tiêu Mã số 151, 152 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-153{2295}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. (2295; mã 238 trống).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**160** VI. Tài sản ngắn hạn khác · PDF ký số: mẫu tr. 603, hướng dẫn tr. 697 · **khớp**

- Hướng dẫn: «Mã số 160 = Mã số 161 + Mã số 162 + Mã số 163 + Mã số 164 + Mã số 165.»
- erp2: công thức ms_161+ms_162+ms_163+ms_164+ms_165
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 160 = Mã số 161 + Mã số 162 + Mã số 163 + Mã số 164 + Mã số 165" của hướng dẫn.

**161** 1. Chi phí chờ phân bổ ngắn hạn · PDF ký số: mẫu tr. 603, hướng dẫn tr. 697-698 · **khớp** (đã sửa, nhóm 3: kỳ hạn gốc trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu “Chi phí chờ phân bổ ngắn hạn” là số dư Nợ chi tiết của Tài khoản 242 - Chi phí chờ phân bổ tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-161{242}
- Vì sao lệch trước khi sửa: Hướng dẫn: "thời gian phân bổ từ 12 tháng trở xuống ... kể từ thời điểm phát sinh chi phí" (kỳ hạn gốc, không tái phân loại). Nhóm TT99-271 trống nên toàn bộ 242 vào mã 161.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thuộc tính kỳ hạn gốc (ngắn/dài) cố định theo tài khoản chi tiết 242 do công ty mở; không đổi theo thời gian.

**162** 2. Thuế GTGT được khấu trừ · PDF ký số: mẫu tr. 603, hướng dẫn tr. 698 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu “Thuế giá trị gia tăng được khấu trừ” căn cứ vào số dư Nợ của Tài khoản 133 - Thuế giá trị gia tăng được khấu trừ tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-162{1331, 1332}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**163** 3. Thuế và các khoản khác phải thu Nhà nước · PDF ký số: mẫu tr. 603, hướng dẫn tr. 698 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết các Tài khoản 1383 - Thuế TTĐB của hàng nhập khẩu, Tài khoản 333 - Thuế và các khoản phải nộp Nhà nước tại thời điểm kết thúc kỳ kế toán.»
- erp2: công thức h163_ad+h163_s
- Vì sao khớp: Hướng dẫn: dư Nợ chi tiết 1383 và 333. erp2 = h163_ad (nhóm TT99-163, tài khoản 1383, Nợ trừ Có) + h163_s (dư Nợ từng tài khoản 333 trong nhóm TT99-314): đúng hai tài khoản, đúng bên Nợ.

**164** 4. Giao dịch mua bán lại trái phiếu Chính phủ · PDF ký số: mẫu tr. 603, hướng dẫn tr. 698 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu “Giao dịch mua bán lại trái phiếu Chính phủ” là số dư Nợ của Tài khoản 171 - Giao dịch mua, bán lại trái phiếu Chính phủ tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-164{171}; side="debit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**165** 5. Tài sản ngắn hạn khác · PDF ký số: mẫu tr. 603, hướng dẫn tr. 698 · **khớp** (đã sửa, nhóm 4: cờ theo bản chất trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của TK 2288 - Đầu tư khác và các khoản tiền và tương đương tiền doanh nghiệp bị hạn chế sử dụng trong ngắn hạn tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-165{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: "2288 ... và các khoản tiền và tương đương tiền doanh nghiệp bị hạn chế sử dụng trong ngắn hạn". Nhóm TT99-165 trống: không có nguồn nào vào mã này.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Cờ "bị hạn chế sử dụng" (xem mã 111) và nhóm cho tài khoản chi tiết 2288 khác.

**200** B - TÀI SẢN DÀI HẠN · PDF ký số: mẫu tr. 603, hướng dẫn tr. 698-699 · **khớp**

- Hướng dẫn: «Mã số 200 = Mã số 210 + Mã số 220 + Mã số 230 + Mã số 240 + Mã số 250 + Mã số 260 + Mã số 270.»
- erp2: công thức ms_210+ms_220+ms_230+ms_240+ms_250+ms_260+ms_270
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 200 = Mã số 210 + Mã số 220 + Mã số 230 + Mã số 240 + Mã số 250 + Mã số 260 + Mã số 270" của hướng dẫn.

**210** I. Các khoản phải thu dài hạn · PDF ký số: mẫu tr. 603, hướng dẫn tr. 699 · **khớp**

- Hướng dẫn: «Mã số 210 = Mã số 211 + Mã số 212 + Mã số 213 + Mã số 214 + Mã số 215 + Mã số 216.»
- erp2: công thức ms_211+ms_212+ms_213+ms_214+ms_215+ms_216
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 210 = Mã số 211 + Mã số 212 + Mã số 213 + Mã số 214 + Mã số 215 + Mã số 216" của hướng dẫn.

**211** 1. Phải thu dài hạn của khách hàng · PDF ký số: mẫu tr. 603, hướng dẫn tr. 699 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của Tài khoản 131 - Phải thu của khách hàng, mở chi tiết theo từng khách hàng.»
- erp2: tt99.partyBalance: nhóm TT99-131{131}; side="debit"; term="long"
- Vì sao lệch trước khi sửa: Hướng dẫn: số dư Nợ chi tiết 131 mở theo từng khách hàng, kỳ hạn còn lại trên 12 tháng. erp2 dùng partyBalance, nhưng nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn nhiều kỳ trả bị coi như đến hạn ở kỳ sớm nhất; không có ngày đến hạn thì tính ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo từng dòng sổ cái có due_date (gl_entries.due_date) hoặc theo lịch trả của hoá đơn, không gom MIN theo chứng từ; kỳ hạn còn lại tính từ ngày báo cáo.

**212** 2. Trả trước cho người bán dài hạn · PDF ký số: mẫu tr. 603, hướng dẫn tr. 699 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của Tài khoản 331 - Phải trả cho người bán mở theo từng người bán.»
- erp2: tt99.partyBalance: nhóm TT99-311{331}; side="debit"; term="long"
- Vì sao lệch trước khi sửa: Hướng dẫn: trả trước cho người bán dài hạn (trên 12 tháng hoặc hơn một chu kỳ). Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh toán ứng trước hiện không có ngày giao nhận, nên không có dữ liệu để tách.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm ngày dự kiến giao nhận / cung cấp trên chứng từ ứng trước (hoặc trên tài khoản chi tiết) và tách theo kỳ hạn còn lại; thiếu thì ngắn hạn, kèm cảnh báo.

**213** 3. Vốn kinh doanh ở đơn vị trực thuộc · PDF ký số: mẫu tr. 603, hướng dẫn tr. 699-700 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ của Tài khoản 1361 - Vốn kinh doanh ở các đơn vị trực thuộc tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-213{1361}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**214** 4. Phải thu nội bộ dài hạn · PDF ký số: mẫu tr. 603, hướng dẫn tr. 700 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của các Tài khoản 1362 – Phải thu nội bộ về chênh lệch tỷ giá, Tài khoản 1363 - Phải thu nội bộ về chi phí đi vay đủ điều kiện được vốn hóa, Tài khoản 1368 - Phải thu nội bộ khác tại thời điểm kết thúc kỳ kế toán. Khi doanh nghiệp lập Báo cáo tình hình tài chính tổng hợp của doanh nghiệp, chỉ tiêu này được bù trừ với chỉ tiêu “Phải trả nội bộ dài hạn” trên Báo cáo tình hình tài chính của các đơn vị trực thuộc.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-214{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (1362, 1363, 1368 "kỳ hạn thu hồi còn lại trên 12 tháng").
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**215** 5. Phải thu dài hạn khác · PDF ký số: mẫu tr. 603, hướng dẫn tr. 700 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của các tài khoản: Tài khoản 1388 - Phải thu khác, Tài khoản 334 - Phải trả người lao động, Tài khoản 338 - Phải trả, phải nộp khác, Tài khoản 141 - Tạm ứng, Tài khoản 244 - Ký quỹ, ký cược tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-215{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (1388, 334, 338, 141, 244 "kỳ hạn thu hồi còn lại trên 12 tháng").
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**216** 6. Dự phòng phải thu dài hạn khó đòi (*) · PDF ký số: mẫu tr. 603, hướng dẫn tr. 700-701 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2293 - Dự phòng nợ phải thu khó đòi (chi tiết dự phòng cho các khoản phải thu dài hạn khó đòi) tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-216{trống}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. (2293 dài hạn).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**220** II. Tài sản cố định · PDF ký số: mẫu tr. 603, hướng dẫn tr. 701 · **khớp**

- Hướng dẫn: «Mã số 220 = Mã số 221 + Mã số 224 + Mã số 227.»
- erp2: công thức ms_221+ms_224+ms_227
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 220 = Mã số 221 + Mã số 224 + Mã số 227" của hướng dẫn.

**221** 1. Tài sản cố định hữu hình · PDF ký số: mẫu tr. 603, hướng dẫn tr. 701 · **khớp**

- Hướng dẫn: «Mã số 221 = Mã số 222 + Mã số 223.»
- erp2: công thức ms_222+ms_223
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 221 = Mã số 222 + Mã số 223" của hướng dẫn.

**222** - Nguyên giá · PDF ký số: mẫu tr. 603, hướng dẫn tr. 701 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 211 - Tài sản cố định hữu hình tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-222{211}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**223** - Giá trị hao mòn luỹ kế (*) · PDF ký số: mẫu tr. 604, hướng dẫn tr. 701 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 2141 - Hao mòn TSCĐ hữu hình tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-223{2141}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**224** 2. Tài sản cố định thuê tài chính · PDF ký số: mẫu tr. 604, hướng dẫn tr. 701 · **khớp**

- Hướng dẫn: «Mã số 224 = Mã số 225 + Mã số 226.»
- erp2: công thức ms_225+ms_226
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 224 = Mã số 225 + Mã số 226" của hướng dẫn.

**225** - Nguyên giá · PDF ký số: mẫu tr. 604, hướng dẫn tr. 701-702 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 212 - Tài sản cố định thuê tài chính tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-225{212}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**226** - Giá trị hao mòn luỹ kế (*) · PDF ký số: mẫu tr. 604, hướng dẫn tr. 702 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 2142 - Hao mòn tài sản cố định thuê tài chính tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-226{2142}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**227** 3. Tài sản cố định vô hình · PDF ký số: mẫu tr. 604, hướng dẫn tr. 702 · **khớp**

- Hướng dẫn: «Mã số 227 = Mã số 228 + Mã số 229.»
- erp2: công thức ms_228+ms_229
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 227 = Mã số 228 + Mã số 229" của hướng dẫn.

**228** - Nguyên giá · PDF ký số: mẫu tr. 604, hướng dẫn tr. 702 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 213 - Tài sản cố định vô hình tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-228{213}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**229** - Giá trị hao mòn luỹ kế (*) · PDF ký số: mẫu tr. 604, hướng dẫn tr. 702 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 2143 - Hao mòn TSCĐ vô hình tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-229{2143}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**230** III. Tài sản sinh học dài hạn · PDF ký số: mẫu tr. 604, hướng dẫn tr. 702-703 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của Tài khoản 215 - Tài sản sinh học tại thời điểm kết thúc kỳ kế toán. Mã số 230 = Mã số 231 + Mã số 236 + Mã số 237 + Mã số 238.»
- erp2: công thức ms_231+ms_236+ms_237+ms_238
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 230 = Mã số 231 + Mã số 236 + Mã số 237 + Mã số 238" của hướng dẫn.

**231** 1. Súc vật nuôi cho sản phẩm định kỳ · PDF ký số: mẫu tr. 604, hướng dẫn tr. 703 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 2151 - Súc vật nuôi cho sản phẩm định kỳ dài hạn tại thời điểm kết thúc kỳ kế toán. Mã số 231 = Mã số 232 + Mã số 233»
- erp2: công thức ms_232+ms_233
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 231 = Mã số 232 + Mã số 233" của hướng dẫn.

**232** a) Súc vật nuôi cho sản phẩm định kỳ chưa đến giai đoạn trưởng thành · PDF ký số: mẫu tr. 604, hướng dẫn tr. 703 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 21511 - Súc vật nuôi cho sản phẩm định chưa đến giai đoạn trưởng thành tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-232{21511}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**233** b) Súc vật nuôi cho sản phẩm định kỳ đến giai đoạn trưởng thành · PDF ký số: mẫu tr. 604, hướng dẫn tr. 703 · **khớp**

- Hướng dẫn: «Mã số 233 = Mã số 234 + Mã số 235»
- erp2: công thức ms_234+ms_235
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 233 = Mã số 234 + Mã số 235" của hướng dẫn.

**234** - Nguyên giá · PDF ký số: mẫu tr. 604, hướng dẫn tr. 703 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 215121 - Nguyên giá tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-234{215121}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**235** - Giá trị khấu hao lũy kế (*) · PDF ký số: mẫu tr. 604, hướng dẫn tr. 703 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 215122 - Giá trị khấu hao lũy kế tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-235{215122}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**236** 2. Súc vật nuôi lấy sản phẩm một lần dài hạn · PDF ký số: mẫu tr. 604, hướng dẫn tr. 704 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của Tài khoản 2152 - Súc vật nuôi lấy sản phẩm một lần tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-236{2152}
- Vì sao lệch trước khi sửa: Hướng dẫn: 2152 "thời gian dự kiến thu hoạch trên 12 tháng". Nhóm TT99-236 nhận toàn bộ 2152 trong khi mã 151 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem mã 151.

**237** 3. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn · PDF ký số: mẫu tr. 604, hướng dẫn tr. 704 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của Tài khoản 2153 - Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-237{2153}
- Vì sao lệch trước khi sửa: Hướng dẫn: 2153 "thời gian dự kiến thu hoạch trên 12 tháng". Nhóm TT99-237 nhận toàn bộ 2153.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem mã 152.

**238** 4. Dự phòng tổn thất tài sản sinh học dài hạn (*) · PDF ký số: mẫu tr. 604, hướng dẫn tr. 704 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2295 - Dự phòng tổn thất tài sản sinh học tại thời điểm kết thúc kỳ kế toán (chi tiết dự phòng cho các tài sản sinh học được trình bày trong chỉ tiêu Mã số 231, 236, 237) và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-238{trống}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. (2295 cho tài sản sinh học dài hạn).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**240** IV. Bất động sản đầu tư · PDF ký số: mẫu tr. 604, hướng dẫn tr. 704 · **khớp**

- Hướng dẫn: «Mã số 240 = Mã số 241 + Mã số 242.»
- erp2: công thức ms_241+ms_242
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 240 = Mã số 241 + Mã số 242" của hướng dẫn.

**241** - Nguyên giá · PDF ký số: mẫu tr. 604, hướng dẫn tr. 704 · **khớp**

- Hướng dẫn: «Số liệu để phản ánh vào chỉ tiêu này là số dư Nợ chi tiết của Tài khoản 217 - Bất động sản đầu tư tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-241{217}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**242** - Giá trị hao mòn luỹ kế (*) · PDF ký số: mẫu tr. 604, hướng dẫn tr. 705 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 2147 - Hao mòn bất động sản đầu tư tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-242{2147}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**250** V. Tài sản dở dang dài hạn · PDF ký số: mẫu tr. 604, hướng dẫn tr. 705 · **khớp**

- Hướng dẫn: «Mã số 250 = Mã số 251 + Mã số 252.»
- erp2: công thức ms_251+ms_252
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 250 = Mã số 251 + Mã số 252" của hướng dẫn.

**251** 1. Chi phí sản xuất, kinh doanh dở dang dài hạn · PDF ký số: mẫu tr. 604, hướng dẫn tr. 705 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của Tài khoản 154 - Chi phí sản xuất, kinh doanh dở dang sau khi trừ số dư Có chi tiết của Tài khoản 2294 - Dự phòng giảm giá hàng tồn kho (dự phòng giảm giá của chi phí sản xuất, kinh doanh dở dang dài hạn) tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-251{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: 154 "sau khi trừ số dư Có 2294 (dự phòng cho chi phí dở dang dài hạn)", thời gian sản xuất trên 12 tháng. Nhóm TT99-251 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thuộc tính kỳ hạn dự kiến trên tài khoản chi tiết 154 (dạng lịch hoặc bản chất ghi rõ khi mở); dự phòng 2294 theo tài khoản được dự phòng.

**252** 2. Chi phí xây dựng cơ bản dở dang · PDF ký số: mẫu tr. 604, hướng dẫn tr. 705-706 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 241 - Xây dựng cơ bản dở dang tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-252{2411, 2412, 2413, 2414}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**260** VI. Đầu tư tài chính dài hạn · PDF ký số: mẫu tr. 604, hướng dẫn tr. 706 · **khớp**

- Hướng dẫn: «Mã số 260 = Mã số 261 + Mã số 262 + Mã số 263 + Mã số 264 + Mã số 265 + Mã số 266.»
- erp2: công thức ms_261+ms_262+ms_263+ms_264+ms_265+ms_266
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 260 = Mã số 261 + Mã số 262 + Mã số 263 + Mã số 264 + Mã số 265 + Mã số 266" của hướng dẫn.

**261** 1. Đầu tư vào công ty con · PDF ký số: mẫu tr. 604, hướng dẫn tr. 706 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 221 - Đầu tư vào công ty con tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-261{221}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**262** 2. Đầu tư vào công ty liên doanh, liên kết · PDF ký số: mẫu tr. 604, hướng dẫn tr. 706 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là tổng số dư Nợ của Tài khoản 222 - Đầu tư vào công ty liên doanh, liên kết tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-262{222}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**263** 3. Đầu tư góp vốn vào đơn vị khác · PDF ký số: mẫu tr. 604, hướng dẫn tr. 706 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để trình bày vào chỉ tiêu này là số dư Nợ chi tiết của Tài khoản 2281 - Đầu tư góp vốn vào đơn vị khác tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-263{2281}
- Vì sao lệch trước khi sửa: Hướng dẫn: 2281 BCC "kỳ hạn còn lại trên 12 tháng". Nhóm TT99-263 đang nhận toàn bộ 2281 trong khi mã 125 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**264** 4. Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn (*) · PDF ký số: mẫu tr. 604, hướng dẫn tr. 707 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2292 - Dự phòng tổn thất đầu tư vào đơn vị khác tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-264{2292}
- Vì sao lệch trước khi sửa: Hướng dẫn: 2292 chi tiết dự phòng đầu tư vào đơn vị khác dài hạn. Nhóm TT99-264 nhận toàn bộ 2292, còn mã 124, 126, 266 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**265** 5. Đầu tư nắm giữ đến ngày đáo hạn dài hạn · PDF ký số: mẫu tr. 604, hướng dẫn tr. 707 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các Tài khoản 1281 - Tiền gửi có kỳ hạn, Tài khoản 1282 - Trái phiếu, Tài khoản 1283 - Cho vay, Tài khoản 1288 - Các khoản đầu tư khác nắm giữ đến ngày đáo hạn.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-265{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (1281, 1282, 1283, 1288 "kỳ hạn còn lại trên 12 tháng").
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**266** 6. Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn (*) · PDF ký số: mẫu tr. 604, hướng dẫn tr. 707 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 2292 - Dự phòng tổn thất đầu tư vào đơn vị khác (dự phòng cho các khoản đầu tư nắm giữ đến ngày đáo hạn dài hạn) tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-266{trống}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. (2292 dự phòng đầu tư nắm giữ dài hạn).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**270** VII. Tài sản dài hạn khác · PDF ký số: mẫu tr. 605, hướng dẫn tr. 707 · **khớp**

- Hướng dẫn: «Mã số 270 = Mã số 271 + Mã số 272 + Mã số 273+ Mã số 274.»
- erp2: công thức ms_271+ms_272+ms_273+ms_274
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 270 = Mã số 271 + Mã số 272 + Mã số 273+ Mã số 274" của hướng dẫn.

**271** 1. Chi phí chờ phân bổ dài hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 707-708 · **khớp** (đã sửa, nhóm 3: kỳ hạn gốc trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu “Chi phí chờ phân bổ dài hạn” là số dư Nợ chi tiết của Tài khoản 242 - Chi phí chờ phân bổ tại thời điểm kết thúc kỳ kế toán. Doanh nghiệp không tái phân loại chi phí chờ phân bổ dài hạn thành chi phí chờ phân bổ ngắn hạn.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-271{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: "thời gian dự kiến phân bổ trên 12 tháng ... kể từ thời điểm phát sinh chi phí chờ phân bổ" (kỳ hạn gốc). Nhóm trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem mã 161.

**272** 2. Tài sản thuế thu nhập hoãn lại · PDF ký số: mẫu tr. 605, hướng dẫn tr. 708 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào số dư Nợ của Tài khoản 243 - Tài sản thuế thu nhập hoãn lại tại thời điểm kết thúc kỳ kế toán. Nếu các khoản chênh lệch tạm thời chịu thuế và chênh lệch tạm thời được khấu trừ liên quan đến cùng một đối tượng nộp thuế và được quyết toán với cùng một cơ quan thuế thì thuế hoãn lại phải trả được bù trừ với tài sản thuế hoãn lại. Trường hợp này, chỉ tiêu “Tài sản thuế thu nhập hoãn lại” phản ánh số chênh lệch giữa tài sản thuế thu nhập hoãn lại lớn hơn thuế thu nhập hoãn lại phải trả.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-272{243}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**273** 3. Thiết bị, vật tư, phụ tùng thay thế dài hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 708 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào số dư Nợ chi tiết Tài khoản 153 - Công cụ dụng cụ (chi tiết số phụ tùng, thiết bị thay thế dự trữ dài hạn) sau khi trừ đi số dư Có chi tiết của Tài khoản 2294 - Dự phòng giảm giá hàng tồn kho (dự phòng giảm giá của thiết bị, vật tư, phụ tùng thay thế dài hạn) tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-273{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: 153 chi tiết phụ tùng dự trữ "trên 12 tháng" sau khi trừ dự phòng 2294. Nhóm trống, nên 153 dài hạn đang nằm trong mã 141 (xem mã 141).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thuộc tính kỳ hạn dự trữ của tài khoản chi tiết 153; dự phòng 2294 theo tài khoản được dự phòng.

**274** 4. Tài sản dài hạn khác · PDF ký số: mẫu tr. 605, hướng dẫn tr. 708-709 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào số dư Nợ chi tiết Tài khoản 2288 - Đầu tư khác và các khoản tiền và tương đương tiền doanh nghiệp bị hạn chế sử dụng trong dài hạn tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT99-274{2288}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**280** TỔNG CỘNG TÀI SẢN (280 = 100 + 200) · PDF ký số: mẫu tr. 605, hướng dẫn tr. 709 · **khớp**

- Hướng dẫn: «Mã số 280 = Mã số 100 + Mã số 200.»
- erp2: công thức ms_100+ms_200
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 280 = Mã số 100 + Mã số 200" của hướng dẫn.

**300** C – NỢ PHẢI TRẢ · PDF ký số: mẫu tr. 605, hướng dẫn tr. 709 · **khớp**

- Hướng dẫn: «Mã số 300 = Mã số 310 + Mã số 330.»
- erp2: công thức ms_310+ms_330
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 300 = Mã số 310 + Mã số 330" của hướng dẫn.

**310** I. Nợ ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 709 · **khớp**

- Hướng dẫn: «Mã số 310 = Mã số 311 + Mã số 312 + Mã số 313 + Mã số 314 + Mã số 315 + Mã số 316 + Mã số 317 + Mã số 318 + Mã số 319 + Mã số 320 + Mã số 321 + Mã số 322 + Mã số 323 + Mã số 324 + Mã số 325.»
- erp2: công thức ms_311+ms_312+ms_313+ms_314+ms_315+ms_316+ms_317+ms_318+ms_319+ms_320+ms_321+ms_322+ms_323+ms_324+ms_325
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 310 = Mã số 311 + Mã số 312 + Mã số 313 + Mã số 314 + Mã số 315 + Mã số 316 + Mã số 317 + Mã số 318 + Mã số 319 + Mã số 320 + Mã số 321 + Mã số 322 + Mã số 323 + Mã số 324 + Mã số 325" của hướng dẫn.

**311** 1. Phải trả người bán ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 709-710 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 331 - Phải trả cho người bán mở chi tiết cho từng người bán.»
- erp2: tt99.partyBalance: nhóm TT99-311{331}; side="credit"; term="short"
- Vì sao lệch trước khi sửa: Hướng dẫn: số dư Có chi tiết 331 mở theo từng người bán, kỳ hạn thanh toán còn lại không quá 12 tháng. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn nhiều kỳ trả bị coi như đến hạn ở kỳ sớm nhất; không có ngày đến hạn thì tính ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo từng dòng sổ cái có due_date (gl_entries.due_date) hoặc theo lịch trả của hoá đơn, không gom MIN theo chứng từ; kỳ hạn còn lại tính từ ngày báo cáo.

**312** 2. Người mua trả tiền trước ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 710 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 131 - Phải thu của khách hàng mở chi tiết cho từng khách hàng.»
- erp2: tt99.partyBalance: nhóm TT99-131{131}; side="credit"; term="short"
- Vì sao lệch trước khi sửa: Hướng dẫn: số dư Có chi tiết 131 (người mua trả tiền trước), thời hạn giao hàng ngắn hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh toán ứng trước hiện không có ngày giao nhận, nên không có dữ liệu để tách.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm ngày dự kiến giao nhận / cung cấp trên chứng từ ứng trước (hoặc trên tài khoản chi tiết) và tách theo kỳ hạn còn lại; thiếu thì ngắn hạn, kèm cảnh báo.

**313** 3. Phải trả cổ tức, lợi nhuận · PDF ký số: mẫu tr. 605, hướng dẫn tr. 710 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 332 - Phải trả cổ tức, lợi nhuận tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-313{332}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**314** 4. Thuế và các khoản phải nộp Nhà nước ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 710 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 333 - Thuế và các khoản phải nộp nhà nước tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-314{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 333 "phải nộp trong thời hạn không quá 12 tháng" (mã 314) và dài hạn (mã 333). Nhóm của mã 333 trống nên toàn bộ 333 vào mã 314.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thuộc tính kỳ hạn nộp (ngày đến hạn / lịch) trên tài khoản chi tiết 333 (ví dụ thuế hoãn nộp theo quyết định).

**315** 5. Phải trả người lao động · PDF ký số: mẫu tr. 605, hướng dẫn tr. 710 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 334 - Phải trả người lao động tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-315{334}; side="credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có khớp "số dư Có".

**316** 6. Chi phí phải trả ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 710-711 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 335 - Chi phí phải trả tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-316{335[C]}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 335 "sẽ phải thanh toán với kỳ hạn không quá 12 tháng" (mã 316) và "sau 12 tháng" (mã 334). Nhóm mã 334 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**317** 7. Phải trả nội bộ ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 711 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của các Tài khoản 3362 - Phải trả nội bộ về chênh lệch tỷ giá, Tài khoản 3363 - Phải trả nội bộ về chi phí đi vay đủ điều kiện được vốn hóa, Tài khoản 3368 - Phải trả nội bộ khác tại thời điểm kết thúc kỳ kế toán. Khi lập Báo cáo tình hình tài chính tổng hợp của doanh nghiệp, chỉ tiêu này được bù trừ với chỉ tiêu “Phải thu nội bộ ngắn hạn” trên Báo cáo tình hình tài chính của các đơn vị trực thuộc.»
- erp2: tt99.balanceBySide: nhóm TT99-317{3362[C], 3363[C], 3368[C]}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (3362, 3363, 3368 "kỳ hạn thanh toán còn lại không quá 12 tháng"; mã 336 trống).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**318** 8. Phải trả theo tiến độ hợp đồng xây dựng ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 711 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 337 - Thanh toán theo tiến độ hợp đồng xây dựng tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-318{337}; side="credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có khớp "số dư Có".

**319** 9. Doanh thu chờ phân bổ ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 711 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 3387 - Doanh thu chờ phân bổ tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-319{3387}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 3387 "thời gian dự kiến phân bổ không quá 12 tháng". Nhóm mã 337 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): dự kiến phân bổ trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**320** 10. Phải trả ngắn hạn khác · PDF ký số: mẫu tr. 605, hướng dẫn tr. 711-712 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của các tài khoản: Tài khoản 338 - Phải trả, phải nộp khác, Tài khoản 138 - Phải thu khác, Tài khoản 344 - Nhận ký quỹ, ký cược tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-320{3381, 3382, 3383, 3384, 3386, 3388, 344}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: số dư Có chi tiết 338, 138 và 344. (1) Thiếu 138: dư Có của 1388 phải vào dòng này, nhóm TT99-320 không có 138. (2) Tách theo kỳ hạn: mã 338 (dài hạn) trống nên toàn bộ 338 và 344 vào mã 320.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm 138 (dư Có) vào nhóm; tách ngắn/dài theo kỳ hạn còn lại; 344 dư Nợ không vào mã 135.

**321** 11. Vay và nợ thuê tài chính ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 712 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 341 - Vay và nợ thuê tài chính và Tài khoản 343 - Trái phiếu phát hành tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-321{3411, 3412[C], 3431[C]}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 341 và 343 "kỳ hạn thanh toán còn lại không quá 12 tháng". Nhóm mã 339 trống nên toàn bộ vay vào mã 321. Vay dài hạn đến hạn trả trong 12 tháng phải sang dòng ngắn hạn theo thời gian: erp2 không làm được vì không có lịch.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tài khoản chi tiết vay có ngày đáo hạn và lịch trả gốc: phần gốc đến hạn trong 12 tháng vào mã 321, còn lại mã 339.

**322** 12. Dự phòng phải trả ngắn hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 712 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 352 - Dự phòng phải trả tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-322{3521[C], 3522[C], 3523[C], 3525[C]}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 352 "dự kiến thời gian sẽ phát sinh không quá 12 tháng" (mã 322) và trên 12 tháng (mã 343). Nhóm mã 343 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Ngày dự kiến sử dụng dự phòng trên tài khoản chi tiết 352.

**323** 13. Quỹ khen thưởng, phúc lợi · PDF ký số: mẫu tr. 605, hướng dẫn tr. 712 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 353 - Quỹ khen thưởng, phúc lợi tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-323{3531, 3532, 3533, 3534}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**324** 14. Quỹ bình ổn giá · PDF ký số: mẫu tr. 605, hướng dẫn tr. 712-713 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 357 - Quỹ bình ổn giá tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-324{357}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**325** 15. Giao dịch mua bán lại trái phiếu Chính phủ · PDF ký số: mẫu tr. 605, hướng dẫn tr. 713 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 171 - Giao dịch mua bán lại trái phiếu Chính phủ tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-164{171}; side="credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có khớp "số dư Có".

**330** II. Nợ dài hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 713 · **khớp**

- Hướng dẫn: «Mã số 330 = Mã số 331 + Mã số 332 + Mã số 333 + Mã số 334 + Mã số 335 + Mã số 336 + Mã số 337 + Mã số 338 + Mã số 339 + Mã số 340 + Mã số 341 + Mã số 342 + Mã số 343 + Mã số 344.»
- erp2: công thức ms_331+ms_332+ms_333+ms_334+ms_335+ms_336+ms_337+ms_338+ms_339+ms_340+ms_341+ms_342+ms_343+ms_344
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 330 = Mã số 331 + Mã số 332 + Mã số 333 + Mã số 334 + Mã số 335 + Mã số 336 + Mã số 337 + Mã số 338 + Mã số 339 + Mã số 340 + Mã số 341 + Mã số 342 + Mã số 343 + Mã số 344" của hướng dẫn.

**331** 1. Phải trả người bán dài hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 713 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 331 - Phải trả cho người bán, mở chi tiết cho từng người bán.»
- erp2: tt99.partyBalance: nhóm TT99-311{331}; side="credit"; term="long"
- Vì sao lệch trước khi sửa: Hướng dẫn: số dư Có chi tiết 331 mở theo từng người bán, kỳ hạn còn lại trên 12 tháng. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn nhiều kỳ trả bị coi như đến hạn ở kỳ sớm nhất; không có ngày đến hạn thì tính ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo từng dòng sổ cái có due_date (gl_entries.due_date) hoặc theo lịch trả của hoá đơn, không gom MIN theo chứng từ; kỳ hạn còn lại tính từ ngày báo cáo.

**332** 2. Người mua trả tiền trước dài hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 713-714 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 131 - Phải thu của khách hàng mở chi tiết cho từng khách hàng.»
- erp2: tt99.partyBalance: nhóm TT99-131{131}; side="credit"; term="long"
- Vì sao lệch trước khi sửa: Hướng dẫn: số dư Có chi tiết 131 (người mua trả tiền trước dài hạn). Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh toán ứng trước hiện không có ngày giao nhận, nên không có dữ liệu để tách.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm ngày dự kiến giao nhận / cung cấp trên chứng từ ứng trước (hoặc trên tài khoản chi tiết) và tách theo kỳ hạn còn lại; thiếu thì ngắn hạn, kèm cảnh báo.

**333** 3. Thuế và các khoản phải nộp Nhà nước dài hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 714 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 333 - Thuế và các khoản phải nộp nhà nước tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-333{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 333 "phải nộp sau 12 tháng". Nhóm trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem mã 314.

**334** 4. Chi phí phải trả dài hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 714 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 335 - Chi phí phải trả tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-334{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 335 "sẽ phải thanh toán sau 12 tháng" (ví dụ lãi vay phải trả). Nhóm trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**335** 5. Phải trả nội bộ về vốn kinh doanh · PDF ký số: mẫu tr. 605, hướng dẫn tr. 714 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào chi tiết số dư Có Tài khoản 3361 - Phải trả nội bộ về vốn kinh doanh tại thời điểm kết thúc kỳ kế toán. Khi lập Báo cáo tình hình tài chính tổng hợp toàn doanh nghiệp, chỉ tiêu này được đơn vị cấp trên bù trừ với chỉ tiêu “Vốn kinh doanh ở đơn vị trực thuộc” trên Báo cáo tình hình tài chính của đơn vị cấp trên.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-335{3361}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**336** 6. Phải trả nội bộ dài hạn · PDF ký số: mẫu tr. 605, hướng dẫn tr. 715 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của các Tài khoản 3362 - Phải trả nội bộ về chênh lệch tỷ giá, Tài khoản 3363 - Phải trả nội bộ về chi phí đi vay đủ điều kiện được vốn hóa, Tài khoản 3368 - Phải trả nội bộ khác tại thời điểm kết thúc kỳ kế toán. Nếu có đơn vị trực thuộc thì Báo cáo tài chính của doanh nghiệp phải tổng hợp cả số liệu của trụ sở chính và các đơn vị trực thuộc, khi đó chỉ tiêu này được bù trừ với chỉ tiêu “Phải thu nội bộ dài hạn” trên Báo cáo tình hình tài chính của các đơn vị trực thuộc.»
- erp2: tt99.balanceBySide: nhóm TT99-336{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (3362, 3363, 3368 "kỳ hạn thanh toán còn lại trên 12 tháng").
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**337** 7. Doanh thu chờ phân bổ dài hạn · PDF ký số: mẫu tr. 606, hướng dẫn tr. 715 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 3387 - Doanh thu chờ phân bổ tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-337{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 3387 "thời gian phân bổ dự kiến trên 12 tháng". Nhóm trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem mã 319.

**338** 8. Phải trả dài hạn khác · PDF ký số: mẫu tr. 606, hướng dẫn tr. 715 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của các Tài khoản 338 – Phải trả, phải nộp khác, Tài khoản 344 - Nhận ký quỹ, ký cược tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-338{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (338, 344 "kỳ hạn thanh toán còn lại trên 12 tháng").
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**339** 9. Vay và nợ thuê tài chính dài hạn · PDF ký số: mẫu tr. 606, hướng dẫn tr. 715-716 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có các Tài khoản 341 - Vay và nợ thuê tài chính và Tài khoản 3431 - Trái phiếu thường tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-339{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (341, 3431 "kỳ hạn thanh toán còn lại trên 12 tháng").
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem mã 321.

**340** 10. Trái phiếu chuyển đổi · PDF ký số: mẫu tr. 606, hướng dẫn tr. 716 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 3432 - Trái phiếu chuyển đổi tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-340{3432}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**341** 11. Cổ phiếu ưu đãi · PDF ký số: mẫu tr. 606, hướng dẫn tr. 716 · **khớp** (đã sửa, nhóm 4: cờ theo bản chất trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết TK 41112 - Cổ phiếu ưu đãi tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-341{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: 41112 Cổ phiếu ưu đãi phân loại là nợ phải trả. 41112 là tài khoản vốn chủ sở hữu (mã 411b lấy chính nó); không có phân loại nợ/vốn cho từng tài khoản chi tiết 41112 nên nhóm TT99-341 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thuộc tính "phân loại nợ phải trả" trên tài khoản chi tiết 41112; mặc định vốn chủ sở hữu để B01 cân; có cờ thì chuyển từ mã 411b sang mã 341.

**342** 12. Thuế thu nhập hoãn lại phải trả · PDF ký số: mẫu tr. 606, hướng dẫn tr. 716 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có Tài khoản 347 - Thuế thu nhập hoãn lại phải trả tại thời điểm kết thúc kỳ kế toán. Nếu các khoản chênh lệch tạm thời chịu thuế và chênh lệch tạm thời được khấu trừ liên quan đến cùng một đối tượng nộp thuế và được quyết toán với cùng một cơ quan thuế thì thuế thu nhập hoãn lại phải trả được bù trừ với tài sản thuế hoãn lại. Trường hợp này chỉ tiêu “Thuế thu nhập hoãn lại phải trả” phản ánh số chênh lệch giữa thuế thu nhập hoãn lại phải trả lớn hơn tài sản thuế hoãn lại tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-342{347}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**343** 13. Dự phòng phải trả dài hạn · PDF ký số: mẫu tr. 606, hướng dẫn tr. 716 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của Tài khoản 352 - Dự phòng phải trả tại thời điểm kết thúc kỳ kế toán.»
- erp2: tt99.balanceBySide: nhóm TT99-343{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 352 "trên 12 tháng". Nhóm trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem mã 322.

**344** 14. Quỹ phát triển khoa học và công nghệ · PDF ký số: mẫu tr. 606, hướng dẫn tr. 716-717 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 356 - Quỹ phát triển khoa học và công nghệ.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-344{3561, 3562}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**400** D - VỐN CHỦ SỞ HỮU · PDF ký số: mẫu tr. 606, hướng dẫn tr. 717 · **khớp**

- Hướng dẫn: «Mã số 400 = Mã số 411 + Mã số 412 + Mã số 413 + Mã số 414 + Mã số 415 + Mã số 416 + Mã số 417 + Mã số 418 + Mã số 419 + Mã số 420»
- erp2: công thức ms_411+ms_412+ms_413+ms_414+ms_415+ms_416+ms_417+ms_418+ms_419+ms_420
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 400 = Mã số 411 + Mã số 412 + Mã số 413 + Mã số 414 + Mã số 415 + Mã số 416 + Mã số 417 + Mã số 418 + Mã số 419 + Mã số 420" của hướng dẫn.

**411** 1. Vốn góp của chủ sở hữu · PDF ký số: mẫu tr. 606, hướng dẫn tr. 717 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 4111 - Vốn góp của chủ sở hữu. Đối với công ty cổ phần, Mã số 411 = Mã số 411a + Mã số 411b. Đối với các loại hình doanh nghiệp khác, doanh nghiệp chỉ trình bày vốn góp của chủ sở hữu vào chỉ tiêu 411 mà không phải trình bày chi tiết theo 02 chỉ tiêu 411a và 411b.»
- erp2: công thức ms_411a+ms_411b
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 411 = Mã số 411a + Mã số 411b" của hướng dẫn.

**411a** - Cổ phiếu phổ thông có quyền biểu quyết · PDF ký số: mẫu tr. 606, hướng dẫn tr. 717 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có Tài khoản 41111 - Cổ phiếu phổ thông có quyền biểu quyết.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-411a{41111}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**411b** - Cổ phiếu ưu đãi · PDF ký số: mẫu tr. 606, hướng dẫn tr. 717 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết Tài khoản 41112 - Cổ phiếu ưu đãi tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-411b{41112}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**412** 2. Thặng dư vốn · PDF ký số: mẫu tr. 606, hướng dẫn tr. 717-718 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 4112 - Thặng dư vốn tại thời điểm kết thúc kỳ kế toán. Nếu Tài khoản 4112 có số dư Nợ thì chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-412{4112}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**413** 3. Quyền chọn chuyển đổi trái phiếu · PDF ký số: mẫu tr. 606, hướng dẫn tr. 718 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của Tài khoản 4113 - Quyền chọn chuyển đổi trái phiếu tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-413{4113}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**414** 4. Vốn khác của chủ sở hữu · PDF ký số: mẫu tr. 606, hướng dẫn tr. 718 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 4118 - Vốn khác tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-414{4118}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**415** 5. Cổ phiếu mua lại của chính mình (*) · PDF ký số: mẫu tr. 606, hướng dẫn tr. 718 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của Tài khoản 419 - Cổ phiếu mua lại của chính mình tại thời điểm kết thúc kỳ kế toán và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-415{419}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Nợ".

**416** 6. Chênh lệch đánh giá lại tài sản · PDF ký số: mẫu tr. 606, hướng dẫn tr. 718 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 412 - Chênh lệch đánh giá lại tài sản tại thời điểm kết thúc kỳ kế toán. Trường hợp Tài khoản 412 - Chênh lệch đánh giá lại tài sản có số dư Nợ thì chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-416{412}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**417** 7. Chênh lệch tỷ giá hối đoái · PDF ký số: mẫu tr. 606, hướng dẫn tr. 718-719 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 413 - Chênh lệch tỷ giá hối đoái tại thời điểm kết thúc kỳ kế toán. Trường hợp Tài khoản 413 - Chênh lệch tỷ giá hối đoái có số dư Nợ thì chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...). Trường hợp đơn vị sử dụng ngoại tệ làm đơn vị tiền tệ trong kế toán, chỉ tiêu này còn phản ánh khoản chênh lệch tỷ giá hối đoái do chuyển đổi Báo cáo tài chính lập bằng ngoại tệ sang Đồng Việt Nam.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-417{413}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**418** 8. Quỹ đầu tư phát triển · PDF ký số: mẫu tr. 606, hướng dẫn tr. 719 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 414 - Quỹ đầu tư phát triển tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-418{414}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**419** 9. Quỹ khác thuộc vốn chủ sở hữu · PDF ký số: mẫu tr. 606, hướng dẫn tr. 719 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 418 - Các quỹ khác thuộc vốn chủ sở hữu tại thời điểm kết thúc kỳ kế toán.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT99-419{418}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**420** 10. Lợi nhuận sau thuế chưa phân phối · PDF ký số: mẫu tr. 606, hướng dẫn tr. 719 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của Tài khoản 421 - Lợi nhuận sau thuế chưa phân phối tại thời điểm kết thúc kỳ kế toán. Trường hợp Tài khoản 421 - Lợi nhuận sau thuế chưa phân phối có số dư Nợ thì số liệu chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...). Mã số 420 = Mã số 420a + Mã số 420b.»
- erp2: công thức ms_420a+ms_420b
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 420 = Mã số 420a + Mã số 420b" của hướng dẫn.

**420a** - LNST chưa phân phối lũy kế đến cuối kỳ trước · PDF ký số: mẫu tr. 606, hướng dẫn tr. 719-720 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này trên Báo cáo tình hình tài chính quý là số dư Có của Tài khoản 4211 - Lợi nhuận sau thuế chưa phân phối lũy kế đến cuối năm trước cộng với số dư Có chi tiết của Tài khoản 4212 - Lợi nhuận sau thuế chưa phân phối năm nay, chi tiết số lợi nhuận lũy kế từ đầu năm đến đầu kỳ báo cáo. Trường hợp Tài khoản 4211 - Lợi nhuận sau thuế chưa phân phối lũy kế đến cuối năm trước, Tài khoản 4212 - Lợi nhuận sau thuế chưa phân phối năm nay có số dư Nợ thì số liệu chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...). Số liệu để ghi vào chỉ tiêu “Lợi nhuận sau thuế chưa phân phối đến cuối kỳ trước” trên Báo …»
- erp2: công thức h420a_ad+h420a_u
- Vì sao khớp: Hướng dẫn: dư Có 4211 cộng dư Có chi tiết 4212 lũy kế đến đầu kỳ, dư Nợ thì ghi số âm. erp2 = dư Có đảo dấu của nhóm TT99-420a (4211 và 4212 lũy kế) + lợi nhuận chưa kết chuyển của các năm trước (unclosedProfit, priorYears): dư Nợ ra số âm, đúng dấu; phần chưa kết chuyển chính là số "chưa phân phối" chưa vào 421.

**420b** - LNST chưa phân phối kỳ này · PDF ký số: mẫu tr. 606, hướng dẫn tr. 720 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu “Lợi nhuận sau thuế chưa phân phối kỳ này” trên Báo cáo tình hình tài chính quý là số dư Có của Tài khoản 4212 - Lợi nhuận sau thuế chưa phân phối năm nay, chi tiết số lợi nhuận phát sinh trong quý báo cáo. Trường hợp Tài khoản 4212 - Lợi nhuận sau thuế chưa phân phối năm nay có số dư Nợ thì số liệu chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...). Số liệu để ghi vào chỉ tiêu “Lợi nhuận sau thuế chưa phân phối kỳ này” trên Báo cáo tình hình tài chính năm là số dư Có của Tài khoản 4212 - Lợi nhuận sau thuế chưa phân phối năm nay. Trường hợp Tài khoản 4212 - Lợi nhuận sau thuế chưa phân phối …»
- erp2: công thức h420b_ad+h420b_u
- Vì sao khớp: Hướng dẫn: dư Có chi tiết 4212 phát sinh trong kỳ báo cáo, dư Nợ ghi số âm. erp2 = dư Có đảo dấu nhóm TT99-420b + lợi nhuận chưa kết chuyển của năm nay (unclosedProfit, currentYear).

**440** TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400) · PDF ký số: mẫu tr. 606, hướng dẫn tr. 720-721 · **khớp**

- Hướng dẫn: «Mã số 440 = Mã số 300 + Mã số 400. Chỉ tiêu “Tổng cộng Tài sản Mã số 280” = Chỉ tiêu “Tổng cộng Nguồn vốn Mã số 440”»
- erp2: công thức ms_300+ms_400
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 440 = Mã số 300 + Mã số 400" của hướng dẫn.

### TT99 · B02-DN

**01** 1. Doanh thu bán hàng và cung cấp dịch vụ · PDF ký số: mẫu tr. 610, hướng dẫn tr. 723-724 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh chi tiết bên Có của Tài khoản 511 - Doanh thu bán hàng và cung cấp dịch vụ trong kỳ báo cáo. Doanh thu bán hàng và cung cấp dịch vụ ghi vào chỉ tiêu này không bao gồm doanh thu thanh lý, nhượng bán BĐSĐT (kể cả BĐSĐT nắm giữ để cho thuê và BĐSĐT nắm giữ chờ tăng giá để bán). Khi doanh nghiệp lập Báo cáo kết quả hoạt động kinh doanh tổng hợp với các đơn vị trực thuộc, các khoản doanh thu bán hàng và cung cấp dịch vụ phát sinh từ các giao dịch nội bộ đều phải loại trừ. - Chỉ tiêu này không bao gồm các loại thuế gián thu, như thuế GTGT (kể cả thuế GTGT nộp theo phương pháp trực tiếp), thuế t …»
- erp2: tt99.plMovement: nhóm TT99-B02-01{511}; side="credit"; excludeCounter=["911","521"]
- Vì sao lệch trước khi sửa: Hướng dẫn loại doanh thu và giá vốn thanh lý, nhượng bán BĐSĐT ra khỏi dòng này và đưa phần chênh lệch vào mã 21. Nhóm TT99-B02-21 trống nên toàn bộ 511/632 (kể cả BĐSĐT) vào dòng này.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Gán nhóm TT99-B02-21 cho tài khoản chi tiết 511/632 thuộc BĐSĐT (tài khoản do công ty mở theo Điều 11 khoản 2) và loại nhóm đó khỏi mã 01 và mã 11.

**02** 2. Các khoản giảm trừ doanh thu · PDF ký số: mẫu tr. 610, hướng dẫn tr. 724 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh bên Nợ của Tài khoản 511 - Doanh thu bán hàng và cung cấp dịch vụ đối ứng với số phát sinh bên Có của Tài khoản 521 - Các khoản giảm trừ doanh thu, chi tiết các khoản chiết khấu thương mại, giảm giá hàng bán, hàng bán bị trả lại trong kỳ báo cáo. Chỉ tiêu này không bao gồm khoản giảm trừ của doanh thu bán BĐSĐT (nếu có); các khoản thuế gián thu, phí mà doanh nghiệp không được hưởng phải nộp NSNN (được ghi giảm doanh thu trên sổ kế toán Tài khoản 511 - Doanh thu bán hàng và cung cấp dịch vụ) do các khoản này về bản chất là các khoản thu hộ Nhà nước, không nằm trong cơ cấu doanh thu và khôn …»
- erp2: tt99.plMovement: nhóm TT99-B02-02{521}; side="debit"; excludeCounter=["911","511"]
- Vì sao khớp: Hướng dẫn đọc bên Nợ 511 đối ứng bên Có 521. erp2 đọc phát sinh Nợ của chính tài khoản 521 (nhóm TT99-B02-02) và loại đối ứng 911 và 511. Số phát sinh Nợ 521 bằng số kết chuyển Nợ 511 / Có 521, nên hai cách cho cùng số.

**10** 3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 – 02) · PDF ký số: mẫu tr. 610, hướng dẫn tr. 724 · **khớp**

- Hướng dẫn: «Mã số 10 = Mã số 01 - Mã số 02.»
- erp2: công thức ms_01 - ms_02
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 10 = Mã số 01 - Mã số 02" của hướng dẫn.

**11** 4. Giá vốn hàng bán · PDF ký số: mẫu tr. 610, hướng dẫn tr. 724-725 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh chi tiết bên Có của Tài khoản 632 - Giá vốn hàng bán trong kỳ báo cáo đối ứng bên Nợ của Tài khoản 911 - Xác định kết quả kinh doanh. Giá vốn hàng bán ghi vào chỉ tiêu này không bao gồm giá trị còn lại và chi phí liên quan trực tiếp đến BĐSĐT thanh lý, nhượng bán (kể cả BĐSĐT nắm giữ để cho thuê và BĐSĐT nắm giữ chờ tăng giá để bán). Khi doanh nghiệp lập Báo cáo kết quả hoạt động kinh doanh tổng hợp với các đơn vị trực thuộc, các khoản giá vốn hàng bán phát sinh từ các giao dịch nội bộ đều phải loại trừ.»
- erp2: tt99.plMovement: nhóm TT99-B02-11{632}; side="debit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: giá vốn "không bao gồm giá trị còn lại và chi phí" của BĐSĐT thanh lý, nhượng bán (đưa vào mã 21). Nhóm TT99-B02-21 trống nên toàn bộ 511/632 (kể cả BĐSĐT) vào dòng này.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Gán nhóm TT99-B02-21 cho tài khoản chi tiết 511/632 thuộc BĐSĐT (tài khoản do công ty mở theo Điều 11 khoản 2) và loại nhóm đó khỏi mã 01 và mã 11.

**20** 5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11) · PDF ký số: mẫu tr. 610, hướng dẫn tr. 725 · **khớp**

- Hướng dẫn: «Mã số 20 = Mã số 10 - Mã số 11.»
- erp2: công thức ms_10 - ms_11
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 20 = Mã số 10 - Mã số 11" của hướng dẫn.

**21** 6. Lãi/lỗ của hoạt động bán, thanh lý bất động sản đầu tư · PDF ký số: mẫu tr. 610, hướng dẫn tr. 725-726 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào chi tiết số phát sinh bên Nợ của Tài khoản 511 - Doanh thu bán hàng và cung cấp dịch vụ đối ứng với bên Có của Tài khoản 911 - Xác định kết quả kinh doanh (nếu lãi) hoặc căn cứ vào chi tiết số phát sinh bên Có của Tài khoản 632 - Giá vốn hàng bán đối ứng với bên Có của Tài khoản 911 - Xác định kết quả kinh doanh (nếu lỗ) trong kỳ báo cáo.»
- erp2: tt99.plMovement: nhóm TT99-B02-21{trống}; side="net"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: chênh lệch giữa doanh thu thanh lý BĐSĐT với giá trị còn lại và chi phí (chi tiết 511, 632, 911). Nhóm TT99-B02-21 trống nên mã này luôn bằng 0.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Gán nhóm TT99-B02-21 cho tài khoản chi tiết 511/632 thuộc BĐSĐT (tài khoản do công ty mở theo Điều 11 khoản 2) và loại nhóm đó khỏi mã 01 và mã 11.

**22** 7. Doanh thu hoạt động tài chính · PDF ký số: mẫu tr. 610, hướng dẫn tr. 726 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh bên Nợ của Tài khoản 515 - Doanh thu hoạt động tài chính đối ứng với bên Có của Tài khoản 911 - Xác định kết quả kinh doanh trong kỳ báo cáo. Riêng trường hợp trong kỳ báo cáo, doanh nghiệp có tổng số lãi lớn hơn tổng số lỗ chênh lệch tỷ giá hối đoái do đánh giá lại khoản mục tiền tệ có gốc ngoại tệ cuối kỳ thì doanh nghiệp phải trình bày vào chỉ tiêu này số lãi thuần về chênh lệch tỷ giá hối đoái do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ cuối kỳ. Khi doanh nghiệp lập Báo cáo kết quả hoạt động kinh doanh tổng hợp với các đơn vị trực thuộc, các khoản doanh thu hoạt động tài chí …»
- erp2: tt99.plMovement: nhóm TT99-B02-22{515}; side="credit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: nếu lãi lớn hơn lỗ chênh lệch tỷ giá do đánh giá lại khoản mục tiền tệ cuối kỳ thì chỉ trình bày lãi thuần vào dòng này (lỗ thuần vào mã 23). erp2 cộng nguyên phát sinh 515 (kể cả lãi đánh giá lại), nên lãi và lỗ đánh giá lại cùng hiện ở hai dòng thay vì chỉ phần thuần.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dòng 22 = 515 (không kể đánh giá lại) + lãi thuần đánh giá lại khi tổng lãi lớn hơn tổng lỗ; dòng 23 = 635 (không kể đánh giá lại) + lỗ thuần khi tổng lỗ lớn hơn tổng lãi, dùng nguồn fxRevaluation (đã có cho B03 mã 04) với tham số excludeRevaluation ở hai nhóm. Cuối kỳ chỉ một trong hai dòng nhận phần đánh giá lại.

**23** 8. Chi phí tài chính · PDF ký số: mẫu tr. 610, hướng dẫn tr. 726 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh bên Có của Tài khoản 635 - Chi phí tài chính đối ứng với bên Nợ của Tài khoản 911 - Xác định kết quả kinh doanh trong kỳ báo cáo. Riêng trường hợp trong kỳ báo cáo, doanh nghiệp có tổng số lỗ lớn hơn tổng số lãi chênh lệch tỷ giá hối đoái do đánh giá lại khoản mục tiền tệ có gốc ngoại tệ cuối kỳ thì doanh nghiệp phải trình bày vào chỉ tiêu này số lỗ thuần về chênh lệch tỷ giá hối đoái do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ cuối kỳ. Khi doanh nghiệp lập Báo cáo kết quả hoạt động kinh doanh tổng hợp với các đơn vị trực thuộc, các khoản chi phí tài chính phát sinh từ các giao …»
- erp2: công thức h23_a+h23_b
- Vì sao lệch trước khi sửa: Hướng dẫn: nếu lỗ lớn hơn lãi chênh lệch tỷ giá đánh giá lại thì chỉ trình bày lỗ thuần vào dòng này. erp2 cộng nguyên phát sinh 635, không bù lãi lỗ đánh giá lại.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dòng 22 = 515 (không kể đánh giá lại) + lãi thuần đánh giá lại khi tổng lãi lớn hơn tổng lỗ; dòng 23 = 635 (không kể đánh giá lại) + lỗ thuần khi tổng lỗ lớn hơn tổng lãi, dùng nguồn fxRevaluation (đã có cho B03 mã 04) với tham số excludeRevaluation ở hai nhóm. Cuối kỳ chỉ một trong hai dòng nhận phần đánh giá lại.

**24** - Trong đó: Chi phí đi vay · PDF ký số: mẫu tr. 610, hướng dẫn tr. 726-727 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào Sổ kế toán chi tiết Tài khoản 635 - Chi phí tài chính trong kỳ báo cáo.»
- erp2: tt99.plMovement: nhóm TT99-B02-24{trống}; side="debit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: "sổ kế toán chi tiết tài khoản 635 (chi tiết chi phí đi vay)". Nhóm TT99-B02-24 trống nên mã 24 luôn bằng 0, và các dòng B03 dùng nó (mã 06 gián tiếp) cũng bằng 0.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Gán nhóm TT99-B02-24 cho tài khoản chi tiết 635 chi phí đi vay (kể cả chi phí phát hành trái phiếu).

**25** 9. Chi phí bán hàng · PDF ký số: mẫu tr. 610, hướng dẫn tr. 727 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là tổng cộng số phát sinh bên Có của Tài khoản 641 - Chi phí bán hàng đối ứng với bên Nợ của Tài khoản 911 - Xác định kết quả kinh doanh trong kỳ báo cáo.»
- erp2: tt99.plMovement: nhóm TT99-B02-25{6411, 6412, 6413, 6414, 6415, 6417, 6418}; side="debit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn nêu phát sinh đối ứng với 911 (số kết chuyển cuối kỳ). erp2 đọc chính phát sinh thuần (Nợ trừ Có, hoặc Có trừ Nợ) của tài khoản trong nhóm và loại đối ứng 911 để không đếm bút toán kết chuyển. Số phát sinh thuần bằng số kết chuyển vào 911, kể cả trường hợp số âm của hướng dẫn (tài khoản có dư ngược chiều). Tập tài khoản trùng nhóm.

**26** 10. Chi phí quản lý doanh nghiệp · PDF ký số: mẫu tr. 610, hướng dẫn tr. 727 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là tổng cộng số phát sinh bên Có của Tài khoản 642 - Chi phí quản lý doanh nghiệp đối ứng với bên Nợ của Tài khoản 911 - Xác định kết quả kinh doanh trong kỳ báo cáo.»
- erp2: tt99.plMovement: nhóm TT99-B02-26{6421, 6422, 6423, 6424, 6425, 6426, 6427, 6428}; side="debit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn nêu phát sinh đối ứng với 911 (số kết chuyển cuối kỳ). erp2 đọc chính phát sinh thuần (Nợ trừ Có, hoặc Có trừ Nợ) của tài khoản trong nhóm và loại đối ứng 911 để không đếm bút toán kết chuyển. Số phát sinh thuần bằng số kết chuyển vào 911, kể cả trường hợp số âm của hướng dẫn (tài khoản có dư ngược chiều). Tập tài khoản trùng nhóm.

**30** 11. Lợi nhuận thuần từ hoạt động kinh doanh {30 = 20 +21 + 22 - (23 + 25 + 26)} · PDF ký số: mẫu tr. 610, hướng dẫn tr. 727 · **khớp**

- Hướng dẫn: «Mã số 30 = Mã số 20 + Mã số 21 + Mã số 22 - (Mã số 23 + Mã số 25 + Mã số 26).»
- erp2: công thức ms_20 + ms_21 + ms_22 - (ms_23 + ms_25 + ms_26)
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 30 = Mã số 20 + Mã số 21 + Mã số 22 - (Mã số 23 + Mã số 25 + Mã số 26)" của hướng dẫn.

**31** 12. Thu nhập khác · PDF ký số: mẫu tr. 610, hướng dẫn tr. 727 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào tổng số phát sinh bên Nợ của Tài khoản 711 - Thu nhập khác đối ứng với bên Có của Tài khoản 911 - Xác định kết quả kinh doanh trong kỳ báo cáo. Riêng đối với giao dịch thanh lý, nhượng bán TSCĐ thì số liệu để ghi vào chỉ tiêu này là phần chênh lệch giữa khoản thu từ việc thanh lý, nhượng bán TSCĐ cao hơn giá trị còn lại của TSCĐ và chi phí thanh lý TSCĐ trong kỳ báo cáo. Khi doanh nghiệp lập Báo cáo kết quả hoạt động kinh doanh tổng hợp với các đơn vị trực thuộc, các khoản thu nhập khác phát sinh từ các giao dịch nội bộ đều phải loại trừ.»
- erp2: tt99.plMovement: nhóm TT99-B02-31{711}; side="credit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: giao dịch thanh lý, nhượng bán TSCĐ chỉ trình bày phần chênh lệch (dương ở dòng thu nhập khác, âm ở dòng chi phí khác). erp2 ghi bán TSCĐ tổng (Có 711 giá bán trừ thuế, Nợ 811 giá trị còn lại: asset-sale.ts), còn nguồn plMovement đọc nguyên 711/811, nên dòng này hiện cả hai vế.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Loại bút toán thanh lý khỏi 711/811 của dòng (đối ứng nhóm tài sản bán) và đưa chênh lệch qua nguồn disposalGainLoss (đã có cho B03 mã 05): dương vào dòng thu nhập khác, âm vào dòng chi phí khác.

**32** 13. Chi phí khác · PDF ký số: mẫu tr. 610, hướng dẫn tr. 728 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào tổng số phát sinh bên Có của Tài khoản 811 - Chi phí khác đối ứng với bên Nợ của Tài khoản 911 - Xác định kết quả kinh doanh trong kỳ báo cáo. Riêng đối với giao dịch thanh lý, nhượng bán TSCĐ thì số liệu để ghi vào chỉ tiêu này là phần chênh lệch giữa khoản thu từ việc thanh lý, nhượng bán TSCĐ nhỏ hơn giá trị còn lại của TSCĐ và chi phí thanh lý TSCĐ trong kỳ báo cáo. Khi doanh nghiệp lập Báo cáo kết quả hoạt động kinh doanh tổng hợp với các đơn trực thuộc, các khoản chi phí khác phát sinh từ các giao dịch nội bộ đều phải loại trừ.»
- erp2: tt99.plMovement: nhóm TT99-B02-32{811}; side="debit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: giao dịch thanh lý, nhượng bán TSCĐ chỉ trình bày phần chênh lệch (dương ở dòng thu nhập khác, âm ở dòng chi phí khác). erp2 ghi bán TSCĐ tổng (Có 711 giá bán trừ thuế, Nợ 811 giá trị còn lại: asset-sale.ts), còn nguồn plMovement đọc nguyên 711/811, nên dòng này hiện cả hai vế.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Loại bút toán thanh lý khỏi 711/811 của dòng (đối ứng nhóm tài sản bán) và đưa chênh lệch qua nguồn disposalGainLoss (đã có cho B03 mã 05): dương vào dòng thu nhập khác, âm vào dòng chi phí khác.

**40** 14. Lợi nhuận khác (40 = 31 - 32) · PDF ký số: mẫu tr. 610, hướng dẫn tr. 728 · **khớp**

- Hướng dẫn: «Mã số 40 = Mã số 31 - Mã số 32.»
- erp2: công thức ms_31 - ms_32
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 40 = Mã số 31 - Mã số 32" của hướng dẫn.

**50** 15. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40) · PDF ký số: mẫu tr. 610, hướng dẫn tr. 728 · **khớp**

- Hướng dẫn: «Mã số 50 = Mã số 30 + Mã số 40.»
- erp2: công thức ms_30 + ms_40
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 50 = Mã số 30 + Mã số 40" của hướng dẫn.

**51** 16. Chi phí thuế TNDN hiện hành · PDF ký số: mẫu tr. 610, hướng dẫn tr. 728-729 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào tổng số phát sinh bên Có của Tài khoản 8211 - Chi phí thuế thu nhập doanh nghiệp hiện hành đối ứng với bên Nợ của Tài khoản 911 - Xác định kết quả kinh doanh hoặc căn cứ vào số phát sinh bên Nợ của Tài khoản 8211 - Chi phí thuế thu nhập doanh nghiệp hiện hành đối ứng với bên Có của Tài khoản 911 - Xác định kết quả kinh doanh trong kỳ báo cáo (trường hợp này số liệu được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...)).»
- erp2: tt99.plMovement: nhóm TT99-B02-51{82111, 82112}; side="debit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn nêu phát sinh đối ứng với 911 (số kết chuyển cuối kỳ). erp2 đọc chính phát sinh thuần (Nợ trừ Có, hoặc Có trừ Nợ) của tài khoản trong nhóm và loại đối ứng 911 để không đếm bút toán kết chuyển. Số phát sinh thuần bằng số kết chuyển vào 911, kể cả trường hợp số âm của hướng dẫn (tài khoản có dư ngược chiều). Tập tài khoản trùng nhóm.

**52** 17. Chi phí thuế TNDN hoãn lại · PDF ký số: mẫu tr. 610, hướng dẫn tr. 729 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào tổng số phát sinh bên Có của Tài khoản 8212 - Chi phí thuế thu nhập doanh nghiệp hoãn lại đối ứng với bên Nợ của Tài khoản 911 - Xác định kết quả kinh doanh hoặc căn cứ vào số phát sinh bên Nợ của Tài khoản 8212 - Chi phí thuế thu nhập doanh nghiệp hoãn lại đối ứng với bên Có của Tài khoản 911 - Xác định kết quả kinh doanh trong kỳ báo cáo (trường hợp này số liệu được ghi vào chỉ tiêu này bằng số âm dưới hình thức ghi trong ngoặc đơn (...)).»
- erp2: tt99.plMovement: nhóm TT99-B02-52{8212}; side="debit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn nêu phát sinh đối ứng với 911 (số kết chuyển cuối kỳ). erp2 đọc chính phát sinh thuần (Nợ trừ Có, hoặc Có trừ Nợ) của tài khoản trong nhóm và loại đối ứng 911 để không đếm bút toán kết chuyển. Số phát sinh thuần bằng số kết chuyển vào 911, kể cả trường hợp số âm của hướng dẫn (tài khoản có dư ngược chiều). Tập tài khoản trùng nhóm.

**60** 18. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 – 51 - 52) · PDF ký số: mẫu tr. 610, hướng dẫn tr. 729 · **khớp**

- Hướng dẫn: «Mã số 60 = Mã số 50 - (Mã số 51+ Mã số 52).»
- erp2: công thức ms_50 - ms_51 - ms_52
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 60 = Mã số 50 - (Mã số 51+ Mã số 52)" của hướng dẫn.

**70** 19. Lãi cơ bản trên cổ phiếu (*) · PDF ký số: mẫu tr. 610, hướng dẫn tr. 729-730 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «Chỉ tiêu này phản ánh lãi cơ bản trên cổ phiếu, chưa tính đến các công cụ được phát hành trong tương lai có khả năng pha loãng giá trị cổ phiếu. Chỉ tiêu này được trình bày trên Báo cáo tài chính của công ty cổ phần là doanh nghiệp độc lập. Đối với công ty mẹ là công ty cổ phần, chỉ tiêu này chỉ được trình bày trên Báo cáo tài chính hợp nhất, không trình bày trên Báo cáo tài chính riêng của công ty mẹ. Trường hợp Quỹ khen thưởng, phúc lợi được trích từ lợi nhuận sau thuế, lãi cơ bản trên cổ phiếu được xác định theo công thức sau: Lãi cơ bản trên cổ phiếu = (Lợi nhuận hoặc lỗ phân bổ cho cổ đông sở hữu cổ phiếu phổ thông - Số trích quỹ khen th …»
- erp2: công thức 0
- Vì sao lệch trước khi sửa: Hướng dẫn: lãi cơ bản trên cổ phiếu = lợi nhuận phân bổ cho cổ đông phổ thông chia cho số cổ phiếu phổ thông bình quân. Công thức erp2 là hằng 0.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính theo hướng dẫn: lợi nhuận sau thuế trừ quỹ khen thưởng, phúc lợi (mã 60 − trích quỹ) chia cho số cổ phiếu bình quân gia quyền của kỳ (số cổ phiếu từ 41111 và ngày phát hành). Chỉ hiện với công ty cổ phần.

**71** 20. Lãi suy giảm trên cổ phiếu (*) · PDF ký số: mẫu tr. 610, hướng dẫn tr. 730-731-732-733 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «3.21.1. Chỉ tiêu này phản ánh lãi suy giảm trên cổ phiếu, có tính đến sự tác động của các công cụ trong tương lai có thể được chuyển đổi thành cổ phiếu và pha loãng giá trị cổ phiếu. Chỉ tiêu này được trình bày trên Báo cáo tài chính của công ty cổ phần là doanh nghiệp độc lập. Đối với công ty mẹ là công ty cổ phần, chỉ tiêu này chỉ được trình bày trên Báo cáo tài chính hợp nhất, không trình bày trên Báo cáo tài chính riêng của công ty mẹ. 3.21.2. Lãi suy giảm trên cổ phiếu được xác định như sau: Lãi suy giảm trên cổ phiếu = (Lợi nhuận hoặc lỗ phân bổ cho cổ đông sở hữu cổ phiếu phổ thông - Số trích quỹ khen thưởng, phúc lợi) / (Số bình quân …»
- erp2: công thức 0
- Vì sao lệch trước khi sửa: Hướng dẫn: lãi suy giảm có tính các công cụ pha loãng (trái phiếu chuyển đổi, quyền chọn). Công thức erp2 là hằng 0.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính theo hướng dẫn mục 3.21.1 với số cổ phiếu phổ thông tiềm năng.

### TT99 · B03-DN gián tiếp

**01** 1. Lợi nhuận trước thuế · PDF ký số: mẫu tr. 613, hướng dẫn tr. 743 · **khớp**

- Hướng dẫn: «Chỉ tiêu này được lấy từ chỉ tiêu Tổng lợi nhuận kế toán trước thuế (Mã số 50) trên Báo cáo kết quả hoạt động kinh doanh của kỳ báo cáo. Nếu số liệu này là số âm (trường hợp lỗ) thì ghi trong ngoặc đơn (...).»
- erp2: tt99.profitBeforeTax:
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**02** - Khấu hao TSCĐ và BĐSĐT · PDF ký số: mẫu tr. 613, hướng dẫn tr. 743 · **khớp**

- Hướng dẫn: «Số liệu chỉ tiêu này được cộng (+) vào số liệu chỉ tiêu "Lợi nhuận trước thuế"."»
- erp2: tt99.accountMovement: nhóm TT99-223{2141} + TT99-226{2142} + TT99-229{2143} + TT99-242{2147} + TT99-235{215122}; side="credit"; excludeCounterAccounts=["241","353","356","252"]
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**03** - Các khoản dự phòng · PDF ký số: mẫu tr. 613, hướng dẫn tr. 743-744 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số chênh lệch giữa số dư đầu kỳ và số dư cuối kỳ của các khoản dự phòng tổn thất tài sản (dự phòng giảm giá chứng khoán kinh doanh, dự phòng tổn thất đầu tư vào đơn vị khác, dự phòng đầu tư nắm giữ đến ngày đáo hạn, dự phòng giảm giá hàng tồn kho, dự phòng nợ phải thu khó đòi, dự phòng tổn thất tài sản sinh học) và dự phòng phải trả trên Báo cáo tình hình tài chính. Số liệu chỉ tiêu này được cộng (+) vào số liệu chỉ tiêu "Lợi nhuận trước thuế" nếu tổng số dư cuối kỳ của các khoản dự phòng lớn hơn tổng số dư đầu kỳ hoặc được trừ vào số liệu chỉ tiêu "Lợi nhuận trước thuế" nếu tổng số dư cuối kỳ của các khoản dự phòng nhỏ hơ …»
- erp2: tt99.accountMovement: nhóm TT99-122{2291} + TT99-124{trống} + TT99-126{trống} + TT99-136{2293} + TT99-142{2294} + TT99-153{2295} + TT99-216{trống} + TT99-238{trống} + TT99-264{2292} + TT99-266{trống} + TT99-322{3521[C], 3522[C], 3523[C], 3525[C]} + TT99-343{trống}; side="credit_minus_debit"
- Vì sao khớp: Hướng dẫn không nêu số hiệu: cộng chênh lệch số dư các khoản dự phòng. erp2 cộng chuyển động Có trừ Nợ của mọi tài khoản dự phòng (2291, 2292, 2293, 2294, 2295, 352x). Các nhóm dự phòng trống (124, 126, 216, 238, 266, 343) chỉ rỗng vì tài khoản nằm ở nhóm anh em (264, 136, 142, 153, 322), tổng không đổi.

**04** - Lãi, lỗ chênh lệch tỷ giá hối đoái do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ · PDF ký số: mẫu tr. 613, hướng dẫn tr. 744 · **khớp**

- Hướng dẫn: «được lập căn cứ vào chênh lệch số phát sinh Có hoặc phát sinh Nợ Tài khoản 911 - Xác định kết quả kinh doanh đối chiếu sổ kế toán Tài khoản 515 - Doanh thu hoạt động tài chính (nếu lãi do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ) hoặc Tài khoản 635 - Chi phí tài chính (nếu lỗ do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ). Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu "Lợi nhuận trước thuế" (nếu có lãi chênh lệch tỷ giá hối đoái) hoặc được cộng (+) vào chỉ tiêu "Lợi nhuận trước thuế" (nếu có lỗ chênh lệch tỷ giá hối đoái).»
- erp2: tt99.fxRevaluation (đảo dấu): scope="nonCash"; kind="net"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**05** - Lãi, lỗ từ hoạt động đầu tư, tài chính · PDF ký số: mẫu tr. 613, hướng dẫn tr. 744-745 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «căn cứ vào tổng số lãi, lỗ phát sinh trong kỳ đã được phản ánh vào lợi nhuận trước thuế nhưng được phân loại là luồng tiền từ hoạt động đầu tư, tài chính, bao gồm: + Lãi, lỗ từ việc thanh lý, nhượng bán TSCĐ, BĐSĐT; + Lãi, lỗ từ việc đánh giá lại tài sản phi tiền tệ mang đi góp vốn, đầu tư vào đơn vị khác; + Lãi/lỗ chênh lệch tỷ giá phát sinh khi thanh toán của hoạt động đầu tư, tài chính; + Lãi, lỗ từ việc bán, thu hồi các khoản đầu tư tài chính (không bao gồm lãi, lỗ mua bán chứng khoán kinh doanh), như: Các khoản đầu tư vào công ty con, liên doanh, liên kết, đầu tư khác; Các khoản đầu tư nắm giữ đến ngày đáo hạn; + Lãi cho vay, lãi tiền gử …»
- erp2: công thức -(h05_a+h05_b)
- Vì sao lệch trước khi sửa: Hướng dẫn: lãi lỗ phân loại là đầu tư, tài chính gồm thanh lý TSCĐ, BĐSĐT; đánh giá lại tài sản góp vốn; lãi lỗ chênh lệch tỷ giá khi thanh toán của hoạt động đầu tư, tài chính; lãi lỗ bán thu hồi đầu tư tài chính; lãi cho vay, lãi tiền gửi, cổ tức. erp2 = toàn bộ 515 (trừ đánh giá lại) + chênh lệch thanh lý: (1) lấy cả lãi tỷ giá khi thanh toán của hoạt động kinh doanh (hướng dẫn chỉ nhận của hoạt động đầu tư, tài chính); (2) không có phần lỗ trên 635 (lỗ bán đầu tư, lỗ tỷ giá khi thanh toán đầu tư, tài chính).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách 515 và 635 theo hoạt động của chứng từ gốc (đối ứng khoản phải thu/phải trả kinh doanh hay đầu tư, tài chính, như nguồn cashDirect), cộng lãi trừ lỗ của phần đầu tư, tài chính; giữ phần chênh lệch thanh lý và đánh giá lại tài sản góp vốn.

**06** - Chi phí đi vay · PDF ký số: mẫu tr. 613, hướng dẫn tr. 745 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «được lập căn cứ vào sổ kế toán Tài khoản 635 - Chi phí tài chính (chi tiết chi phí đi vay của kỳ báo cáo) sau khi đối chiếu với chỉ tiêu "Chi phí đi vay" trong Báo cáo kết quả hoạt động kinh doanh. Số liệu chỉ tiêu này được cộng vào số liệu chỉ tiêu "Lợi nhuận trước thuế".»
- erp2: tt99.plMovement: nhóm TT99-B02-24{trống}; side="debit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: sổ chi tiết 635 (chi phí đi vay của kỳ). Nguồn lấy từ nhóm TT99-B02-24 đang trống nên luôn 0.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B02 mã 24.

**07** - Các khoản điều chỉnh khác · PDF ký số: mẫu tr. 613, hướng dẫn tr. 745-746 · **khớp**

- Hướng dẫn: «được lập căn cứ vào sổ kế toán Tài khoản 356 - Quỹ phát triển khoa học và công nghệ, Tài khoản 357 - Quỹ bình ổn giá. Số liệu chỉ tiêu này được cộng vào số liệu chỉ tiêu "Lợi nhuận trước thuế" nếu trong kỳ trích lập thêm các Quỹ hoặc được trừ khỏi chỉ tiêu "Lợi nhuận trước thuế" nếu trong kỳ hoàn nhập các quỹ.»
- erp2: công thức h07_a-h07_b
- Vì sao khớp: Hướng dẫn: trích lập hoặc hoàn nhập quỹ bình ổn giá (357) và quỹ phát triển khoa học công nghệ (356). erp2 = phát sinh Có 356, 357 đối ứng chi phí (trích lập, cộng) trừ phát sinh Nợ đối ứng thu nhập (hoàn nhập): đúng hai tài khoản, đúng chiều cộng/trừ vào lợi nhuận trước thuế.

**08** 3. Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động · PDF ký số: mẫu tr. 613, hướng dẫn tr. 746 · **khớp**

- Hướng dẫn: «được lập căn cứ vào lợi nhuận trước thuế TNDN cộng (+) các khoản điều chỉnh. Mã số 08 = Mã số 01 + Mã số 02 + Mã số 03 + Mã số 04 + Mã số 05 + Mã số 06 + Mã số 07. Nếu số liệu chỉ tiêu này là số âm thì ghi trong ngoặc đơn (...).»
- erp2: công thức ms_01+ms_02+ms_03+ms_04+ms_05+ms_06+ms_07
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 08 = Mã số 01 + Mã số 02 + Mã số 03 + Mã số 04 + Mã số 05 + Mã số 06 + Mã số 07" của hướng dẫn.

**09** - Tăng, giảm các khoản phải thu · PDF ký số: mẫu tr. 613, hướng dẫn tr. 746-747 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng các chênh lệch giữa số dư cuối kỳ và số dư đầu kỳ của các tài khoản phải thu (chi tiết phần liên quan đến hoạt động sản xuất, kinh doanh), như: Tài khoản 131 - Phải thu của khách hàng, Tài khoản 136 - Phải thu nội bộ, Tài khoản 138 - Phải thu khác, Tài khoản 133 - Thuế GTGT được khấu trừ, Tài khoản 141 - Tạm ứng, Tài khoản 244 - Kỹ quỹ, ký cược, Tài khoản 331 - Phải trả cho người bán (bao gồm cả phần thuế GTGT đầu vào của hoạt động đầu tư và số đã trả trước cho người bán) trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản phải thu liên quan đến hoạt động đầu tư, như: Số tiền ứng trước cho nhà thầu XDCB; Phải thu v …»
- erp2: tt99.accountMovement (đảo dấu): nhóm TT99-131{131} + TT99-133{1362[N], 1363[N], 1368[N]} + TT99-135{1388[N], 141[N], 244[N]} + TT99-137{1381} + TT99-162{1331, 1332} + TT99-163{1383}; side="debit_minus_credit"; excludeAccounts=["1332"]; excludeCategories=["TT99-B03DT Phải thu, phải trả hoạt động đầu tư","TT99-B03TC Phải thu, phải trả hoạt động tài chính"]
- Vì sao lệch trước khi sửa: Hướng dẫn mã 09 gồm cả 331 (số đã trả trước cho người bán, dư Nợ) và mã 11 gồm cả 131 (người mua trả tiền trước, dư Có). erp2 lấy từng nhóm theo tài khoản của nhóm đó: 331 chỉ nằm ở mã 11, 131 chỉ ở mã 09, nên dư Nợ 331 và dư Có 131 nằm sai dòng. Tổng 09 + 11 vẫn đúng, từng dòng thì không.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mã 09 cộng thêm (dư Nợ 331 theo từng tài khoản), mã 11 cộng thêm (dư Có 131); bỏ phần Có của 131 ra khỏi mã 09 và phần Nợ của 331 ra khỏi mã 11.

**10** - Tăng, giảm hàng tồn kho · PDF ký số: mẫu tr. 613, hướng dẫn tr. 747-748 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng các chênh lệch giữa số dư cuối kỳ và số dư đầu kỳ của các tài khoản hàng tồn kho (không bao gồm số dư của tài khoản "Dự phòng giảm giá hàng tồn kho" trên cơ sở đã loại trừ: Giá trị hàng tồn kho dùng cho hoạt động đầu tư XDCB hoặc hàng tồn kho dùng để trao đổi lấy TSCĐ, BĐSĐT; Chi phí sản xuất thử được tính vào nguyên giá TSCĐ hình thành từ XDCB). Trường hợp trong kỳ mua hàng tồn kho nhưng chưa xác định được mục đích sử dụng (cho hoạt động kinh doanh hay đầu tư XDCB) thì giá trị hàng tồn kho được tính trong chỉ tiêu này. Trường hợp doanh nghiệp bóc tách riêng được số khấu hao TSCĐ còn nằm trong hàng tồn kho và số khấu …»
- erp2: tt99.accountMovement (đảo dấu): nhóm TT99-141{151, 152, 153, 154, 155, 156, 157, 158}; side="debit_minus_credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**11** - Tăng, giảm các khoản phải trả (Không kể lãi vay phải trả, thuế thu nhập doanh nghiệp phải nộp) · PDF ký số: mẫu tr. 613, hướng dẫn tr. 748 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng các chênh lệch giữa số dư cuối kỳ với số dư đầu kỳ của các tài khoản nợ phải trả (chi tiết phần liên quan đến hoạt động sản xuất, kinh doanh), như Tài khoản 331- Phải trả cho người bán, Tài khoản 333 - Thuế và các khoản phải nộp Nhà nước, Tài khoản 334 - Phải trả người lao động, Tài khoản 335 - Chi phí phải trả, Tài khoản 336 - Phải trả nội bộ, Tài khoản 337- Thanh toán theo tiến độ hợp đồng xây dựng, Tài khoản 338 – Phải trả, phải nộp khác, Tài khoản 344 - Nhận ký quỹ, ký cược, Tài khoản 131 – Phải thu của khách hàng (chi tiết người mua trả tiền trước). Chỉ tiêu này không bao gồm số thuế TNDN phải nộp (phát sinh Có T …»
- erp2: tt99.accountMovement: nhóm TT99-311{331} + TT99-314{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339} + TT99-315{334} + TT99-316{335[C]} + TT99-317{3362[C], 3363[C], 3368[C]} + TT99-318{337} + TT99-319{3387} + TT99-320{3381, 3382, 3383, 3384, 3386, 3388, 344}; side="credit_minus_debit"; excludeCounterAccounts=["1332"]; excludeAccounts=["3334"]; excludeCategories=["TT99-B03LV Lãi vay phải trả","TT99-B03DT Phải thu, phải trả hoạt động đầu tư","TT99-B03TC Phải thu, phải trả hoạt động tài chính"]; excludeInvestingPayables=true
- Vì sao lệch trước khi sửa: Xem mã 09: 131 dư Có thuộc mã 11, 331 dư Nợ thuộc mã 09.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như mã 09.

**12** - Tăng, giảm chi phí chờ phân bổ · PDF ký số: mẫu tr. 613, hướng dẫn tr. 748-749 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng chênh lệch giữa số dư cuối kỳ và số dư đầu kỳ của Tài khoản 242 - Chi phí chờ phân bổ trong kỳ báo cáo trên cơ sở đã loại trừ khoản chi phí chờ phân bổ liên quan đến luồng tiền từ hoạt động đầu tư, như: Tiền thuê đất trả 1 lần không đủ tiêu chuẩn ghi nhận là TSCĐ vô hình,... Số liệu chỉ tiêu này được cộng (+) vào chỉ tiêu "Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động" nếu số dư cuối kỳ nhỏ hơn số dư đầu kỳ. Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu "Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động" nếu số dư cuối kỳ lớn hơn số dư đầu kỳ và được ghi bằng số âm dưới hình thức g …»
- erp2: tt99.accountMovement (đảo dấu): nhóm TT99-161{242} + TT99-271{trống}; side="debit_minus_credit"
- Vì sao khớp: Cộng chuyển động của toàn bộ 242 (nhóm TT99-161 và TT99-271, mã 271 trống chỉ vì 242 đang nằm cả ở nhóm 161): tổng chuyển động không phụ thuộc cách tách ngắn/dài.

**13** - Tăng, giảm chứng khoán kinh doanh · PDF ký số: mẫu tr. 613, hướng dẫn tr. 749 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng chênh lệch giữa số dư cuối kỳ và số dư đầu kỳ của Tài khoản 121 - Chứng khoán kinh doanh trong kỳ báo cáo. Số liệu chỉ tiêu này được cộng (+) vào chỉ tiêu "Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động" nếu số dư cuối kỳ nhỏ hơn số dư đầu kỳ. Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu "Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động" nếu số dư cuối kỳ lớn hơn số dư đầu kỳ và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: tt99.accountMovement (đảo dấu): nhóm TT99-121{121}; side="debit_minus_credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**14** - Chi phí đi vay đã trả · PDF ký số: mẫu tr. 613, hướng dẫn tr. 749-750 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền chi phí đi vay đã trả trong kỳ báo cáo, bao gồm tiền chi phí đi vay phát sinh trong kỳ và trả ngay kỳ này, tiền chi phí đi vay phải trả của các kỳ trước đã trả trong kỳ này, chi phí đi vay trả trước trong kỳ này. Chỉ tiêu này không bao gồm số tiền chi phí đi vay đã trả trong kỳ được vốn hóa vào giá trị các tài sản dở dang được phân loại là luồng tiền từ hoạt động đầu tư. Trường hợp số chi phí đi vay đã trả trong kỳ vừa được vốn hóa, vừa được tính vào chi phí tài chính thì doanh nghiệp căn cứ tỷ lệ vốn hóa lãi vay áp dụng cho kỳ báo cáo theo quy định của Chuẩn mực kế toán Việt Nam số 16 - Chi phí đi vay để xác …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 04, chi): đối ứng nhóm TT99-B02-23{635} + TT99-B02-24{trống} + TT99-B03LV{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: sau khi đối chiếu 335, 635, 341. Quy tắc (mã 04 của nguồn tiền) chỉ có 635 và nhóm TT99-B03LV (lãi vay phải trả) đang trống nên khoản trả lãi vay qua 335 rơi vào mã 02; 341 (lãi vay nhập gốc) không có.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Gán nhóm TT99-B03LV cho tài khoản chi tiết 335 lãi vay phải trả; thêm 341 chi tiết lãi nhập gốc vào quy tắc mã 04.

**15** - Thuế thu nhập doanh nghiệp đã nộp · PDF ký số: mẫu tr. 613, hướng dẫn tr. 750 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã nộp thuế TNDN cho Nhà nước trong kỳ báo cáo, bao gồm số tiền thuế TNDN đã nộp của kỳ này, số thuế TNDN còn nợ từ các kỳ trước đã nộp trong kỳ này và số thuế TNDN nộp trước (nếu có). Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển (chi tiết tiền nộp thuế TNDN), sau khi đối chiếu với sổ kế toán Tài khoản 3334 - Thuế thu nhập doanh nghiệp. Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu "Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động" và được ghi bằng số âm dưới hình thức ghi trong …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 05, chi): đối ứng nhóm (không), tài khoản 3334
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**16** - Tiền thu khác từ hoạt động kinh doanh · PDF ký số: mẫu tr. 613, hướng dẫn tr. 750-751 · **khớp**

- Hướng dẫn: «được lập căn cứ vào sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển sau khi đối chiếu với sổ kế toán các tài khoản có liên quan trong kỳ báo cáo. Số liệu chỉ tiêu này được cộng (+) vào số liệu chỉ tiêu "Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động".»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 06, thu): đối ứng nhóm TT99-B02-31{711} + TT99-162{1331, 1332} + TT99-163{1383} + TT99-135{1388[N], 141[N], 244[N]} + TT99-320{3381, 3382, 3383, 3384, 3386, 3388, 344} + TT99-323{3531, 3532, 3533, 3534} + TT99-344{3561, 3562}; cộng phần tiền chưa thuộc quy tắc nào (thu còn lại)
- Vì sao khớp: Hướng dẫn: "sau khi đối chiếu với sổ kế toán các tài khoản có liên quan", không nêu tài khoản cụ thể. Mã 16 = phần thu còn lại của hoạt động kinh doanh (nguồn cashDirect mã 06: chứng từ thu tiền chưa vào quy tắc nào), đúng chữ "ngoài các khoản đã nêu ở các mã 01 đến 14".

**17** - Tiền chi khác cho hoạt động kinh doanh · PDF ký số: mẫu tr. 613, hướng dẫn tr. 751 · **khớp**

- Hướng dẫn: «được lập căn cứ vào sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển sau khi đối chiếu với sổ kế toán các tài khoản có liên quan trong kỳ báo cáo. Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu "Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động".»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 07, chi): đối ứng nhóm TT99-B02-32{811} + TT99-314{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339} + TT99-135{1388[N], 141[N], 244[N]} + TT99-323{3531, 3532, 3533, 3534} + TT99-344{3561, 3562}; cộng phần tiền chưa thuộc quy tắc nào (chi còn lại)
- Vì sao khớp: Như mã 16, phần chi còn lại (nguồn cashDirect mã 07).

**20** Lưu chuyển tiền thuần từ hoạt động kinh doanh · PDF ký số: mẫu tr. 613, hướng dẫn tr. 751 · **khớp**

- Hướng dẫn: «Số liệu chỉ tiêu này được tính bằng tổng cộng số liệu các chỉ tiêu có mã số từ Mã số 08 đến Mã số 17. Nếu số liệu chỉ tiêu này là số âm thì sẽ được ghi dưới hình thức trong ngoặc đơn (...). Mã số 20 = Mã số 08 + Mã số 09 + Mã số 10 + Mã số 11 + Mã số 12 + Mã số 13 + Mã số 14 + Mã số 15 + Mã số 16 + Mã số 17»
- erp2: công thức ms_08+ms_09+ms_10+ms_11+ms_12+ms_13+ms_14+ms_15+ms_16+ms_17
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 20 = Mã số 08 + Mã số 09 + Mã số 10 + Mã số 11 + Mã số 12 + Mã số 13 + Mã số 14 + Mã số 15 + Mã số 16 + Mã số 17" của hướng dẫn.

**21** 1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác · PDF ký số: mẫu tr. 613, hướng dẫn tr. 752-753 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thực chi để mua sắm, xây dựng TSCĐ hữu hình, TSCĐ vô hình, BĐSĐT, tiền thuê đất trả tiền một lần không đủ tiêu chuẩn ghi nhận là TSCĐ vô hình, tiền chi cho giai đoạn triển khai đã được vốn hóa thành TSCĐ vô hình, tiền chi cho hoạt động đầu tư xây dựng dở dang TSCĐ, BĐSĐT trong kỳ báo cáo. Chi phí sản xuất thử sau khi bù trừ với số tiền thu từ bán sản phẩm sản xuất thử của TSCĐ hình thành từ hoạt động XDCB được cộng vào chỉ tiêu này (nếu chi lớn hơn thu) hoặc trừ vào chỉ tiêu này (nếu chi nhỏ hơn thu). Chỉ tiêu này phản ánh cả số tiền đã thực trả để mua nguyên vật liệu, tài sản, sử dụng cho XDCB nhưng đến cu …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 21, chi): đối ứng nhóm TT99-222{211} + TT99-225{212} + TT99-228{213} + TT99-241{217} + TT99-252{2411, 2412, 2413, 2414} + TT99-232{21511} + TT99-234{215121} + TT99-236{2152} + TT99-237{2153} + TT99-B03DT{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 3411 (vay chuyển trả ngay cho người bán), 331, 242 (tiền thuê đất trả một lần), 211, 213, 217, 241. Quy tắc thiếu 242, không có nguồn cho "vay chuyển trả ngay"; ngược lại cộng cả 212 (TSCĐ thuê tài chính, hướng dẫn loại nợ thuê tài chính) và tài sản sinh học 2152, 2153, 21511, 215121 mà hướng dẫn không nêu.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Bỏ 212 và tài sản sinh học (dòng 215) khỏi quy tắc mã 21, thêm 242 chi tiết tiền thuê đất trả một lần (nhóm TT99-B03DT), thêm nguồn tiền vay chuyển trả ngay người bán (3411 đối ứng 331 cùng chứng từ mua tài sản đầu tư).

**22** 2. Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác · PDF ký số: mẫu tr. 613, hướng dẫn tr. 753-754 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số tiền thuần đã thu từ việc thanh lý, nhượng bán TSCĐ hữu hình, TSCĐ vô hình, BĐSĐT (bao gồm BĐSĐT nắm giữ để cho thuê hoặc chờ tăng giá) trong kỳ báo cáo, kể cả số tiền thu hồi các khoản nợ phải thu liên quan trực tiếp tới việc thanh lý, nhượng bán TSCĐ và tài sản dài hạn khác. Chỉ tiêu này không bao gồm số thu bằng tài sản phi tiền tệ hoặc số tiền phải thu nhưng chưa thu được trong kỳ báo cáo từ việc thanh lý nhượng bán TSCĐ, BĐSĐT và tài sản dài hạn khác; Không bao gồm các khoản chi phí phi tiền tệ liên quan đến hoạt động thanh lý nhượng bán TSCĐ, BĐSĐT và giá trị còn lại của TSCĐ, BĐSĐT do đem đi góp vốn liên doanh, l …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 22): đối ứng nhóm (không)
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**23** 3. Tiền chi cho vay, mua các công cụ nợ của đơn vị khác · PDF ký số: mẫu tr. 613, hướng dẫn tr. 754-755 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã gửi vào ngân hàng có kỳ hạn trên 3 tháng, tiền đã chi cho bên khác vay, tiền chi của bên mua trong giao dịch mua bán lại trái phiếu Chính phủ và REPO chứng khoán, chi mua các công cụ nợ của đơn vị khác (trái phiếu, thương phiếu, cổ phiếu ưu đãi phân loại là nợ phải trả,...) vì mục đích đầu tư nắm giữ đến ngày đáo hạn trong kỳ báo cáo. Chỉ tiêu này không bao gồm tiền chi mua các công cụ nợ được coi là các khoản tương đương tiền và mua các công cụ nợ nắm giữ vì mục đích kinh doanh (kiếm lời từ chênh lệch giá mua, bán); Các khoản cho vay, mua các công cụ nợ đã trả bằng tài sản phi tiền tệ hoặc đảo nợ. Số liệu …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 23, chi): đối ứng nhóm TT99-123{1281, 1282, 1283, 1288} + TT99-125{trống} + TT99-265{trống} + TT99-164{171}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**24** 4. Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác · PDF ký số: mẫu tr. 613, hướng dẫn tr. 755 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu từ việc rút tiền gửi ngân hàng có kỳ hạn trên 3 tháng; Tiền thu của bên mua trong giao dịch mua bán lại trái phiếu Chính phủ và REPO chứng khoán; Tiền thu hồi lại gốc đã cho vay, gốc trái phiếu, cổ phiếu ưu đãi được phân loại là nợ phải trả và các công cụ nợ của đơn vị khác trong kỳ báo cáo. Chỉ tiêu này không bao gồm tiền thu từ bán các công cụ nợ được coi là các khoản tương đương tiền và bán các công cụ nợ được phân loại là chứng khoán kinh doanh; Không bao gồm các khoản thu hồi bằng tài sản phi tiền tệ hoặc chuyển công cụ nợ thành công cụ vốn của đơn vị khác. Số liệu để ghi vào chỉ tiêu này lấy từ sổ …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 24, thu): đối ứng nhóm TT99-123{1281, 1282, 1283, 1288} + TT99-125{trống} + TT99-265{trống} + TT99-164{171}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**25** 5. Tiền chi đầu tư góp vốn vào đơn vị khác · PDF ký số: mẫu tr. 614, hướng dẫn tr. 755-756 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã chi để đầu tư vào công cụ vốn của đơn vị khác trong kỳ báo cáo (kể cả tiền chi trả nợ để mua công cụ vốn từ kỳ trước), bao gồm tiền chi đầu tư vốn dưới hình thức mua cổ phiếu phổ thông có quyền biểu quyết, mua cổ phiếu ưu đãi được phân loại là vốn chủ sở hữu, góp vốn vào công ty con, công ty liên doanh, liên kết, đầu tư khác,... Chỉ tiêu này không bao gồm tiền chi mua cổ phiếu nắm giữ vì mục đích kinh doanh; Chi mua cổ phiếu ưu đãi được phân loại là nợ phải trả; Đầu tư vào đơn vị khác bằng tài sản phi tiền tệ; đầu tư dưới hình thức phát hành cổ phiếu hoặc trái phiếu; Chuyển công cụ nợ thành vốn góp hoặc còn …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 25, chi): đối ứng nhóm TT99-261{221} + TT99-262{222} + TT99-263{2281}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu tài khoản đối chiếu là phải trả người bán (hoặc phải thu khách hàng) cho khoản đầu tư; quy tắc chỉ nhận đối ứng là các tài khoản đầu tư, còn nguồn "trả nợ người bán cho tài sản đầu tư" chỉ áp cho mã 21 (investingAssets gồm TSCĐ, BĐSĐT, XDCB).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mở rộng nguồn "thanh toán qua phải trả/phải thu của giao dịch đầu tư tài chính" cho mã này: khoản trả 331 (hoặc thu 131) của chứng từ mua (bán) công cụ nợ / góp vốn vào mã này thay vì mã 02 (01).

**26** 6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác · PDF ký số: mẫu tr. 614, hướng dẫn tr. 756 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu hồi do bán lại hoặc thanh lý các khoản đầu tư vào đơn vị khác trong kỳ báo cáo (kể cả tiền thu nợ phải thu bán công cụ vốn từ kỳ trước, bán tranh ảnh, vật phẩm nắm giữ chờ tăng giá). Chỉ tiêu này không bao gồm tiền thu do bán cổ phiếu nắm giữ vì mục đích kinh doanh; Giá trị khoản đầu tư được thu hồi bằng tài sản phi tiền tệ, bằng công cụ nợ hoặc công cụ vốn của đơn vị khác hoặc chưa được thanh toán bằng tiền. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, sau khi đối chiếu với sổ kế toán các Tài kho …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 26, thu): đối ứng nhóm TT99-261{221} + TT99-262{222} + TT99-263{2281}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu tài khoản đối chiếu là phải thu khách hàng cho khoản đầu tư; quy tắc chỉ nhận đối ứng là các tài khoản đầu tư, còn nguồn "trả nợ người bán cho tài sản đầu tư" chỉ áp cho mã 21 (investingAssets gồm TSCĐ, BĐSĐT, XDCB).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mở rộng nguồn "thanh toán qua phải trả/phải thu của giao dịch đầu tư tài chính" cho mã này: khoản trả 331 (hoặc thu 131) của chứng từ mua (bán) công cụ nợ / góp vốn vào mã này thay vì mã 02 (01).

**27** 7. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia · PDF ký số: mẫu tr. 614, hướng dẫn tr. 756 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số tiền thu về các khoản tiền lãi cho vay, lãi tiền gửi có kỳ hạn, lãi trái phiếu, cổ tức và lợi nhuận nhận được từ đầu tư vốn vào các đơn vị khác trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản lãi, cổ tức nhận được bằng cổ phiếu hoặc bằng tài sản phi tiền tệ, các khoản lãi từ tiền gửi không kỳ hạn của doanh nghiệp tại các ngân hàng. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, sau khi đối chiếu với sổ kế toán Tài khoản 515 - Doanh thu hoạt động tài chính.»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 27, thu): đối ứng nhóm TT99-B02-22{515}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**30** Lưu chuyển tiền thuần từ hoạt động đầu tư · PDF ký số: mẫu tr. 614, hướng dẫn tr. 756-757 · **khớp**

- Hướng dẫn: «Mã số 30 = Mã số 21 + Mã số 22 + Mã số 23 + Mã số 24 + Mã số 25 + Mã số 26 + Mã số 27.»
- erp2: công thức ms_21+ms_22+ms_23+ms_24+ms_25+ms_26+ms_27
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 30 = Mã số 21 + Mã số 22 + Mã số 23 + Mã số 24 + Mã số 25 + Mã số 26 + Mã số 27" của hướng dẫn.

**31** 1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu · PDF ký số: mẫu tr. 614, hướng dẫn tr. 757-758 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu do các chủ sở hữu của doanh nghiệp góp vốn trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản vay và nợ thuê tài chính được chuyển thành vốn, khoản lợi nhuận sau thuế chưa phân phối chuyển thành vốn góp (kể cả trả cổ tức bằng cổ phiếu) hoặc nhận vốn góp của chủ sở hữu bằng tài sản phi tiền tệ. Đối với công ty cổ phần, chỉ tiêu này phản ánh số tiền đã thu do phát hành cổ phiếu phổ thông theo giá thực tế phát hành, kể cả tiền thu từ phát hành cổ phiếu ưu đãi được phân loại là vốn chủ sở hữu và phần quyền chọn của trái phiếu chuyển đổi nhưng không bao gồm số tiền đã thu do phát hành cổ phiếu ưu đãi đượ …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 31, thu): đối ứng nhóm TT99-411a{41111} + TT99-411b{41112} + TT99-412{4112} + TT99-414{4118}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**32** 2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu đã phát hành · PDF ký số: mẫu tr. 614, hướng dẫn tr. 758 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả do hoàn lại vốn góp cho các chủ sở hữu của doanh nghiệp dưới các hình thức hoàn trả bằng tiền hoặc mua lại cổ phiếu của chính mình bằng tiền để hủy bỏ hoặc sử dụng cổ phiếu quỹ làm cổ phiếu thưởng trong kỳ báo cáo theo quy định của pháp luật. Chỉ tiêu này không bao gồm các khoản trả lại cổ phiếu ưu đãi được phân loại là nợ phải trả, vốn góp của chủ sở hữu bằng tài sản phi tiền tệ. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, sau khi đối chiếu với sổ kế toán các Tài khoản 411 - Vốn đầu tư của chủ s …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 32, chi): đối ứng nhóm TT99-411a{41111} + TT99-411b{41112} + TT99-415{419} + TT99-412{4112}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**33** 3. Tiền thu từ đi vay · PDF ký số: mẫu tr. 614, hướng dẫn tr. 758-759 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã nhận được trong kỳ do doanh nghiệp đi vay các tổ chức tài chính, tín dụng và các đối tượng khác trong kỳ báo cáo, kể cả vay dưới hình thức phát hành trái phiếu thông thường hoặc trái phiếu chuyển đổi hoặc phát hành cổ phiếu ưu đãi được phân loại là nợ phải trả. Chỉ tiêu này cũng bao gồm số tiền bên bán nhận được trong giao dịch mua bán lại trái phiếu Chính phủ và các giao dịch Repo chứng khoán khác. Chỉ tiêu này không bao gồm các khoản đi vay bằng tài sản phi tiền tệ hoặc nợ thuê tài chính. Trường hợp vay dưới hình thức phát hành trái phiếu thường, chỉ tiêu này phản ánh tổng số tiền đã nhận được trong kỳ (b …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 33, thu): đối ứng nhóm TT99-321{3411, 3412[C], 3431[C]} + TT99-339{trống} + TT99-340{3432} + TT99-341{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 171, 3411, 343, 41112; mã 33 không gồm nợ thuê tài chính. Quy tắc thiếu 171 và 41112 (nhóm TT99-341 trống), cộng thừa 3412 (nợ thuê tài chính).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm 171 (dư Có) và 41112 phân loại nợ vào quy tắc mã 33; bỏ 3412.

**34** 4. Tiền trả nợ gốc vay · PDF ký số: mẫu tr. 614, hướng dẫn tr. 760 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả về khoản nợ gốc vay, kể cả tiền trả nợ gốc trái phiếu thông thường, trái phiếu chuyển đổi hoặc cổ phiếu ưu đãi được phân loại là nợ phải trả trong kỳ báo cáo. Chỉ tiêu này cũng bao gồm số tiền bên bán đã trả lại cho bên mua trong giao dịch mua bán lại trái phiếu Chính phủ và các giao dịch Repo chứng khoán khác. Chỉ tiêu này không bao gồm các khoản trả gốc vay bằng tài sản phi tiền tệ hoặc chuyển nợ vay thành vốn góp. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, sổ kế toán các tài khoản phải thu (phần tiền trả nợ vay từ tiền thu cá …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 34, chi): đối ứng nhóm (không), tài khoản 3411, 3431
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 171, 3411, 343, 41112. Quy tắc mã 34 chỉ có 3411 và 3431.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm 171 và 41112 phân loại nợ; 343 đủ 3431, 3432.

**35** 5. Tiền trả nợ gốc thuê tài chính · PDF ký số: mẫu tr. 614, hướng dẫn tr. 760 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả về khoản nợ thuê tài chính trong kỳ báo cáo. Chỉ tiêu không bao gồm khoản trả nợ thuê tài chính bằng tài sản phi tiền tệ hoặc chuyển nợ thuê tài chính thành vốn góp. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, sổ kế toán các tài khoản phải thu (chi tiết tiền trả nợ thuê tài chính từ tiền thu các khoản phải thu), sau khi đối chiếu với sổ kế toán Tài khoản 3412 - Nợ thuê tài chính trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 35, chi): đối ứng nhóm (không), tài khoản 3412
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**36** 6. Cổ tức, lợi nhuận đã trả cho chủ sở hữu · PDF ký số: mẫu tr. 614, hướng dẫn tr. 760-761 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền cổ tức và lợi nhuận đã trả cho các chủ sở hữu của doanh nghiệp (kể cả số thuế thu nhập cá nhân đã nộp thay cho chủ sở hữu) trong kỳ báo cáo. Chỉ tiêu này không bao gồm khoản lợi nhuận được chuyển thành vốn góp của chủ sở hữu, trả cổ tức bằng cổ phiếu hoặc trả bằng tài sản phi tiền tệ và các khoản lợi nhuận đã dùng để trích lập các quỹ. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, sau khi đối chiếu với sổ kế toán các Tài khoản 421 - Lợi nhuận sau thuế chưa phân phối, Tài khoản 332 - Phải trả cổ tức, lợi n …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 36, chi): đối ứng nhóm TT99-420a{4211} + TT99-420b{4212} + TT99-313{332}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**40** Lưu chuyển tiền thuần từ hoạt động tài chính · PDF ký số: mẫu tr. 614, hướng dẫn tr. 761 · **khớp**

- Hướng dẫn: «Mã số 40 = Mã số 31 + Mã số 32 + Mã số 33 + Mã số 34 + Mã số 35 + Mã số 36.»
- erp2: công thức ms_31+ms_32+ms_33+ms_34+ms_35+ms_36
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 40 = Mã số 31 + Mã số 32 + Mã số 33 + Mã số 34 + Mã số 35 + Mã số 36" của hướng dẫn.

**50** Lưu chuyển tiền thuần trong kỳ (50 = 20+30+40) · PDF ký số: mẫu tr. 614, hướng dẫn tr. 761 · **khớp**

- Hướng dẫn: «Mã số 50 = Mã số 20 + Mã số 30 + Mã số 40.»
- erp2: công thức ms_20+ms_30+ms_40
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 50 = Mã số 20 + Mã số 30 + Mã số 40" của hướng dẫn.

**60** Tiền và tương đương tiền đầu kỳ · PDF ký số: mẫu tr. 614, hướng dẫn tr. 761 · **khớp** (đã sửa, nhóm 5: mã 60 bằng mã 110 của B01 tại ngày trước kỳ)

- Hướng dẫn: «được lập căn cứ vào số liệu chỉ tiêu "Tiền và tương đương tiền" đầu kỳ báo cáo (Mã số 110, cột "Số đầu kỳ" trên Báo cáo tình hình tài chính).»
- erp2: số dư đầu kỳ (Nợ trừ Có) của nhóm TT99-111{111, 112, 113} + TT99-112{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: bằng mã 110 đầu kỳ của B01. Số liệu lấy từ nhóm TT99-111 + TT99-112 (trống), nên thiếu tương đương tiền đầu kỳ (mã 112 lệch).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tự đúng khi mã 112 của B01 đúng.

**61** Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ · PDF ký số: mẫu tr. 614, hướng dẫn tr. 761-762 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số chênh lệch tỷ giá hối đoái do đánh giá lại số dư cuối kỳ của tiền và các khoản tương đương tiền bằng ngoại tệ, vàng tiền tệ (Mã số 110 của Báo cáo tình hình tài chính) tại thời điểm kết thúc kỳ kế toán. Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, Tài khoản 128 - Đầu tư nắm giữ đến ngày đáo hạn và các tài khoản liên quan (chi tiết các khoản thỏa mãn định nghĩa là tương đương tiền), sau khi đối chiếu với sổ kế toán chi tiết Tài khoản 515 - Doanh thu hoạt động tài chính hoặc Tài khoản 635 - Chi phí tài chí …»
- erp2: tt99.fxRevaluation: scope="cash"; kind="net"
- Vì sao lệch trước khi sửa: Hướng dẫn: 111, 112, 113, 128 và "các tài khoản liên quan (chi tiết các khoản thoả mãn là tương đương tiền)". Nguồn lấy chứng từ chạm tài khoản loại tiền mặt/ngân hàng; không nhận 128 là tương đương tiền.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Nhận chứng từ chạm tài khoản đã gắn cờ tương đương tiền (mã 112) vào phạm vi "cash".

**70** Tiền và tương đương tiền cuối kỳ (70 = 50+60+61) · PDF ký số: mẫu tr. 614, hướng dẫn tr. 762 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số liệu chỉ tiêu "Tiền và tương đương tiền" cuối kỳ báo cáo (Mã số 110, cột "Số cuối kỳ" trên Báo cáo tình hình tài chính). Chỉ tiêu này bằng số "Tổng cộng" của các chỉ tiêu Mã số 50, 60 và 61 và bằng chỉ tiêu Mã số 110 trên Báo cáo tình hình tài chính kỳ đó. Mã số 70 = Mã số 50 + Mã số 60 + Mã số 61.»
- erp2: công thức ms_50+ms_60+ms_61
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 70 = Mã số 50 + Mã số 60 + Mã số 61" của hướng dẫn.

### TT99 · B03-DN trực tiếp

**01** 1. Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác · PDF ký số: mẫu tr. 611, hướng dẫn tr. 737-738 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu (tổng giá thanh toán) trong kỳ do bán hàng hóa, sản phẩm, cung cấp dịch vụ, tiền bản quyền, phí, hoa hồng và các khoản doanh thu khác (bao gồm cả thu về bán thành phẩm và hàng hóa bất động sản, thu về cho thuê BĐSĐT & cho thuê TSCĐ, bán chứng khoán kinh doanh,...), kể cả các khoản tiền đã thu từ các khoản nợ phải thu liên quan đến các giao dịch bán hàng hóa, cung cấp dịch vụ và doanh thu khác phát sinh từ các kỳ trước nhưng kỳ này mới thu được tiền và số tiền ứng trước của người mua hàng hóa, dịch vụ. Chỉ tiêu này không bao gồm các khoản tiền thu từ thanh lý, nhượng bán TSCĐ, BĐSĐT (kể cả BĐSĐT nắm giữ …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 01, thu): đối ứng nhóm TT99-131{131} + TT99-B02-01{511} + TT99-121{121} + TT99-319{3387} + TT99-318{337}
- Vì sao khớp: Hướng dẫn nêu 511, 131 (kể cả "tiền ứng trước của người mua"), 515, 121 (bán chứng khoán kinh doanh). Quy tắc gồm 131, 511, 121; thu qua 3387, 337 là tiền ứng trước của người mua cho hàng hoá dịch vụ nên thuộc "tiền ứng trước của người mua". 515: lãi bán chứng khoán nằm cùng chứng từ với 121 (mã 01); 515 một mình (lãi tiền gửi, cổ tức) thuộc mã 27 theo hướng dẫn mã 27.

**02** 2. Tiền chi trả cho người cung cấp hàng hóa và dịch vụ · PDF ký số: mẫu tr. 611, hướng dẫn tr. 738-739 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả trong kỳ do mua hàng hóa, dịch vụ, thanh toán các khoản chi phí phục vụ cho sản xuất, kinh doanh, kể cả số tiền chi mua chứng khoán kinh doanh và số tiền đã thanh toán các khoản nợ phải trả hoặc ứng trước cho người bán hàng hóa, cung cấp dịch vụ liên quan đến hoạt động sản xuất, kinh doanh. Chỉ tiêu này không bao gồm các khoản tiền chi để mua sắm, đầu tư xây dựng TSCĐ, BĐSĐT (kể cả chi mua nguyên vật liệu để sử dụng cho XDCB), tiền chi cho vay, góp vốn đầu tư vào đơn vị khác và các khoản tiền chi khác được phân loại là luồng tiền từ hoạt động đầu tư; Các khoản tiền chi trả nợ gốc vay, trả lại vốn góp ch …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 02, chi): đối ứng nhóm TT99-311{331} + TT99-141{151, 152, 153, 154, 155, 156, 157, 158} + TT99-162{1331, 1332} + TT99-B02-11{632} + TT99-B02-25{6411, 6412, 6413, 6414, 6415, 6417, 6418} + TT99-B02-26{6421, 6422, 6423, 6424, 6425, 6426, 6427, 6428} + TT99-121{121} + TT99-316{335[C]} + TT99-322{3521[C], 3522[C], 3523[C], 3525[C]}
- Vì sao lệch trước khi sửa: Hướng dẫn mã 07 gồm "tiền chi trực tiếp bằng nguồn dự phòng phải trả" và nêu 352; quy tắc mã 02 lại gồm nhóm TT99-322 (352x), nên chi từ dự phòng vào mã 02.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Bỏ TT99-322 khỏi quy tắc mã 02, thêm vào mã 07.

**03** 3. Tiền chi trả cho người lao động · PDF ký số: mẫu tr. 611, hướng dẫn tr. 739 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả cho người lao động trong kỳ báo cáo về tiền lương, tiền công, phụ cấp, tiền thưởng,... do doanh nghiệp đã thanh toán hoặc tạm ứng. Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các Tài khoản 111 – Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn (chi tiết tiền trả cho người lao động), sau khi đối chiếu với sổ kế toán Tài khoản 334 - Phải trả người lao động (chi tiết số đã trả bằng tiền) trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 03, chi): đối ứng nhóm TT99-315{334}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**04** 4. Chi phí đi vay đã trả · PDF ký số: mẫu tr. 611, hướng dẫn tr. 739-740 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số chi phí đi vay đã trả trong kỳ báo cáo, bao gồm tiền chi phí đi vay phát sinh trong kỳ và trả ngay kỳ này, tiền lãi vay phải trả của các kỳ trước đã trả trong kỳ này, chi phí đi vay trả trước trong kỳ này. Chỉ tiêu này không bao gồm số chi phí đi vay đã trả trong kỳ được vốn hóa vào giá trị các tài sản dở dang được phân loại là luồng tiền từ hoạt động đầu tư. Trường hợp số chi phí đi vay đã trả trong kỳ vừa được vốn hóa, vừa được tính vào chi phí tài chính thì doanh nghiệp căn cứ tỷ lệ vốn hóa lãi vay áp dụng cho kỳ báo cáo theo quy định của Chuẩn mực kế toán Việt Nam số 16 - Chi phí đi vay để xác định số chi phí đ …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 04, chi): đối ứng nhóm TT99-B02-23{635} + TT99-B02-24{trống} + TT99-B03LV{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 14 (hướng dẫn nêu 335, 635, 341).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 14.

**05** 5. Thuế thu nhập doanh nghiệp đã nộp · PDF ký số: mẫu tr. 611, hướng dẫn tr. 740 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã nộp thuế TNDN cho Nhà nước trong kỳ báo cáo, bao gồm số tiền thuế TNDN đã nộp của kỳ này, số thuế TNDN còn nợ từ các kỳ trước đã nộp trong kỳ này và số thuế TNDN nộp trước (nếu có). Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các Tài khoản 111 – Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển (chi tiết tiền nộp thuế TNDN), sau khi đối chiếu với sổ kế toán Tài khoản 3334 - Thuế thu nhập doanh nghiệp. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 05, chi): đối ứng nhóm (không), tài khoản 3334
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**06** 6. Tiền thu khác từ hoạt động kinh doanh · PDF ký số: mẫu tr. 611, hướng dẫn tr. 740-741 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu từ các khoản khác từ hoạt động kinh doanh, ngoài khoản tiền thu được phản ánh ở Mã số 01, như: Tiền thu từ khoản thu nhập khác (tiền thu về được bồi thường, được phạt, tiền thưởng và các khoản tiền thu khác,...); Tiền đã thu do được hoàn thuế; Tiền thu được do nhận ký quỹ, ký cược; Tiền thu hồi các khoản đưa đi ký quỹ, ký cược; Tiền được các tổ chức, cá nhân bên ngoài thưởng, hỗ trợ; Tiền nhận được ghi tăng các quỹ do cấp trên cấp hoặc cấp dưới nộp,...; Số liệu để ghi vào chỉ tiêu này lấy từ số thu trên sổ kế toán các Tài khoản 111 – Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn sau khi đối chiếu với …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 06, thu): đối ứng nhóm TT99-B02-31{711} + TT99-162{1331, 1332} + TT99-163{1383} + TT99-135{1388[N], 141[N], 244[N]} + TT99-320{3381, 3382, 3383, 3384, 3386, 3388, 344} + TT99-323{3531, 3532, 3533, 3534} + TT99-344{3561, 3562}; cộng phần tiền chưa thuộc quy tắc nào (thu còn lại)
- Vì sao khớp: Hướng dẫn kết bằng "và sổ kế toán các tài khoản khác có liên quan" và định nghĩa là phần thu còn lại ngoài mã 01. erp2 xếp mọi khoản thu không có quy tắc vào mã 06, nên các tài khoản hướng dẫn nêu mà quy tắc không liệt kê (333 hoàn thuế) vẫn vào đúng mã 06.

**07** 7. Tiền chi khác cho hoạt động kinh doanh · PDF ký số: mẫu tr. 611, hướng dẫn tr. 741 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã chi cho các khoản khác, ngoài các khoản tiền chi liên quan đến hoạt động sản xuất, kinh doanh trong kỳ báo cáo được phản ánh ở Mã số 02, 03, 04, 05, như: Tiền chi bồi thường, bị phạt và các khoản chi phí khác; Tiền nộp các loại thuế (không bao gồm thuế TNDN); Tiền nộp các loại phí, lệ phí, tiền thuê đất trả hàng năm; Tiền nộp các khoản BHXH, BHYT, BHTN, KPCĐ; Tiền chi đưa đi ký quỹ, ký cược; Tiền trả lại các khoản nhận ký quỹ, ký cược; Tiền chi trực tiếp bằng nguồn dự phòng phải trả; Tiền chi trực tiếp từ quỹ khen thưởng, phúc lợi; Tiền chi trực tiếp từ các quỹ khác thuộc vốn chủ sở hữu;... Số liệu để ghi v …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 07, chi): đối ứng nhóm TT99-B02-32{811} + TT99-314{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339} + TT99-135{1388[N], 141[N], 244[N]} + TT99-323{3531, 3532, 3533, 3534} + TT99-344{3561, 3562}; cộng phần tiền chưa thuộc quy tắc nào (chi còn lại)
- Vì sao khớp: Hướng dẫn kết bằng "và các Tài khoản liên quan khác", định nghĩa là phần chi còn lại. erp2 xếp mọi khoản chi không có quy tắc vào mã 07 (338, 344, 352, 356 đều vào đây), trừ 352 đang bị quy tắc mã 02 giữ: xem mã 02.

**20** Lưu chuyển tiền thuần từ hoạt động kinh doanh · PDF ký số: mẫu tr. 611, hướng dẫn tr. 741-742 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được tính bằng tổng cộng số liệu các chỉ tiêu từ Mã số 01 đến Mã số 07. Nếu số liệu chỉ tiêu này là số âm thì ghi trong ngoặc đơn (...). Mã số 20 = Mã số 01 + Mã số 02 + Mã số 03 + Mã số 04 + Mã số 05 + Mã số 06 + Mã số 07»
- erp2: công thức ms_01+ms_02+ms_03+ms_04+ms_05+ms_06+ms_07
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 20 = Mã số 01 + Mã số 02 + Mã số 03 + Mã số 04 + Mã số 05 + Mã số 06 + Mã số 07" của hướng dẫn.

**21** 1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác · PDF ký số: mẫu tr. 611, hướng dẫn tr. 752-753 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thực chi để mua sắm, xây dựng TSCĐ hữu hình, TSCĐ vô hình, BĐSĐT, tiền thuê đất trả tiền một lần không đủ tiêu chuẩn ghi nhận là TSCĐ vô hình, tiền chi cho giai đoạn triển khai đã được vốn hóa thành TSCĐ vô hình, tiền chi cho hoạt động đầu tư xây dựng dở dang TSCĐ, BĐSĐT trong kỳ báo cáo. Chi phí sản xuất thử sau khi bù trừ với số tiền thu từ bán sản phẩm sản xuất thử của TSCĐ hình thành từ hoạt động XDCB được cộng vào chỉ tiêu này (nếu chi lớn hơn thu) hoặc trừ vào chỉ tiêu này (nếu chi nhỏ hơn thu). Chỉ tiêu này phản ánh cả số tiền đã thực trả để mua nguyên vật liệu, tài sản, sử dụng cho XDCB nhưng đến cu …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 21, chi): đối ứng nhóm TT99-222{211} + TT99-225{212} + TT99-228{213} + TT99-241{217} + TT99-252{2411, 2412, 2413, 2414} + TT99-232{21511} + TT99-234{215121} + TT99-236{2152} + TT99-237{2153} + TT99-B03DT{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 21.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 21.

**22** 2. Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác · PDF ký số: mẫu tr. 611, hướng dẫn tr. 753-754 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số tiền thuần đã thu từ việc thanh lý, nhượng bán TSCĐ hữu hình, TSCĐ vô hình, BĐSĐT (bao gồm BĐSĐT nắm giữ để cho thuê hoặc chờ tăng giá) trong kỳ báo cáo, kể cả số tiền thu hồi các khoản nợ phải thu liên quan trực tiếp tới việc thanh lý, nhượng bán TSCĐ và tài sản dài hạn khác. Chỉ tiêu này không bao gồm số thu bằng tài sản phi tiền tệ hoặc số tiền phải thu nhưng chưa thu được trong kỳ báo cáo từ việc thanh lý nhượng bán TSCĐ, BĐSĐT và tài sản dài hạn khác; Không bao gồm các khoản chi phí phi tiền tệ liên quan đến hoạt động thanh lý nhượng bán TSCĐ, BĐSĐT và giá trị còn lại của TSCĐ, BĐSĐT do đem đi góp vốn liên doanh, l …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 22): đối ứng nhóm (không)
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**23** 3. Tiền chi cho vay, mua các công cụ nợ của đơn vị khác · PDF ký số: mẫu tr. 611, hướng dẫn tr. 754-755 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã gửi vào ngân hàng có kỳ hạn trên 3 tháng, tiền đã chi cho bên khác vay, tiền chi của bên mua trong giao dịch mua bán lại trái phiếu Chính phủ và REPO chứng khoán, chi mua các công cụ nợ của đơn vị khác (trái phiếu, thương phiếu, cổ phiếu ưu đãi phân loại là nợ phải trả,...) vì mục đích đầu tư nắm giữ đến ngày đáo hạn trong kỳ báo cáo. Chỉ tiêu này không bao gồm tiền chi mua các công cụ nợ được coi là các khoản tương đương tiền và mua các công cụ nợ nắm giữ vì mục đích kinh doanh (kiếm lời từ chênh lệch giá mua, bán); Các khoản cho vay, mua các công cụ nợ đã trả bằng tài sản phi tiền tệ hoặc đảo nợ. Số liệu …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 23, chi): đối ứng nhóm TT99-123{1281, 1282, 1283, 1288} + TT99-125{trống} + TT99-265{trống} + TT99-164{171}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**24** 4. Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác · PDF ký số: mẫu tr. 611, hướng dẫn tr. 755 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu từ việc rút tiền gửi ngân hàng có kỳ hạn trên 3 tháng; Tiền thu của bên mua trong giao dịch mua bán lại trái phiếu Chính phủ và REPO chứng khoán; Tiền thu hồi lại gốc đã cho vay, gốc trái phiếu, cổ phiếu ưu đãi được phân loại là nợ phải trả và các công cụ nợ của đơn vị khác trong kỳ báo cáo. Chỉ tiêu này không bao gồm tiền thu từ bán các công cụ nợ được coi là các khoản tương đương tiền và bán các công cụ nợ được phân loại là chứng khoán kinh doanh; Không bao gồm các khoản thu hồi bằng tài sản phi tiền tệ hoặc chuyển công cụ nợ thành công cụ vốn của đơn vị khác. Số liệu để ghi vào chỉ tiêu này lấy từ sổ …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 24, thu): đối ứng nhóm TT99-123{1281, 1282, 1283, 1288} + TT99-125{trống} + TT99-265{trống} + TT99-164{171}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**25** 5. Tiền chi đầu tư góp vốn vào đơn vị khác · PDF ký số: mẫu tr. 611, hướng dẫn tr. 755-756 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã chi để đầu tư vào công cụ vốn của đơn vị khác trong kỳ báo cáo (kể cả tiền chi trả nợ để mua công cụ vốn từ kỳ trước), bao gồm tiền chi đầu tư vốn dưới hình thức mua cổ phiếu phổ thông có quyền biểu quyết, mua cổ phiếu ưu đãi được phân loại là vốn chủ sở hữu, góp vốn vào công ty con, công ty liên doanh, liên kết, đầu tư khác,... Chỉ tiêu này không bao gồm tiền chi mua cổ phiếu nắm giữ vì mục đích kinh doanh; Chi mua cổ phiếu ưu đãi được phân loại là nợ phải trả; Đầu tư vào đơn vị khác bằng tài sản phi tiền tệ; đầu tư dưới hình thức phát hành cổ phiếu hoặc trái phiếu; Chuyển công cụ nợ thành vốn góp hoặc còn …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 25, chi): đối ứng nhóm TT99-261{221} + TT99-262{222} + TT99-263{2281}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu tài khoản đối chiếu là phải trả người bán (hoặc phải thu khách hàng) cho khoản đầu tư; quy tắc chỉ nhận đối ứng là các tài khoản đầu tư, còn nguồn "trả nợ người bán cho tài sản đầu tư" chỉ áp cho mã 21 (investingAssets gồm TSCĐ, BĐSĐT, XDCB).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mở rộng nguồn "thanh toán qua phải trả/phải thu của giao dịch đầu tư tài chính" cho mã này: khoản trả 331 (hoặc thu 131) của chứng từ mua (bán) công cụ nợ / góp vốn vào mã này thay vì mã 02 (01).

**26** 6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác · PDF ký số: mẫu tr. 611, hướng dẫn tr. 756 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu hồi do bán lại hoặc thanh lý các khoản đầu tư vào đơn vị khác trong kỳ báo cáo (kể cả tiền thu nợ phải thu bán công cụ vốn từ kỳ trước, bán tranh ảnh, vật phẩm nắm giữ chờ tăng giá). Chỉ tiêu này không bao gồm tiền thu do bán cổ phiếu nắm giữ vì mục đích kinh doanh; Giá trị khoản đầu tư được thu hồi bằng tài sản phi tiền tệ, bằng công cụ nợ hoặc công cụ vốn của đơn vị khác hoặc chưa được thanh toán bằng tiền. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, sau khi đối chiếu với sổ kế toán các Tài kho …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 26, thu): đối ứng nhóm TT99-261{221} + TT99-262{222} + TT99-263{2281}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu tài khoản đối chiếu là phải thu khách hàng cho khoản đầu tư; quy tắc chỉ nhận đối ứng là các tài khoản đầu tư, còn nguồn "trả nợ người bán cho tài sản đầu tư" chỉ áp cho mã 21 (investingAssets gồm TSCĐ, BĐSĐT, XDCB).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mở rộng nguồn "thanh toán qua phải trả/phải thu của giao dịch đầu tư tài chính" cho mã này: khoản trả 331 (hoặc thu 131) của chứng từ mua (bán) công cụ nợ / góp vốn vào mã này thay vì mã 02 (01).

**27** 7. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia · PDF ký số: mẫu tr. 611, hướng dẫn tr. 756 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số tiền thu về các khoản tiền lãi cho vay, lãi tiền gửi có kỳ hạn, lãi trái phiếu, cổ tức và lợi nhuận nhận được từ đầu tư vốn vào các đơn vị khác trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản lãi, cổ tức nhận được bằng cổ phiếu hoặc bằng tài sản phi tiền tệ, các khoản lãi từ tiền gửi không kỳ hạn của doanh nghiệp tại các ngân hàng. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, sau khi đối chiếu với sổ kế toán Tài khoản 515 - Doanh thu hoạt động tài chính.»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 27, thu): đối ứng nhóm TT99-B02-22{515}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**30** Lưu chuyển tiền thuần từ hoạt động đầu tư · PDF ký số: mẫu tr. 611, hướng dẫn tr. 756-757 · **khớp**

- Hướng dẫn: «Mã số 30 = Mã số 21 + Mã số 22 + Mã số 23 + Mã số 24 + Mã số 25 + Mã số 26 + Mã số 27.»
- erp2: công thức ms_21+ms_22+ms_23+ms_24+ms_25+ms_26+ms_27
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 30 = Mã số 21 + Mã số 22 + Mã số 23 + Mã số 24 + Mã số 25 + Mã số 26 + Mã số 27" của hướng dẫn.

**31** 1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu · PDF ký số: mẫu tr. 611, hướng dẫn tr. 757-758 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu do các chủ sở hữu của doanh nghiệp góp vốn trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản vay và nợ thuê tài chính được chuyển thành vốn, khoản lợi nhuận sau thuế chưa phân phối chuyển thành vốn góp (kể cả trả cổ tức bằng cổ phiếu) hoặc nhận vốn góp của chủ sở hữu bằng tài sản phi tiền tệ. Đối với công ty cổ phần, chỉ tiêu này phản ánh số tiền đã thu do phát hành cổ phiếu phổ thông theo giá thực tế phát hành, kể cả tiền thu từ phát hành cổ phiếu ưu đãi được phân loại là vốn chủ sở hữu và phần quyền chọn của trái phiếu chuyển đổi nhưng không bao gồm số tiền đã thu do phát hành cổ phiếu ưu đãi đượ …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 31, thu): đối ứng nhóm TT99-411a{41111} + TT99-411b{41112} + TT99-412{4112} + TT99-414{4118}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**32** 2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu đã phát hành · PDF ký số: mẫu tr. 611, hướng dẫn tr. 758 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả do hoàn lại vốn góp cho các chủ sở hữu của doanh nghiệp dưới các hình thức hoàn trả bằng tiền hoặc mua lại cổ phiếu của chính mình bằng tiền để hủy bỏ hoặc sử dụng cổ phiếu quỹ làm cổ phiếu thưởng trong kỳ báo cáo theo quy định của pháp luật. Chỉ tiêu này không bao gồm các khoản trả lại cổ phiếu ưu đãi được phân loại là nợ phải trả, vốn góp của chủ sở hữu bằng tài sản phi tiền tệ. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, sau khi đối chiếu với sổ kế toán các Tài khoản 411 - Vốn đầu tư của chủ s …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 32, chi): đối ứng nhóm TT99-411a{41111} + TT99-411b{41112} + TT99-415{419} + TT99-412{4112}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**33** 3. Tiền thu từ đi vay · PDF ký số: mẫu tr. 611, hướng dẫn tr. 758-759 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã nhận được trong kỳ do doanh nghiệp đi vay các tổ chức tài chính, tín dụng và các đối tượng khác trong kỳ báo cáo, kể cả vay dưới hình thức phát hành trái phiếu thông thường hoặc trái phiếu chuyển đổi hoặc phát hành cổ phiếu ưu đãi được phân loại là nợ phải trả. Chỉ tiêu này cũng bao gồm số tiền bên bán nhận được trong giao dịch mua bán lại trái phiếu Chính phủ và các giao dịch Repo chứng khoán khác. Chỉ tiêu này không bao gồm các khoản đi vay bằng tài sản phi tiền tệ hoặc nợ thuê tài chính. Trường hợp vay dưới hình thức phát hành trái phiếu thường, chỉ tiêu này phản ánh tổng số tiền đã nhận được trong kỳ (b …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 33, thu): đối ứng nhóm TT99-321{3411, 3412[C], 3431[C]} + TT99-339{trống} + TT99-340{3432} + TT99-341{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 33.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 33.

**34** 4. Tiền trả nợ gốc vay · PDF ký số: mẫu tr. 611, hướng dẫn tr. 760 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả về khoản nợ gốc vay, kể cả tiền trả nợ gốc trái phiếu thông thường, trái phiếu chuyển đổi hoặc cổ phiếu ưu đãi được phân loại là nợ phải trả trong kỳ báo cáo. Chỉ tiêu này cũng bao gồm số tiền bên bán đã trả lại cho bên mua trong giao dịch mua bán lại trái phiếu Chính phủ và các giao dịch Repo chứng khoán khác. Chỉ tiêu này không bao gồm các khoản trả gốc vay bằng tài sản phi tiền tệ hoặc chuyển nợ vay thành vốn góp. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, sổ kế toán các tài khoản phải thu (phần tiền trả nợ vay từ tiền thu cá …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 34, chi): đối ứng nhóm (không), tài khoản 3411, 3431
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 34.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 34.

**35** 5. Tiền trả nợ gốc thuê tài chính · PDF ký số: mẫu tr. 612, hướng dẫn tr. 760 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả về khoản nợ thuê tài chính trong kỳ báo cáo. Chỉ tiêu không bao gồm khoản trả nợ thuê tài chính bằng tài sản phi tiền tệ hoặc chuyển nợ thuê tài chính thành vốn góp. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, sổ kế toán các tài khoản phải thu (chi tiết tiền trả nợ thuê tài chính từ tiền thu các khoản phải thu), sau khi đối chiếu với sổ kế toán Tài khoản 3412 - Nợ thuê tài chính trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 35, chi): đối ứng nhóm (không), tài khoản 3412
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**36** 6. Cổ tức, lợi nhuận đã trả cho chủ sở hữu · PDF ký số: mẫu tr. 612, hướng dẫn tr. 760-761 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền cổ tức và lợi nhuận đã trả cho các chủ sở hữu của doanh nghiệp (kể cả số thuế thu nhập cá nhân đã nộp thay cho chủ sở hữu) trong kỳ báo cáo. Chỉ tiêu này không bao gồm khoản lợi nhuận được chuyển thành vốn góp của chủ sở hữu, trả cổ tức bằng cổ phiếu hoặc trả bằng tài sản phi tiền tệ và các khoản lợi nhuận đã dùng để trích lập các quỹ. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, sau khi đối chiếu với sổ kế toán các Tài khoản 421 - Lợi nhuận sau thuế chưa phân phối, Tài khoản 332 - Phải trả cổ tức, lợi n …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 36, chi): đối ứng nhóm TT99-420a{4211} + TT99-420b{4212} + TT99-313{332}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**40** Lưu chuyển tiền thuần từ hoạt động tài chính · PDF ký số: mẫu tr. 612, hướng dẫn tr. 761 · **khớp**

- Hướng dẫn: «Mã số 40 = Mã số 31 + Mã số 32 + Mã số 33 + Mã số 34 + Mã số 35 + Mã số 36.»
- erp2: công thức ms_31+ms_32+ms_33+ms_34+ms_35+ms_36
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 40 = Mã số 31 + Mã số 32 + Mã số 33 + Mã số 34 + Mã số 35 + Mã số 36" của hướng dẫn.

**50** Lưu chuyển tiền thuần trong kỳ (50 = 20+30+40) · PDF ký số: mẫu tr. 612, hướng dẫn tr. 761 · **khớp**

- Hướng dẫn: «Mã số 50 = Mã số 20 + Mã số 30 + Mã số 40.»
- erp2: công thức ms_20+ms_30+ms_40
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 50 = Mã số 20 + Mã số 30 + Mã số 40" của hướng dẫn.

**60** Tiền và tương đương tiền đầu kỳ · PDF ký số: mẫu tr. 612, hướng dẫn tr. 761 · **khớp** (đã sửa, nhóm 5: mã 60 bằng mã 110 của B01 tại ngày trước kỳ)

- Hướng dẫn: «được lập căn cứ vào số liệu chỉ tiêu "Tiền và tương đương tiền" đầu kỳ báo cáo (Mã số 110, cột "Số đầu kỳ" trên Báo cáo tình hình tài chính).»
- erp2: số dư đầu kỳ (Nợ trừ Có) của nhóm TT99-111{111, 112, 113} + TT99-112{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 60.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 60.

**61** Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ · PDF ký số: mẫu tr. 612, hướng dẫn tr. 761-762 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số chênh lệch tỷ giá hối đoái do đánh giá lại số dư cuối kỳ của tiền và các khoản tương đương tiền bằng ngoại tệ, vàng tiền tệ (Mã số 110 của Báo cáo tình hình tài chính) tại thời điểm kết thúc kỳ kế toán. Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các Tài khoản 111 - Tiền mặt, Tài khoản 112 - Tiền gửi không kỳ hạn, Tài khoản 113 - Tiền đang chuyển, Tài khoản 128 - Đầu tư nắm giữ đến ngày đáo hạn và các tài khoản liên quan (chi tiết các khoản thỏa mãn định nghĩa là tương đương tiền), sau khi đối chiếu với sổ kế toán chi tiết Tài khoản 515 - Doanh thu hoạt động tài chính hoặc Tài khoản 635 - Chi phí tài chí …»
- erp2: tt99.fxRevaluation: scope="cash"; kind="net"
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 61.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 61.

**70** Tiền và tương đương tiền cuối kỳ (70 = 50+60+61) · PDF ký số: mẫu tr. 612, hướng dẫn tr. 762 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số liệu chỉ tiêu "Tiền và tương đương tiền" cuối kỳ báo cáo (Mã số 110, cột "Số cuối kỳ" trên Báo cáo tình hình tài chính). Chỉ tiêu này bằng số "Tổng cộng" của các chỉ tiêu Mã số 50, 60 và 61 và bằng chỉ tiêu Mã số 110 trên Báo cáo tình hình tài chính kỳ đó. Mã số 70 = Mã số 50 + Mã số 60 + Mã số 61.»
- erp2: công thức ms_50+ms_60+ms_61
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 70 = Mã số 50 + Mã số 60 + Mã số 61" của hướng dẫn.

### TT133 · B01a-DNN

**110** I. Tiền và các khoản tương đương tiền · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn gốc trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là tổng số dư Nợ của các TK 111, 112, số dư Nợ chi tiết của TK 1281 (chi tiết các khoản tiền gửi có kỳ hạn gốc không quá 3 tháng) và TK 1288 (chi tiết các khoản đủ tiêu chuẩn phân loại là tương đương tiền). Ngoài ra, trong quá trình lập báo cáo, nếu nhận thấy các khoản mục được phản ánh ở các tài khoản khác thỏa mãn định nghĩa tương tương tiền thì kế toán được phép trình bày trong chỉ tiêu này. Các khoản tương đương tiền có thể bao gồm: Kỳ phiếu ngân hàng, tín phiếu kho bạc,... Các khoản trước đây được phân loại là tương đương tiền nhưng quá hạn chưa thu hồi được phải chuyển sang trình bày tại các chỉ tiêu khác …»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-110{1111[N], 1112[N], 1121[N], 1122[N]}
- Vì sao lệch trước khi sửa: Hướng dẫn: 111, 112, 1281 chi tiết kỳ hạn gốc không quá 3 tháng, 1288 chi tiết đủ tiêu chuẩn tương đương tiền. Nhóm TT133-110 chỉ có 111, 112; 1281 và 1288 vào mã 122.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như TT99 B01 mã 112: kỳ hạn gốc từ ngày bắt đầu và đáo hạn trên tài khoản chi tiết 1281, cờ trên 1288.

**120** II. Đầu tư tài chính · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 120 = Mã số 121+ Mã số 122 + Mã số 123 + Mã số 124.»
- erp2: công thức ms_121+ms_122+ms_123+ms_124
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 120 = Mã số 121+ Mã số 122 + Mã số 123 + Mã số 124" của hướng dẫn.

**121** 1. Chứng khoán kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 121.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-121{121[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**122** 2. Đầu tư nắm giữ đến ngày đáo hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn gốc trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các TK 1281, 1288.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-123{1281[N], 1288[N]} + TT133-253{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: 1281, 1288 chi tiết (không phải tương đương tiền). Nhóm TT133-123 nhận toàn bộ 1281, 1288, kể cả phần tương đương tiền đã thuộc mã 110.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Trừ phần tương đương tiền (mã 110).

**123** 3. Đầu tư góp vốn vào đơn vị khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 228.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-251{2281[N], 2288[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**124** 4. Dự phòng tổn thất đầu tư tài chính (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của các TK 2291, 2292 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-122{2291[C]} + TT133-252{2292[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**130** III. Các khoản phải thu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 130 = Mã số 131 + Mã số 132 + Mã số 133 + Mã số 134 + Mã số 135 + Mã số 136.»
- erp2: công thức ms_131+ms_132+ms_133+ms_134+ms_135+ms_136
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 130 = Mã số 131 + Mã số 132 + Mã số 133 + Mã số 134 + Mã số 135 + Mã số 136" của hướng dẫn.

**131** 1. Phải thu của khách hàng · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của TK 131 mở theo từng khách hàng.»
- erp2: fs.partyBalance: nhóm TT133-131{131}; side="debit"; term="all"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**132** 2. Trả trước cho người bán · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của TK 331 mở theo từng người bán.»
- erp2: fs.partyBalance: nhóm TT133-411{331}; side="debit"; term="all"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**133** 3. Vốn kinh doanh ở đơn vị trực thuộc · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ của TK 1361.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-213{1361[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**134** 4. Phải thu khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các TK 1288 (phải thu về cho vay), 1368, 1386, 1388, 334, 338, 141.»
- erp2: fs.balanceBySide: nhóm TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-214{trống} + TT133-414{334} + TT133-415{335[C], 3368[C], 3381, 3382, 3383, 3384, 3385, 3386, 3387, 3388} + TT133-424{trống}; side="debit"
- Vì sao lệch trước khi sửa: Hướng dẫn: dư Nợ chi tiết 1288 (phải thu về cho vay), 1368, 1386, 1388, 334, 338, 141. Nhóm TT133-214/424 để lấy 1288 trống, nên 1288 cho vay không vào mã này; ngược lại dư Nợ lấy cả nhóm TT133-415 nên cộng thêm 335 và 3368 (tài khoản chỉ có dư Có) mà hướng dẫn không nêu.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dùng tham số nhóm bên Nợ riêng cho mã 134: 1288 (cho vay), 1368, 1386, 1388, 334, 338, 141 (không dùng chung nhóm bên Có).

**135** 5. Tài sản thiếu chờ xử lý · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ TK 1381.»
- erp2: fs.balanceBySide: nhóm TT133-134{1381}; side="debit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**136** 6. Dự phòng phải thu khó đòi (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 2293 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-135{2293[C]} + TT133-215{trống}
- Vì sao khớp: Hướng dẫn: dư Có 2293, ghi số âm. Nhóm TT133-135 có 2293. B01a không tách ngắn/dài nên nhóm TT133-215 trống không ảnh hưởng.

**140** IV. Hàng tồn kho · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 140 = Mã số 141 + Mã số 142.»
- erp2: công thức ms_141+ms_142
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 140 = Mã số 141 + Mã số 142" của hướng dẫn.

**141** 1. Hàng tồn kho · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của các TK 151, 152, 153, 154, 155, 156, 157.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-141{151[N], 152[N], 153[N], 154[N], 155[N], 156[N], 157[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**142** 2. Dự phòng giảm giá hàng tồn kho (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 2294 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-142{2294[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**150** V. Tài sản cố định · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 150 = Mã số 151 + Mã số 152.»
- erp2: công thức ms_151+ms_152
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 150 = Mã số 151 + Mã số 152" của hướng dẫn.

**151** - Nguyên giá · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 211.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-221{2111[N], 2112[N], 2113[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**152** - Giá trị hao mòn lũy kế (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của các TK 2141, 2142, 2143 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-222{2141[C], 2142[C], 2143[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**160** VI. Bất động sản đầu tư · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 160 = Mã số 161 + Mã số 162.»
- erp2: công thức ms_161+ms_162
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 160 = Mã số 161 + Mã số 162" của hướng dẫn.

**161** - Nguyên giá · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để phản ánh vào chỉ tiêu này là số dư Nợ của TK 217.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-231{217[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**162** - Giá trị hao mòn lũy kế (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 2147 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-232{2147[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**170** VII. XDCB dở dang · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 241.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-240{2411[N], 2412[N], 2413[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**180** VIII. Tài sản khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 180 = Mã số 181 + Mã số 182.»
- erp2: công thức ms_181+ms_182
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 180 = Mã số 181 + Mã số 182" của hướng dẫn.

**181** 1. Thuế GTGT được khấu trừ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu “Thuế giá trị gia tăng được khấu trừ” căn cứ vào số dư Nợ của TK 133.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-151{1331[N], 1332[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**182** 2. Tài sản khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết các TK 242, 333.»
- erp2: fs.balanceBySide: nhóm TT133-152{242[N]} + TT133-260{trống} + TT133-413{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339}; side="debit"
- Vì sao khớp: Hướng dẫn: dư Nợ chi tiết 242 và 333. Nhóm TT133-152 (242), TT133-413 (333x) dư Nợ. B01a không tách ngắn/dài nên nhóm TT133-260 trống không ảnh hưởng.

**200** TỔNG CỘNG TÀI SẢN · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 200 = Mã số 110 + Mã số 120 + Mã số 130 + Mã số 140 + Mã số 150 + Mã số 160 + Mã số 170 + Mã số 180.»
- erp2: công thức ms_110+ms_120+ms_130+ms_140+ms_150+ms_160+ms_170+ms_180
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 200 = Mã số 110 + Mã số 120 + Mã số 130 + Mã số 140 + Mã số 150 + Mã số 160 + Mã số 170 + Mã số 180" của hướng dẫn.

**300** I. Nợ phải trả · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 300 = Mã số 311 + Mã số 312 + Mã số 313 + Mã số 314 + Mã số 315 + Mã số 316 + Mã số 317 + Mã số 318 + Mã số 319 + Mã số 320»
- erp2: công thức ms_311+ms_312+ms_313+ms_314+ms_315+ms_316+ms_317+ms_318+ms_319+ms_320
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 300 = Mã số 311 + Mã số 312 + Mã số 313 + Mã số 314 + Mã số 315 + Mã số 316 + Mã số 317 + Mã số 318 + Mã số 319 + Mã số 320" của hướng dẫn.

**311** 1. Phải trả người bán · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Có chi tiết của TK 331 mở cho từng người bán.»
- erp2: fs.partyBalance: nhóm TT133-411{331}; side="credit"; term="all"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có khớp "số dư Có".

**312** 2. Người mua trả tiền trước · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Có chi tiết của TK 131 mở cho từng khách hàng.»
- erp2: fs.partyBalance: nhóm TT133-131{131}; side="credit"; term="all"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có khớp "số dư Có".

**313** 3. Thuế và các khoản phải nộp Nhà nước · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Có chi tiết của TK 333.»
- erp2: fs.balanceBySide: nhóm TT133-413{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339}; side="credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có khớp "số dư Có".

**314** 4. Phải trả người lao động · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của TK 334.»
- erp2: fs.balanceBySide: nhóm TT133-414{334}; side="credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có khớp "số dư Có".

**315** 5. Phải trả khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của các TK 335, 3368, 338, 1388.»
- erp2: fs.balanceBySide: nhóm TT133-415{335[C], 3368[C], 3381, 3382, 3383, 3384, 3385, 3386, 3387, 3388} + TT133-424{trống} + TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-134{1381} + TT133-214{trống} + TT133-260{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: dư Có chi tiết 335, 3368, 338, 1388. Nhóm dùng chung với mã 134 nên bên Có cộng thêm 1368, 1386, 141, 1381 mà hướng dẫn không nêu.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dùng tham số nhóm bên Có riêng: 335, 3368, 338, 1388.

**316** 6. Vay và nợ thuê tài chính · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 4: cờ theo bản chất trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của TK 341, 4111 (cổ phiếu ưu đãi được phân loại là nợ phải trả).»
- erp2: fs.balanceBySide: nhóm TT133-416{3411[C], 3412[C]} + TT133-425{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: dư Có chi tiết 341 và 4111 (cổ phiếu ưu đãi phân loại là nợ phải trả). Nhóm TT133-425 trống nên 4111 không vào.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Cờ phân loại nợ phải trả trên tài khoản chi tiết 4111; cờ bật thì chuyển từ mã 411.

**317** 7. Phải trả nội bộ về vốn kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của TK 3361. Khi đơn vị cấp trên lập Báo cáo tình hình tài chính tổng hợp toàn doanh nghiệp, chỉ tiêu này được bù trừ với chỉ tiêu “Vốn kinh doanh ở đơn vị trực thuộc” (Mã số 133) trên Báo cáo tình hình tài chính của đơn vị cấp trên.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-423{3361[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**318** 8. Dự phòng phải trả · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có của TK 352.»
- erp2: fs.balanceBySide: nhóm TT133-417{3521[C], 3522[C], 3524[C]} + TT133-426{trống}; side="credit"
- Vì sao khớp: Hướng dẫn: dư Có 352. Nhóm TT133-417 gồm 3521, 3522, 3524; B01a không tách nên nhóm TT133-426 trống không ảnh hưởng.

**319** 9. Quỹ khen thưởng, phúc lợi · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 353.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-418{3531[C], 3532[C], 3533[C], 3534[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**320** 10. Quỹ phát triển khoa học và công nghệ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 356.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-427{3561[C], 3562[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**400** II. Vốn chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 400 = Mã số 411 + Mã số 412 + Mã số 413 + Mã số 414 + Mã số 415 + Mã số 416 + Mã số 417»
- erp2: công thức ms_411+ms_412+ms_413+ms_414+ms_415+ms_416+ms_417
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 400 = Mã số 411 + Mã số 412 + Mã số 413 + Mã số 414 + Mã số 415 + Mã số 416 + Mã số 417" của hướng dẫn.

**411** 1. Vốn góp của chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 4111.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-511{4111[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**412** 2. Thặng dư vốn cổ phần · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 4112. Nếu TK 4112 có số dư Nợ thì chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-512{4112}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**413** 3. Vốn khác của chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có TK 4118.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-513{4118[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**414** 4. Cổ phiếu quỹ (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 419 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-514{419[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Nợ".

**415** 5. Chênh lệch tỷ giá hối đoái · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Trường hợp đơn vị sử dụng đồng tiền khác Đồng Việt Nam làm đơn vị tiền tệ trong kế toán, chỉ tiêu này phản ánh khoản chênh lệch tỷ giá hối đoái do chuyển đổi Báo cáo tài chính sang Đồng Việt Nam.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-515{413}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "hướng dẫn".

**416** 6. Các quỹ thuộc vốn chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có TK 418.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-516{418[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**417** 7. Lợi nhuận sau thuế chưa phân phối · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 421. Trường hợp TK 421 có số dư Nợ thì số liệu chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: công thức h417a_ad+h417a_u+h417b_ad+h417b_u
- Vì sao khớp: Hướng dẫn: dư Có 421, dư Nợ ghi số âm. erp2 = dư Có đảo dấu của 4211 (năm trước) và 4212 (năm nay) + lợi nhuận chưa kết chuyển của năm trước và năm nay: đủ cả 421, đúng dấu.

**500** TỔNG CỘNG NGUỒN VỐN · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 500 = Mã số 300 + Mã số 400. Chỉ tiêu “Tổng cộng Tài sản = Mã số 200” | Chỉ tiêu “Tổng cộng Nguồn vốn = Mã số 500”»
- erp2: công thức ms_300+ms_400
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 500 = Mã số 300 + Mã số 400" của hướng dẫn.

### TT133 · B01b-DNN

**100** A. TÀI SẢN NGẮN HẠN · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 100 = Mã số 110 + Mã số 120 + Mã số 130 + Mã số 140 + Mã số 150.»
- erp2: công thức ms_110+ms_120+ms_130+ms_140+ms_150
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 100 = Mã số 110 + Mã số 120 + Mã số 130 + Mã số 140 + Mã số 150" của hướng dẫn.

**110** I. Tiền và các khoản tương đương tiền · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn gốc trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là tổng số dư Nợ của các TK 111, 112, số dư Nợ chi tiết của TK 1281 (chi tiết các khoản tiền gửi có kỳ hạn gốc không quá 3 tháng) và TK 1288 (chi tiết các khoản đủ tiêu chuẩn phân loại là tương đương tiền). Ngoài ra, trong quá trình lập báo cáo, nếu nhận thấy các khoản mục được phản ánh ở các tài khoản khác thỏa mãn định nghĩa tương đương tiền thì kế toán được phép trình bày trong chỉ tiêu này. Các khoản tương đương tiền có thể bao gồm: Kỳ phiếu ngân hàng, tín phiếu kho bạc,... Các khoản trước đây được phân loại là tương đương tiền nhưng quá hạn chưa thu hồi được phải chuyển sang trình bày tại các chỉ tiêu khác …»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-110{1111[N], 1112[N], 1121[N], 1122[N]}
- Vì sao lệch trước khi sửa: Như B01a mã 110: nhóm TT133-110 thiếu 1281 gốc ≤ 3 tháng và 1288 tương đương tiền.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B01a mã 110.

**120** II. Đầu tư tài chính ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 120 = Mã số 121+ Mã số 122 + Mã số 123.»
- erp2: công thức ms_121+ms_122+ms_123
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 120 = Mã số 121+ Mã số 122 + Mã số 123" của hướng dẫn.

**121** 1. Chứng khoán kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 121.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-121{121[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**122** 2. Dự phòng giảm giá chứng khoán kinh doanh (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 2291 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-122{2291[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**123** 3. Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của TK 1281, 1288.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-123{1281[N], 1288[N]}
- Vì sao lệch trước khi sửa: Hướng dẫn: 1281, 1288 kỳ hạn còn lại không quá 12 tháng. Nhóm TT133-123 nhận toàn bộ; mã 253 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**130** III. Các khoản phải thu ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 130 = Mã số 131 + Mã số 132 + Mã số 133 + Mã số 134 + Mã số 135»
- erp2: công thức ms_131+ms_132+ms_133+ms_134+ms_135
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 130 = Mã số 131 + Mã số 132 + Mã số 133 + Mã số 134 + Mã số 135" của hướng dẫn.

**131** 1. Phải thu ngắn hạn của khách hàng · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của TK 131 mở theo từng khách hàng.»
- erp2: fs.partyBalance: nhóm TT133-131{131}; side="debit"; term="short"
- Vì sao lệch trước khi sửa: Hướng dẫn: 131 chi tiết ngắn hạn. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn nhiều kỳ trả bị coi như đến hạn ở kỳ sớm nhất; không có ngày đến hạn thì tính ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo từng dòng sổ cái có due_date (gl_entries.due_date) hoặc theo lịch trả của hoá đơn, không gom MIN theo chứng từ; kỳ hạn còn lại tính từ ngày báo cáo.

**132** 2. Trả trước cho người bán ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của TK 331 mở theo từng người bán.»
- erp2: fs.partyBalance: nhóm TT133-411{331}; side="debit"; term="short"
- Vì sao lệch trước khi sửa: Hướng dẫn: trả trước cho người bán ngắn hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh toán ứng trước hiện không có ngày giao nhận, nên không có dữ liệu để tách.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm ngày dự kiến giao nhận / cung cấp trên chứng từ ứng trước (hoặc trên tài khoản chi tiết) và tách theo kỳ hạn còn lại; thiếu thì ngắn hạn, kèm cảnh báo.

**133** 3. Phải thu ngắn hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các TK 1288 (chi tiết cho vay), 1368, 1386, 1388, 334, 338, 141.»
- erp2: fs.balanceBySide: nhóm TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-414{334} + TT133-415{335[C], 3368[C], 3381, 3382, 3383, 3384, 3385, 3386, 3387, 3388}; side="debit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. Ngoài ra bên Nợ cộng thêm 335 và 3368 mà hướng dẫn không nêu; 1288 cho vay không vào.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo. Tham số nhóm bên Nợ riêng (xem B01a mã 134).

**134** 4. Tài sản thiếu chờ xử lý · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ TK 1381.»
- erp2: fs.balanceBySide: nhóm TT133-134{1381}; side="debit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**135** 5. Dự phòng phải thu ngắn hạn khó đòi (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của TK 2293, chi tiết dự phòng cho các khoản phải thu ngắn hạn khó đòi và đuợc ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-135{2293[C]}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. (2293 ngắn hạn).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**140** IV. Hàng tồn kho · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 140 = Mã số 141 + Mã số 142.»
- erp2: công thức ms_141+ms_142
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 140 = Mã số 141 + Mã số 142" của hướng dẫn.

**141** 1. Hàng tồn kho · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của các TK 151, 152, 153, 154, 155, 156, 157.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-141{151[N], 152[N], 153[N], 154[N], 155[N], 156[N], 157[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**142** 2. Dự phòng giảm giá hàng tồn kho (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 2294 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-142{2294[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**150** V. Tài sản ngắn hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 150 = Mã số 151 + Mã số 152.»
- erp2: công thức ms_151+ms_152
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 150 = Mã số 151 + Mã số 152" của hướng dẫn.

**151** 1. Thuế GTGT được khấu trừ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ của TK 133.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-151{1331[N], 1332[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**152** 2. Tài sản ngắn hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn gốc trên tài khoản chi tiết)

- Hướng dẫn: «Số liệu ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của các TK 242, 333.»
- erp2: fs.balanceBySide: nhóm TT133-152{242[N]} + TT133-413{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339}; side="debit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 242, 333 (dư Nợ). Nhóm mã 260 trống nên toàn bộ vào mã 152; 242 tách theo kỳ hạn gốc, 333 theo kỳ hạn còn lại.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem TT99 B01 mã 161 (242) và mã 214 (333).

**200** B. TÀI SẢN DÀI HẠN · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 200 = Mã số 210 + Mã số 220 + Mã số 230 + Mã số 240 + Mã số 250 + Mã số 260.»
- erp2: công thức ms_210+ms_220+ms_230+ms_240+ms_250+ms_260
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 200 = Mã số 210 + Mã số 220 + Mã số 230 + Mã số 240 + Mã số 250 + Mã số 260" của hướng dẫn.

**210** I. Các khoản phải thu dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 210 = Mã số 211 + Mã số 212 + Mã số 213 + Mã số 214 + Mã số 215.»
- erp2: công thức ms_211+ms_212+ms_213+ms_214+ms_215
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 210 = Mã số 211 + Mã số 212 + Mã số 213 + Mã số 214 + Mã số 215" của hướng dẫn.

**211** 1. Phải thu dài hạn của khách hàng · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của TK 131 mở theo từng khách hàng.»
- erp2: fs.partyBalance: nhóm TT133-131{131}; side="debit"; term="long"
- Vì sao lệch trước khi sửa: Hướng dẫn: 131 chi tiết dài hạn. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn nhiều kỳ trả bị coi như đến hạn ở kỳ sớm nhất; không có ngày đến hạn thì tính ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo từng dòng sổ cái có due_date (gl_entries.due_date) hoặc theo lịch trả của hoá đơn, không gom MIN theo chứng từ; kỳ hạn còn lại tính từ ngày báo cáo.

**212** 2. Trả trước cho người bán dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Nợ chi tiết của TK 331 mở theo từng người bán.»
- erp2: fs.partyBalance: nhóm TT133-411{331}; side="debit"; term="long"
- Vì sao lệch trước khi sửa: Hướng dẫn: trả trước cho người bán dài hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh toán ứng trước hiện không có ngày giao nhận, nên không có dữ liệu để tách.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm ngày dự kiến giao nhận / cung cấp trên chứng từ ứng trước (hoặc trên tài khoản chi tiết) và tách theo kỳ hạn còn lại; thiếu thì ngắn hạn, kèm cảnh báo.

**213** 3. Vốn kinh doanh ở đơn vị trực thuộc · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ của TK 1361.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-213{1361[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**214** 4. Phải thu dài hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của các TK 1288 (chi tiết cho vay), 1368, 1386, 1388, 334, 338, 141.»
- erp2: fs.balanceBySide: nhóm TT133-214{trống} + TT133-424{trống}; side="debit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (1288 cho vay, 1368, 1386, 1388, 334, 338, 141).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**215** 5. Dự phòng phải thu dài hạn khó đòi (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết của TK 2293, chi tiết dự phòng cho các khoản phải thu dài hạn khó đòi và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-215{trống}
- Vì sao lệch trước khi sửa: Dự phòng theo tài khoản được dự phòng: hướng dẫn nêu dự phòng "cho các khoản" của dòng ngắn hạn hoặc dài hạn tương ứng. Dòng chính chưa tách kỳ hạn nên nhóm dự phòng của dòng đối ứng để trống. (2293 dài hạn).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Dự phòng nhận kỳ hạn của tài sản được dự phòng qua liên kết "dự phòng cho tài khoản…" (mục 5.4); sau khi dòng chính tách được thì dự phòng tách theo.

**220** II. Tài sản cố định · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 220 = Mã số 221 + Mã số 222.»
- erp2: công thức ms_221+ms_222
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 220 = Mã số 221 + Mã số 222" của hướng dẫn.

**221** - Nguyên giá · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 211.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-221{2111[N], 2112[N], 2113[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**222** - Giá trị hao mòn lũy kế (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của các TK 2141, 2142, 2143 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-222{2141[C], 2142[C], 2143[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**230** III. Bất động sản đầu tư · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 230 = Mã số 231 + Mã số 232.»
- erp2: công thức ms_231+ms_232
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 230 = Mã số 231 + Mã số 232" của hướng dẫn.

**231** - Nguyên giá · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để phản ánh vào chỉ tiêu này là số dư Nợ của TK 217.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-231{217[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**232** - Giá trị hao mòn lũy kế (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 2147 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-232{2147[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**240** IV. Xây dựng cơ bản dở dang · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 241.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-240{2411[N], 2412[N], 2413[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**250** V. Đầu tư tài chính dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 250 = Mã số 251 + Mã số 252 + Mã số 253.»
- erp2: công thức ms_251+ms_252+ms_253
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 250 = Mã số 251 + Mã số 252 + Mã số 253" của hướng dẫn.

**251** 1. Đầu tư góp vốn vào đơn vị khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của TK 228.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-251{2281[N], 2288[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Nợ khớp "số dư Nợ".

**252** 2. Dự phòng tổn thất đầu tư vào đơn vị khác (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 2292 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-252{2292[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); hướng dẫn ghi số dư Có bằng số âm, erp2 lấy Nợ trừ Có nên dư Có ra số âm, đúng dấu.

**253** 3. Đầu tư nắm giữ đến ngày đáo hạn dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ chi tiết của các TK 1281, 1288.»
- erp2: số dư cuối kỳ (Nợ trừ Có) của nhóm TT133-253{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (1281, 1288).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**260** VI. Tài sản dài hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Nợ chi tiết của TK 242, 333.»
- erp2: fs.balanceBySide: nhóm TT133-260{trống}; side="debit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (242, 333).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem mã 152.

**300** TỔNG CỘNG TÀI SẢN · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 300 = Mã số 100 + Mã số 200.»
- erp2: công thức ms_100+ms_200
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 300 = Mã số 100 + Mã số 200" của hướng dẫn.

**400** C. NỢ PHẢI TRẢ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 400 = Mã số 410 + Mã số 420.»
- erp2: công thức ms_410+ms_420
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 400 = Mã số 410 + Mã số 420" của hướng dẫn.

**410** I. Nợ ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 410 = Mã số 411 + Mã số 412 + Mã số 413 + Mã số 414 + Mã số 415 + Mã số 416 + Mã số 417 + Mã số 418.»
- erp2: công thức ms_411+ms_412+ms_413+ms_414+ms_415+ms_416+ms_417+ms_418
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 410 = Mã số 411 + Mã số 412 + Mã số 413 + Mã số 414 + Mã số 415 + Mã số 416 + Mã số 417 + Mã số 418" của hướng dẫn.

**411** 1. Phải trả người bán ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Có chi tiết của TK 331 mở cho từng người bán.»
- erp2: fs.partyBalance: nhóm TT133-411{331}; side="credit"; term="short"
- Vì sao lệch trước khi sửa: Hướng dẫn: dư Có chi tiết 331 ngắn hạn. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn nhiều kỳ trả bị coi như đến hạn ở kỳ sớm nhất; không có ngày đến hạn thì tính ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo từng dòng sổ cái có due_date (gl_entries.due_date) hoặc theo lịch trả của hoá đơn, không gom MIN theo chứng từ; kỳ hạn còn lại tính từ ngày báo cáo.

**412** 2. Người mua trả tiền trước ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Có chi tiết của TK 131 mở cho từng khách hàng.»
- erp2: fs.partyBalance: nhóm TT133-131{131}; side="credit"; term="short"
- Vì sao lệch trước khi sửa: Hướng dẫn: người mua trả tiền trước ngắn hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh toán ứng trước hiện không có ngày giao nhận, nên không có dữ liệu để tách.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm ngày dự kiến giao nhận / cung cấp trên chứng từ ứng trước (hoặc trên tài khoản chi tiết) và tách theo kỳ hạn còn lại; thiếu thì ngắn hạn, kèm cảnh báo.

**413** 3. Thuế và các khoản phải nộp Nhà nước · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Có chi tiết của TK 333.»
- erp2: fs.balanceBySide: nhóm TT133-413{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn mã 413 là thuế phải nộp; B01b không có dòng 333 dài hạn riêng (333 dư Nợ dài hạn nằm ở mã 260). Không có dữ liệu kỳ hạn nộp.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem TT99 mã 314.

**414** 4. Phải trả người lao động · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của TK 334.»
- erp2: fs.balanceBySide: nhóm TT133-414{334}; side="credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có khớp "số dư Có".

**415** 5. Phải trả ngắn hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của các TK 335, 3368, 338, 1388.»
- erp2: fs.balanceBySide: nhóm TT133-415{335[C], 3368[C], 3381, 3382, 3383, 3384, 3385, 3386, 3387, 3388} + TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-134{1381}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. Ngoài ra bên Có cộng thêm 1368, 1386, 141, 1381 mà hướng dẫn không nêu (nhóm dùng chung với mã 133).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo. Tham số nhóm bên Có riêng: 335, 3368, 338, 1388.

**416** 6. Vay và nợ thuê tài chính ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của TK 341.»
- erp2: fs.balanceBySide: nhóm TT133-416{3411[C], 3412[C]}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: vay ngắn hạn. Nhóm mã 425 trống nên toàn bộ 3411, 3412 vào mã 416.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem TT99 mã 321.

**417** 7. Dự phòng phải trả ngắn hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của TK 352.»
- erp2: fs.balanceBySide: nhóm TT133-417{3521[C], 3522[C], 3524[C]}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn: 352 ngắn hạn. Nhóm mã 426 trống.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem TT99 mã 322.

**418** 8. Quỹ khen thưởng, phúc lợi · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 353.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-418{3531[C], 3532[C], 3533[C], 3534[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**420** II. Nợ dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 420 = Mã số 421 + Mã số 422 + Mã số 423 + Mã số 424 + Mã số 425 + Mã số 426 + Mã số 427.»
- erp2: công thức ms_421+ms_422+ms_423+ms_424+ms_425+ms_426+ms_427
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 420 = Mã số 421 + Mã số 422 + Mã số 423 + Mã số 424 + Mã số 425 + Mã số 426 + Mã số 427" của hướng dẫn.

**421** 1. Phải trả người bán dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào tổng số dư Có chi tiết của TK 331 mở cho từng người bán.»
- erp2: fs.partyBalance: nhóm TT133-411{331}; side="credit"; term="long"
- Vì sao lệch trước khi sửa: Hướng dẫn: dư Có chi tiết 331 dài hạn. nguồn partyBalance tách 131/331 theo ngày đến hạn của chứng từ nhưng lấy MIN(due_date) cả chứng từ nên hoá đơn nhiều kỳ trả bị coi như đến hạn ở kỳ sớm nhất; không có ngày đến hạn thì tính ngắn hạn.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tách theo từng dòng sổ cái có due_date (gl_entries.due_date) hoặc theo lịch trả của hoá đơn, không gom MIN theo chứng từ; kỳ hạn còn lại tính từ ngày báo cáo.

**422** 2. Người mua trả tiền trước dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của TK 131 mở chi tiết cho từng khách hàng.»
- erp2: fs.partyBalance: nhóm TT133-131{131}; side="credit"; term="long"
- Vì sao lệch trước khi sửa: Hướng dẫn: người mua trả tiền trước dài hạn. Dòng ứng trước (người bán / người mua) tách theo thời hạn giao hàng, cung cấp dịch vụ. Chứng từ thanh toán ứng trước hiện không có ngày giao nhận, nên không có dữ liệu để tách.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm ngày dự kiến giao nhận / cung cấp trên chứng từ ứng trước (hoặc trên tài khoản chi tiết) và tách theo kỳ hạn còn lại; thiếu thì ngắn hạn, kèm cảnh báo.

**423** 3. Phải trả nội bộ về vốn kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào chi tiết số dư Có TK 3361.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-423{3361[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**424** 4. Phải trả dài hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của các TK 335, 3368, 338, 1388.»
- erp2: fs.balanceBySide: nhóm TT133-424{trống} + TT133-214{trống} + TT133-260{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (335, 3368, 338, 1388 dư Có).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Tính kỳ hạn còn lại từ dữ liệu kỳ hạn trên tài khoản chi tiết (mục 5): đến hạn trong 12 tháng (hoặc một chu kỳ kinh doanh) tính từ ngày báo cáo vào dòng ngắn hạn, phần còn lại vào dòng dài hạn. Thiếu dữ liệu thì số vẫn vào dòng hiện nay và màn báo cáo cảnh báo.

**425** 5. Vay và nợ thuê tài chính dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có chi tiết các TK 341, 4111 (chi tiết loại cổ phiếu ưu đã được phân loại là nợ phải trả).»
- erp2: fs.balanceBySide: nhóm TT133-425{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (341 và 4111 cổ phiếu ưu đãi phân loại nợ).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem TT99 mã 339 và cờ phân loại 4111 (B01a mã 316).

**426** 6. Dự phòng phải trả dài hạn · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 3: kỳ hạn còn lại tính từ lịch đến hạn và ngày đến hạn từng chứng từ)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này căn cứ vào số dư Có chi tiết của TK 352.»
- erp2: fs.balanceBySide: nhóm TT133-426{trống}; side="credit"
- Vì sao lệch trước khi sửa: Hướng dẫn tách theo kỳ hạn còn lại tại ngày kết thúc kỳ kế toán. erp2 chưa có nguồn tính kỳ hạn cho tài khoản này: nhóm của dòng đối ứng (ngắn hạn hoặc dài hạn) để trống nên toàn bộ số dư vào một dòng, dòng kia luôn bằng 0. (352).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Xem TT99 mã 343.

**427** 7. Quỹ phát triển khoa học và công nghệ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 356.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-427{3561[C], 3562[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**500** D. VỐN CHỦ SỞ HỮU · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 500 = Mã số 511 + Mã số 512 + Mã số 513 + Mã số 514 + Mã số 515 + Mã số 516 + Mã số 517»
- erp2: công thức ms_511+ms_512+ms_513+ms_514+ms_515+ms_516+ms_517
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 500 = Mã số 511 + Mã số 512 + Mã số 513 + Mã số 514 + Mã số 515 + Mã số 516 + Mã số 517" của hướng dẫn.

**511** 1. Vốn góp của chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 4111.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-511{4111[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**512** 2. Thặng dư vốn cổ phần · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 4112. Nếu TK 4112 có số dư Nợ thì chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-512{4112}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**513** 3. Vốn khác của chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có TK 4118.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-513{4118[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**514** 4. Cổ phiếu quỹ (*) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Nợ của TK 419 và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-514{419[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Nợ".

**515** 5. Chênh lệch tỷ giá hối đoái · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Trường hợp đơn vị sử dụng đồng tiền khác Đồng Việt Nam làm đơn vị tiền tệ trong kế toán, chỉ tiêu này phản ánh khoản chênh lệch tỷ giá hối đoái do chuyển đổi Báo cáo tài chính sang Đồng Việt Nam.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-515{413}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "hướng dẫn".

**516** 6. Các quỹ thuộc vốn chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có TK 418.»
- erp2: số dư cuối kỳ (đảo dấu: dư Có là số dương) của nhóm TT133-516{418[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng tập tài khoản của nhóm (script so không thấy tài khoản thừa hay thiếu); bên Có (đảo dấu, dư Có là số dương) khớp "số dư Có".

**517** 7. Lợi nhuận sau thuế chưa phân phối · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là số dư Có của TK 421. Trường hợp TK 421 có số dư Nợ thì số liệu chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: công thức h517a_ad+h517a_u+h517b_ad+h517b_u
- Vì sao khớp: Như B01a mã 417.

**600** TỔNG CỘNG NGUỒN VỐN · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 600 = Mã số 400 + Mã số 500. Chỉ tiêu “Tổng cộng Tài sản = Mã số 300” | Chỉ tiêu “Tổng cộng Nguồn vốn = Mã số 600”»
- erp2: công thức ms_400+ms_500
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 600 = Mã số 400 + Mã số 500" của hướng dẫn.

### TT133 · B02-DNN

**01** 1. Doanh thu bán hàng và cung cấp dịch vụ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh bên Có của TK 511 trong kỳ báo cáo. Khi đơn vị cấp trên lập báo cáo tổng hợp với các đơn vị cấp dưới hạch toán phụ thuộc, các khoản doanh thu bán hàng và cung cấp dịch vụ phát sinh từ các giao dịch nội bộ đều phải loại trừ. Chỉ tiêu này không bao gồm các loại thuế gián thu, như thuế GTGT (kể cả thuế GTGT nộp theo phương pháp trực tiếp), thuế tiêu thụ đặc biệt, thuế xuất khẩu, thuế bảo vệ môi trường và các loại thuế gián thu khác.»
- erp2: fs.plMovement: nhóm TT133-B02-01{5111, 5112, 5113, 5118}; side="credit"; excludeCounter=["911"]
- Vì sao khớp: Tập tài khoản hướng dẫn nêu trùng nhóm; hướng dẫn đọc phát sinh đối ứng 911 (số kết chuyển), erp2 đọc phát sinh thuần của chính tài khoản và loại đối ứng 911: hai cách bằng nhau về số.

**02** 2. Các khoản giảm trừ doanh thu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là tổng số phát sinh bên Nợ TK 511 đối ứng với bên Có các TK 111, 112, 131, trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản thuế gián thu, phí mà doanh nghiệp không được hưởng phải nộp NSNN (được kế toán ghi giảm doanh thu trên sổ kế toán TK 511) do các khoản này về bản chất là các khoản thu hộ Nhà nước, không thuộc doanh thu nên không được coi là khoản giảm trừ doanh thu.»
- erp2: fs.plMovement: nhóm TT133-B02-01{5111, 5112, 5113, 5118}; side="debit"; excludeCounter=["911","333"]
- Vì sao lệch trước khi sửa: Hướng dẫn: phát sinh Nợ 511 "đối ứng với bên Có 111, 112, 131". erp2 chỉ loại đối ứng 911 và 333, nên gồm cả đối ứng khác (rộng hơn hướng dẫn).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Giới hạn đối ứng bên Có vào 111, 112, 131 (tham số counterAccounts).

**10** 3. Doanh thu thuần về bán hàng và cung cấp dịch vụ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 10 = Mã số 01 - Mã số 02.»
- erp2: công thức ms_01-ms_02
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 10 = Mã số 01 - Mã số 02" của hướng dẫn.

**11** 4. Giá vốn hàng bán · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh bên Có của TK 632 trong kỳ báo cáo đối ứng bên Nợ của TK 911. Khi đơn vị cấp trên lập báo cáo tổng hợp với các đơn vị cấp dưới hạch toán phụ thuộc, các khoản giá vốn hàng bán phát sinh từ các giao dịch nội bộ đều phải loại trừ.»
- erp2: fs.plMovement: nhóm TT133-B02-11{632}; side="debit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn nêu phát sinh đối ứng với 911 (số kết chuyển cuối kỳ). erp2 đọc chính phát sinh thuần (Nợ trừ Có, hoặc Có trừ Nợ) của tài khoản trong nhóm và loại đối ứng 911 để không đếm bút toán kết chuyển. Số phát sinh thuần bằng số kết chuyển vào 911, kể cả trường hợp số âm của hướng dẫn (tài khoản có dư ngược chiều). Tập tài khoản trùng nhóm.

**20** 5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 20 = Mã số 10 - Mã số 11.»
- erp2: công thức ms_10-ms_11
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 20 = Mã số 10 - Mã số 11" của hướng dẫn.

**21** 6. Doanh thu hoạt động tài chính · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh bên Nợ của TK 515 đối ứng với bên Có TK 911 trong kỳ báo cáo. Khi đơn vị cấp trên lập báo cáo tổng hợp với các đơn vị cấp dưới hạch toán phụ thuộc, các khoản doanh thu hoạt động tài chính phát sinh từ các giao dịch nội bộ đều phải loại trừ.»
- erp2: fs.plMovement: nhóm TT133-B02-21{515}; side="credit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn nêu phát sinh đối ứng với 911 (số kết chuyển cuối kỳ). erp2 đọc chính phát sinh thuần (Nợ trừ Có, hoặc Có trừ Nợ) của tài khoản trong nhóm và loại đối ứng 911 để không đếm bút toán kết chuyển. Số phát sinh thuần bằng số kết chuyển vào 911, kể cả trường hợp số âm của hướng dẫn (tài khoản có dư ngược chiều). Tập tài khoản trùng nhóm.

**22** 7. Chi phí tài chính · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là lũy kế số phát sinh bên Có TK 635 đối ứng với bên Nợ TK 911 trong kỳ báo cáo. Khi đơn vị cấp trên lập báo cáo tổng hợp với các đơn vị cấp dưới hạch toán phụ thuộc, các khoản chi phí tài chính phát sinh từ các giao dịch nội bộ đều phải loại trừ.»
- erp2: fs.plMovement: nhóm TT133-B02-22{635} + TT133-B02-23{trống}; side="debit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn: Có 635 đối ứng Nợ 911 (chi phí tài chính). Công thức cộng nhóm TT133-B02-22 và TT133-B02-23 (lãi vay): nhóm B02-23 trống chỉ rỗng vì 635 lãi vay nằm trong B02-22, tổng không đổi.

**23** - Trong đó: Chi phí lãi vay · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào số liệu chi tiết về chi phí lãi vay trên TK 635 trong kỳ báo cáo.»
- erp2: fs.plMovement: nhóm TT133-B02-23{trống}; side="debit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: sổ chi tiết chi phí lãi vay trên 635. Nhóm TT133-B02-23 trống nên mã này luôn 0 (và mã 22 vẫn đúng vì cộng cả nhóm B02-22).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Gán nhóm TT133-B02-23 cho tài khoản chi tiết 635 lãi vay.

**24** 8. Chi phí quản lý kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này là tổng số phát sinh bên Có của TK 642, đối ứng với bên Nợ của TK 911 trong kỳ báo cáo.»
- erp2: fs.plMovement: nhóm TT133-B02-24{6421, 6422}; side="debit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn nêu phát sinh đối ứng với 911 (số kết chuyển cuối kỳ). erp2 đọc chính phát sinh thuần (Nợ trừ Có, hoặc Có trừ Nợ) của tài khoản trong nhóm và loại đối ứng 911 để không đếm bút toán kết chuyển. Số phát sinh thuần bằng số kết chuyển vào 911, kể cả trường hợp số âm của hướng dẫn (tài khoản có dư ngược chiều). Tập tài khoản trùng nhóm.

**30** 9. Lợi nhuận thuần từ hoạt động kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 30 = Mã số 20 + Mã số 21 - Mã số 22 - Mã số 24.»
- erp2: công thức ms_20+ms_21-ms_22-ms_24
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 30 = Mã số 20 + Mã số 21 - Mã số 22 - Mã số 24" của hướng dẫn.

**31** 10. Thu nhập khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào tổng số phát sinh bên Nợ của TK 711 (sau khi trừ phần thu nhập khác từ thanh lý, nhượng bán TSCĐ) đối ứng với bên Có của TK 911 trong kỳ báo cáo. Riêng đối với giao dịch thanh lý, nhượng bán TSCĐ thì số liệu để ghi vào chỉ tiêu này là phần chênh lệch giữa khoản thu từ việc thanh lý, nhượng bán TSCĐ cao hơn giá trị còn lại của TSCĐ và chi phí thanh lý. Khi đơn vị cấp trên lập báo cáo tổng hợp với các đơn vị cấp dưới hạch toán phụ thuộc, các khoản thu nhập khác phát sinh từ các giao dịch nội bộ đều phải loại trừ.»
- erp2: fs.plMovement: nhóm TT133-B02-31{711}; side="credit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: giao dịch thanh lý, nhượng bán TSCĐ chỉ trình bày phần chênh lệch (dương ở dòng thu nhập khác, âm ở dòng chi phí khác). erp2 ghi bán TSCĐ tổng (Có 711 giá bán trừ thuế, Nợ 811 giá trị còn lại: asset-sale.ts), còn nguồn plMovement đọc nguyên 711/811, nên dòng này hiện cả hai vế. Hướng dẫn TT133 còn nói rõ "sau khi trừ phần thu nhập khác từ thanh lý, nhượng bán TSCĐ".
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Loại bút toán thanh lý khỏi 711/811 của dòng (đối ứng nhóm tài sản bán) và đưa chênh lệch qua nguồn disposalGainLoss (đã có cho B03 mã 05): dương vào dòng thu nhập khác, âm vào dòng chi phí khác.

**32** 11. Chi phí khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào tổng số phát sinh bên Có của Tài khoản 811 “Chi phí khác” (sau khi trừ phần chi phí khác từ thanh lý, nhượng bán TSCĐ) đối ứng với bên Nợ của TK 911 trong kỳ báo cáo. Riêng đối với giao dịch thanh lý, nhượng bán TSCĐ thì số liệu để ghi vào chỉ tiêu này là phần chênh lệch giữa khoản thu từ việc thanh lý, nhượng bán TSCĐ nhỏ hơn giá trị còn lại của TSCĐ và chi phí thanh lý. Khi đơn vị cấp trên lập báo cáo tổng hợp với các đơn vị cấp dưới hạch toán phụ thuộc, các khoản chi phí khác phát sinh từ các giao dịch nội bộ đều phải loại trừ.»
- erp2: fs.plMovement: nhóm TT133-B02-32{811}; side="debit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: giao dịch thanh lý, nhượng bán TSCĐ chỉ trình bày phần chênh lệch (dương ở dòng thu nhập khác, âm ở dòng chi phí khác). erp2 ghi bán TSCĐ tổng (Có 711 giá bán trừ thuế, Nợ 811 giá trị còn lại: asset-sale.ts), còn nguồn plMovement đọc nguyên 711/811, nên dòng này hiện cả hai vế. Hướng dẫn TT133 còn nói rõ "sau khi trừ phần chi phí khác từ thanh lý, nhượng bán TSCĐ".
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Loại bút toán thanh lý khỏi 711/811 của dòng (đối ứng nhóm tài sản bán) và đưa chênh lệch qua nguồn disposalGainLoss (đã có cho B03 mã 05): dương vào dòng thu nhập khác, âm vào dòng chi phí khác.

**40** 12. Lợi nhuận khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 40 = Mã số 31 - Mã số 32.»
- erp2: công thức ms_31-ms_32
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 40 = Mã số 31 - Mã số 32" của hướng dẫn.

**50** 13. Tổng lợi nhuận kế toán trước thuế · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 50 = Mã số 30 + Mã số 40.»
- erp2: công thức ms_30+ms_40
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 50 = Mã số 30 + Mã số 40" của hướng dẫn.

**51** 14. Chi phí thuế TNDN · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được căn cứ vào tổng số phát sinh bên Có TK 821 đối ứng với bên Nợ TK 911 hoặc căn cứ vào số phát sinh bên Nợ TK 821 đối ứng với bên Có TK 911 trong kỳ báo cáo (trường hợp này số liệu được ghi vào chỉ tiêu này bằng số âm dưới hình thức ghi trong ngoặc đơn (...)).»
- erp2: fs.plMovement: nhóm TT133-B02-51{821}; side="debit"; excludeCounter=["911"]
- Vì sao khớp: Hướng dẫn nêu phát sinh đối ứng với 911 (số kết chuyển cuối kỳ). erp2 đọc chính phát sinh thuần (Nợ trừ Có, hoặc Có trừ Nợ) của tài khoản trong nhóm và loại đối ứng 911 để không đếm bút toán kết chuyển. Số phát sinh thuần bằng số kết chuyển vào 911, kể cả trường hợp số âm của hướng dẫn (tài khoản có dư ngược chiều). Tập tài khoản trùng nhóm.

**60** 15. Lợi nhuận sau thuế thu nhập doanh nghiệp · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 60 = Mã số 50 - Mã số 51.»
- erp2: công thức ms_50-ms_51
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 60 = Mã số 50 - Mã số 51" của hướng dẫn.

### TT133 · B03-DNN gián tiếp

**01** 1. Lợi nhuận trước thuế · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Chỉ tiêu này được lấy từ chỉ tiêu Tổng lợi nhuận kế toán trước thuế (Mã số 50) trên Báo cáo kết quả hoạt động kinh doanh trong kỳ báo cáo. Nếu số liệu này là số âm (trường hợp lỗ) thì ghi trong ngoặc đơn (...).»
- erp2: fs.profitBeforeTax:
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**02** 2. Điều chỉnh cho các khoản · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 02 = Mã số 03 + Mã số 04 + Mã số 05 + Mã số 06 + Mã số 07 + Mã số 08.»
- erp2: công thức ms_03+ms_04+ms_05+ms_06+ms_07+ms_08
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 02 = Mã số 03 + Mã số 04 + Mã số 05 + Mã số 06 + Mã số 07 + Mã số 08" của hướng dẫn.

**03** - Khấu hao TSCĐ và BĐSĐT · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu chỉ tiêu này được cộng (+) vào số liệu chỉ tiêu "Lợi nhuận trước thuế".»
- erp2: fs.accountMovement: nhóm TT133-222{2141[C], 2142[C], 2143[C]} + TT133-232{2147[C]}; side="credit"; excludeCounterAccounts=["241","353","356"]
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**04** - Các khoản dự phòng · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số chênh lệch giữa số dư đầu kỳ và số dư cuối kỳ của các khoản dự phòng tổn thất tài sản (dự phòng giảm giá chứng khoán kinh doanh, dự phòng tổn thất đầu tư vào đơn vị khác, dự phòng giảm giá hàng tồn kho, dự phòng phải thu khó đòi) và dự phòng phải trả trên Báo cáo tình hình tài chính. Số liệu chỉ tiêu này được cộng (+) vào số liệu chỉ tiêu “Lợi nhuận trước thuế” nếu tổng số dư cuối kỳ của các khoản dự phòng lớn hơn tổng số dư đầu kỳ hoặc được trừ vào số liệu chỉ tiêu “Lợi nhuận trước thuế” nếu tổng số dư cuối kỳ của các khoản dự phòng nhỏ hơn tổng số dư đầu kỳ và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (.. …»
- erp2: fs.accountMovement: nhóm TT133-122{2291[C]} + TT133-252{2292[C]} + TT133-135{2293[C]} + TT133-215{trống} + TT133-142{2294[C]} + TT133-417{3521[C], 3522[C], 3524[C]} + TT133-426{trống}; side="credit_minus_debit"
- Vì sao khớp: Cộng chuyển động Có trừ Nợ của mọi tài khoản dự phòng; nhóm trống (215, 426) chỉ rỗng vì tài khoản nằm ở nhóm anh em (135, 417), tổng không đổi.

**05** - Lãi, lỗ chênh lệch tỷ giá hối đoái do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào chênh lệch số phát sinh Có và phát sinh Nợ TK 413 sau khi đối chiếu sổ kế toán TK 515 (chi tiết lãi do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ) hoặc TK 635 (chi tiết lỗ do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ). Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu “Lợi nhuận trước thuế”, nếu có lãi chênh lệch tỷ giá hối đoái, hoặc được cộng (+) vào chỉ tiêu “Lợi nhuận trước thuế”, nếu có lỗ chênh lệch tỷ giá hối đoái.»
- erp2: fs.fxRevaluation (đảo dấu): scope="nonCash"; kind="net"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**06** - Lãi, lỗ từ hoạt động đầu tư · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 1 và 2: công thức hoặc dữ liệu (lãi trên cổ phiếu lấy từ năm tài chính))

- Hướng dẫn: «căn cứ vào tổng số lãi, lỗ phát sinh trong kỳ đã được phản ánh vào lợi nhuận trước thuế nhưng được phân loại là luồng tiền từ hoạt động đầu tư, gồm: (+) Lãi, lỗ từ việc thanh lý, nhượng bán TSCĐ, BĐSĐT, khoản tổn thất BĐSĐT nắm giữ chờ tăng giá; (+) Lãi, lỗ từ việc đánh giá lại tài sản phi tiền tệ mang đi góp vốn, đầu tư vào đơn vị khác; (+) Lãi, lỗ từ việc bán, thu hồi các khoản đầu tư tài chính (không bao gồm lãi, lỗ mua bán chứng khoán kinh doanh), như: Đầu tư vào công ty liên doanh, liên kết; Các khoản đầu tư nắm giữ đến ngày đáo hạn; (+) Khoản tổn thất hoặc hoàn nhập tổn thất của các khoản đầu tư nắm giữ đến ngày đáo hạn; (+) Lãi cho vay …»
- erp2: công thức -(h06_a+h06_b)
- Vì sao lệch trước khi sửa: Như TT99 B03 gián tiếp mã 05 (hướng dẫn TT133 mã 06 cùng nội dung, thêm tổn thất BĐSĐT nắm giữ chờ tăng giá và đầu tư nắm giữ đến ngày đáo hạn).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như TT99 B03 gián tiếp mã 05.

**07** - Chi phí lãi vay · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 1: công thức và nhóm tài khoản)

- Hướng dẫn: «được lập căn cứ vào sổ kế toán TK 635 (chi tiết chi phí lãi vay kỳ báo cáo) sau khi đối chiếu với chỉ tiêu “Chi phí lãi vay” trong Báo cáo kết quả hoạt động kinh doanh. Số liệu chỉ tiêu này được cộng vào số liệu chỉ tiêu “Lợi nhuận trước thuế”.»
- erp2: fs.plMovement: nhóm TT133-B02-23{trống}; side="debit"; excludeCounter=["911"]
- Vì sao lệch trước khi sửa: Hướng dẫn: sổ chi tiết 635 lãi vay. Nguồn lấy nhóm TT133-B02-23 trống nên luôn 0.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B02 mã 23.

**08** - Các khoản điều chỉnh khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào sổ kế toán TK 356. Số liệu chỉ tiêu này được cộng vào số liệu chỉ tiêu “Lợi nhuận trước thuế” nếu trong kỳ trích lập thêm các Quỹ hoặc được trừ khỏi chỉ tiêu “Lợi nhuận trước thuế” nếu trong kỳ hoàn nhập các quỹ.»
- erp2: công thức h08_a-h08_b
- Vì sao khớp: Hướng dẫn: trích lập hoặc hoàn nhập quỹ phát triển khoa học công nghệ (356). erp2 = phát sinh Có 356 đối ứng chi phí trừ phát sinh Nợ đối ứng thu nhập: đúng tài khoản và chiều.

**09** 3. Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 09 = Mã số 10 + Mã số 11 + Mã số 12 + Mã số 13 + Mã số 14 + Mã số 15 + Mã số 16 + Mã số 17 + Mã số 18»
- erp2: công thức ms_10+ms_11+ms_12+ms_13+ms_14+ms_15+ms_16+ms_17+ms_18
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 09 = Mã số 10 + Mã số 11 + Mã số 12 + Mã số 13 + Mã số 14 + Mã số 15 + Mã số 16 + Mã số 17 + Mã số 18" của hướng dẫn.

**10** - Tăng, giảm các khoản phải thu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng các chênh lệch giữa số dư cuối kỳ và số dư đầu kỳ của các tài khoản phải thu (chi tiết phần liên quan đến hoạt động sản xuất, kinh doanh), như: TK 131, 136, 138, 133, 141, 331 (chi tiết số trả trước cho người bán) trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản phải thu liên quan đến hoạt động đầu tư, như: Số tiền ứng trước cho nhà thầu XDCB; Phải thu về cho vay (cả gốc và lãi); Phải thu về lãi tiền gửi, cổ tức và lợi nhuận được chia; Phải thu về thanh lý, nhượng bán TSCĐ, BĐSĐT các khoản đầu tư tài chính; Giá trị TSCĐ mang đi cầm cố, thế chấp... Số liệu chỉ tiêu này được cộng (+) vào chỉ tiêu “Lợi nhuận từ hoạ …»
- erp2: fs.accountMovement (đảo dấu): nhóm TT133-131{131} + TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-134{1381} + TT133-214{trống} + TT133-151{1331[N], 1332[N]}; side="debit_minus_credit"; excludeAccounts=["1332"]
- Vì sao lệch trước khi sửa: Hướng dẫn mã 10 gồm 131, 136, 138, 133, 141 và 331 (số đã trả trước cho người bán). 331 dư Nợ chỉ có ở mã 12 trong erp2.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như TT99 B03 gián tiếp mã 09.

**11** - Tăng, giảm hàng tồn kho · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng các chênh lệch giữa số dư cuối kỳ và số dư đầu kỳ của các tài khoản hàng tồn kho (không bao gồm số dư của tài khoản “Dự phòng giảm giá hàng tồn kho” trên cơ sở đã loại trừ: Giá trị hàng tồn kho dùng cho hoạt động đầu tư XDCB hoặc hàng tồn kho dùng để trao đổi lấy TSCĐ, BĐSĐT; Chi phí sản xuất thử được tính vào nguyên giá TSCĐ hình thành từ XDCB. Trường hợp trong kỳ mua hàng tồn kho nhưng chưa xác định được mục đích sử dụng (cho hoạt động kinh doanh hay đầu tư XDCB) thì giá trị hàng tồn kho được tính trong chỉ tiêu này. Trường hợp doanh nghiệp bóc tách riêng được số khấu hao TSCĐ còn nằm trong hàng tồn kho và số khấu h …»
- erp2: fs.accountMovement (đảo dấu): nhóm TT133-141{151[N], 152[N], 153[N], 154[N], 155[N], 156[N], 157[N]}; side="debit_minus_credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**12** - Tăng, giảm các khoản phải trả (Không kể lãi vay phải trả, thuế thu nhập doanh nghiệp phải nộp) · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng các chênh lệch giữa số dư cuối kỳ với số dư đầu kỳ của các tài khoản nợ phải trả (chi tiết phần liên quan đến hoạt động sản xuất, kinh doanh), như: TK 331, 333, 334, 335, 336, 338, 131 (chi tiết người mua trả tiền trước). Chỉ tiêu này không bao gồm số thuế TNDN phải nộp (phát sinh Có TK 3334), lãi tiền vay phải trả (phát sinh Có TK 335, chi tiết lãi vay phải trả). Chỉ tiêu này không bao gồm các khoản phải trả liên quan đến hoạt động đầu tư, như: Số tiền người mua trả trước liên quan đến việc thanh lý, nhượng bán TSCĐ, BĐSĐT; Các khoản phải trả liên quan đến hoạt động mua sắm, xây dựng TSCĐ, BĐSĐT; Các khoản phải trả m …»
- erp2: fs.accountMovement: nhóm TT133-411{331} + TT133-413{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339} + TT133-414{334} + TT133-415{335[C], 3368[C], 3381, 3382, 3383, 3384, 3385, 3386, 3387, 3388}; side="credit_minus_debit"; excludeCounterAccounts=["1332"]; excludeAccounts=["3334"]; excludeInvestingPayables=true
- Vì sao lệch trước khi sửa: Hướng dẫn mã 12 gồm 131 dư Có (người mua trả trước); erp2 để 131 ở mã 10.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như TT99 B03 gián tiếp mã 11.

**13** - Tăng, giảm chi phí trả trước · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng chênh lệch giữa số dư cuối kỳ và số dư đầu kỳ của TK 242 “Chi phí trả trước” trong kỳ báo cáo trên cơ sở đã loại trừ khoản chi phí trả trước liên quan đến luồng tiền từ hoạt động đầu tư, như: Tiền thuê đất không đủ tiêu chuẩn ghi nhận là TSCĐ vô hình và khoản trả trước lãi vay được vốn hóa. Số liệu chỉ tiêu này được cộng (+) vào chỉ tiêu “Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động” nếu số dư cuối kỳ nhỏ hơn số dư đầu kỳ. Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu “Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động” nếu số dư cuối kỳ lớn hơn số dư đầu kỳ và được ghi bằng số âm …»
- erp2: fs.accountMovement (đảo dấu): nhóm TT133-152{242[N]} + TT133-260{trống}; side="debit_minus_credit"
- Vì sao khớp: Cộng chuyển động toàn bộ 242 (nhóm TT133-152); nhóm TT133-260 trống nhưng 242 nằm đủ ở TT133-152: tổng không đổi.

**14** - Tăng, giảm chứng khoán kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng chênh lệch giữa số dư cuối kỳ và số dư đầu kỳ của TK 121 “Chứng khoán kinh doanh” trong kỳ báo cáo. Số liệu chỉ tiêu này được cộng (+) vào chỉ tiêu “Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động” nếu số dư cuối kỳ nhỏ hơn số dư đầu kỳ. Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu “Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động” nếu số dư cuối kỳ lớn hơn số dư đầu kỳ và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: fs.accountMovement (đảo dấu): nhóm TT133-121{121[N]}; side="debit_minus_credit"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**15** - Tiền lãi vay đã trả · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền lãi vay đã trả trong kỳ báo cáo, bao gồm tiền lãi vay phát sinh trong kỳ và trả ngay kỳ này, tiền lãi vay phải trả của các kỳ trước đã trả trong kỳ này, lãi tiền vay trả trước trong kỳ này. Chỉ tiêu này không bao gồm số tiền lãi vay đã trả trong kỳ được vốn hóa vào giá trị các tài sản dở dang được phân loại là luồng tiền từ hoạt động đầu tư. Trường hợp số lãi vay đã trả trong kỳ vừa được vốn hóa, vừa được tính vào chi phí tài chính thì kế toán căn cứ tỷ lệ vốn hóa lãi vay áp dụng cho kỳ báo cáo để xác định số lãi vay đã trả của luồng tiền từ hoạt động kinh doanh và luồng tiền hoạt động đầu tư. Số liệu để ghi v …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 04, chi): đối ứng nhóm TT133-B02-22{635} + TT133-B02-23{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn: đối chiếu 335, 635, 242. Quy tắc mã 04 gồm 635 và nhóm lãi vay phải trả (trống); 242 (lãi vay vốn hoá) không có.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như TT99 B03 gián tiếp mã 14, kèm 242.

**16** - Thuế thu nhập doanh nghiệp đã nộp · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền thuế TNDN đã nộp cho Nhà nước trong kỳ báo cáo, bao gồm số tiền thuế TNDN đã nộp của kỳ này, số thuế TNDN còn nợ từ các kỳ trước đã nộp trong kỳ này và số thuế TNDN nộp trước (nếu có). Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các TK 111, 112 (chi tiết tiền nộp thuế TNDN), sau khi đối chiếu với sổ kế toán TK 3334. Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu “Lợi nhuận kinh doanh trước những thay đổi vốn lưu động” và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 05, chi): đối ứng nhóm (không), tài khoản 3334
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**17** - Tiền thu khác từ hoạt động kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán các tài khoản có liên quan trong kỳ báo cáo. Số liệu chỉ tiêu này được cộng (+) vào số liệu chỉ tiêu “Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động”.»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 06, thu): đối ứng nhóm TT133-B02-31{711} + TT133-151{1331[N], 1332[N]} + TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-134{1381}; cộng phần tiền chưa thuộc quy tắc nào (thu còn lại)
- Vì sao khớp: Như TT99 B03 gián tiếp mã 16: phần thu còn lại (hướng dẫn "các tài khoản có liên quan").

**18** - Tiền chi khác cho hoạt động kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán các tài khoản có liên quan trong kỳ báo cáo. Số liệu chỉ tiêu này được trừ (-) vào số liệu chỉ tiêu “Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động”.»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 07, chi): đối ứng nhóm TT133-B02-32{811} + TT133-413{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339} + TT133-415{335[C], 3368[C], 3381, 3382, 3383, 3384, 3385, 3386, 3387, 3388} + TT133-417{3521[C], 3522[C], 3524[C]} + TT133-418{3531[C], 3532[C], 3533[C], 3534[C]} + TT133-427{3561[C], 3562[C]} + TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-134{1381} + TT133-426{trống}; cộng phần tiền chưa thuộc quy tắc nào (chi còn lại)
- Vì sao khớp: Như TT99 B03 gián tiếp mã 17: phần chi còn lại.

**20** Lưu chuyển tiền thuần từ hoạt động kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 20 = Mã số 01 + Mã số 02 + Mã số 09»
- erp2: công thức ms_01+ms_02+ms_09
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 20 = Mã số 01 + Mã số 02 + Mã số 09" của hướng dẫn.

**21** 1. Tiền chi để mua sắm, xây dựng TSCĐ, BĐSĐT và các tài sản dài hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thực chi để mua sắm, xây dựng TSCĐ hữu hình, BĐSĐT, TSCĐ vô hình, tiền chi cho giai đoạn triển khai đã được vốn hóa thành TSCĐ vô hình, tiền chi cho hoạt động đầu tư xây dựng dở dang, đầu tư bất động sản trong kỳ báo cáo. Chi phí sản xuất thử sau khi bù trừ với số tiền thu từ bán sản phẩm sản xuất thử của TSCĐ hình thành từ hoạt động XDCB được cộng vào chỉ tiêu này (nếu chi lớn hơn thu) hoặc trừ vào chỉ tiêu này (nếu thu lớn hơn chi). Chỉ tiêu này phản ánh cả số tiền đã thực trả để mua nguyên vật liệu, tài sản, sử dụng cho XDCB nhưng đến cuối kỳ chưa xuất dùng cho hoạt động đầu tư XDCB; Số tiền đã ứng trước …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 21, chi): đối ứng nhóm TT133-221{2111[N], 2112[N], 2113[N]} + TT133-231{217[N]} + TT133-240{2411[N], 2412[N], 2413[N]}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 3411 (vay chuyển trả ngay người bán), 331. Quy tắc thiếu nguồn vay chuyển trả ngay và cộng 2152, 2153 là TT99, không áp cho TT133 (không có tài sản sinh học); sai lệch còn lại là 3411.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm nguồn tiền vay chuyển trả ngay người bán (3411 đối ứng 331 cùng chứng từ mua tài sản đầu tư).

**22** 2. Tiền thu từ thanh lý, nhượng bán TSCĐ, BĐSĐT và các tài sản dài hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số tiền thuần đã thu từ việc thanh lý, nhượng bán TSCĐ hữu hình, TSCĐ vô hình và BĐSĐT trong kỳ báo cáo, kể cả số tiền thu hồi các khoản nợ phải thu liên quan trực tiếp tới việc thanh lý, nhượng bán TSCĐ, BĐSĐT và tài sản dài hạn khác. Chỉ tiêu này không bao gồm số thu bằng tài sản phi tiền tệ hoặc số tiền phải thu nhưng chưa thu được trong kỳ báo cáo từ việc thanh lý nhượng bán TSCĐ, BĐSĐT và tài sản dài hạn khác; Không bao gồm các khoản chi phí phi tiền tệ liên quan đến hoạt động thanh lý nhượng bán TSCĐ, BĐSĐT và giá trị còn lại của TSCĐ, BĐSĐT do đem đi góp vốn liên doanh, liên kết hoặc các khoản tổn thất. Số liệu để g …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 22): đối ứng nhóm (không)
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**23** 3. Tiền chi cho vay, đầu tư góp vốn vào đơn vị khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã gửi vào ngân hàng có kỳ hạn trên 3 tháng, tiền đã chi cho bên khác vay, chi mua các công cụ nợ của đơn vị khác (trái phiếu, thương phiếu, cổ phiếu ưu đãi phân loại là nợ phải trả...), chi đầu tư góp vốn vào đơn vị khác (bao gồm tiền chi đầu tư vốn dưới hình thức mua cổ phiếu phổ thông có quyền biểu quyết, mua cổ phiếu ưu đãi được phân loại là vốn chủ sở hữu, góp vốn vào công ty liên doanh, liên kết,...) vì mục đích đầu tư nắm giữ đến ngày đáo hạn trong kỳ báo cáo. Chỉ tiêu này không bao gồm tiền chi mua các công cụ nợ được coi là các khoản tương đương tiền và mua các công cụ nợ nắm giữ vì mục đích kinh doan …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 23, chi): đối ứng nhóm TT133-123{1281[N], 1288[N]} + TT133-251{2281[N], 2288[N]} + TT133-253{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 128, 228, 331. Quy tắc nhận đối ứng 1281, 1288, 2281, 2288, không nhận khoản trả qua 331.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mở rộng nguồn "thanh toán qua phải trả/phải thu của giao dịch đầu tư tài chính" cho mã này: khoản trả 331 (hoặc thu 131) của chứng từ mua (bán) công cụ nợ / góp vốn vào mã này thay vì mã 02 (01).

**24** 4. Tiền thu hồi cho vay, đầu tư góp vốn vào đơn vị khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu từ việc rút tiền gửi ngân hàng có kỳ hạn gốc trên 3 tháng; Tiền thu hồi lại gốc đã cho vay, gốc trái phiếu, cổ phiếu ưu đãi được phân loại là nợ phải trả và các công cụ nợ của đơn vị khác, tổng số tiền đã thu hồi do bán lại hoặc thanh lý các khoản vốn đã đầu tư vào đơn vị khác (kể cả tiền thu nợ phải thu bán công cụ vốn từ kỳ trước) trong kỳ báo cáo. Chỉ tiêu này không bao gồm tiền thu từ bán các công cụ nợ được coi là các khoản tương đương tiền và bán các công cụ nợ được phân loại là chứng khoán kinh doanh; Không bao gồm các khoản thu hồi bằng tài sản phi tiền tệ hoặc chuyển công cụ nợ thành công cụ vố …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 24, thu): đối ứng nhóm TT133-123{1281[N], 1288[N]} + TT133-251{2281[N], 2288[N]} + TT133-253{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 131 (thu hồi qua phải thu). Quy tắc không nhận khoản thu qua 131.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mở rộng nguồn "thanh toán qua phải trả/phải thu của giao dịch đầu tư tài chính" cho mã này: khoản trả 331 (hoặc thu 131) của chứng từ mua (bán) công cụ nợ / góp vốn vào mã này thay vì mã 02 (01).

**25** 5. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số tiền thu về các khoản tiền lãi cho vay, lãi tiền gửi, lãi trái phiếu, cổ tức và lợi nhuận nhận được từ đầu tư vốn vào các đơn vị khác trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản lãi, cổ tức nhận được bằng cổ phiếu hoặc bằng tài sản phi tiền tệ. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán TK 515.»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 25, thu): đối ứng nhóm TT133-B02-21{515}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**30** Lưu chuyển tiền thuần từ hoạt động đầu tư · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 30 = Mã số 21 + Mã số 22 + Mã số 23 + Mã số 24 + Mã số 25.»
- erp2: công thức ms_21+ms_22+ms_23+ms_24+ms_25
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 30 = Mã số 21 + Mã số 22 + Mã số 23 + Mã số 24 + Mã số 25" của hướng dẫn.

**31** 1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu do các chủ sở hữu của doanh nghiệp góp vốn trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản vay và nợ được chuyển thành vốn, khoản lợi nhuận sau thuế chưa phân phối chuyển thành vốn góp (kể cả trả cổ tức bằng cổ phiếu) hoặc nhận vốn góp của chủ sở hữu bằng tài sản phi tiền tệ. Đối với công ty cổ phần, chỉ tiêu này phản ánh số tiền đã thu do phát hành cổ phiếu phổ thông theo giá thực tế phát hành, kể cả tiền thu từ phát hành cổ phiếu ưu đãi được phân loại là vốn chủ sở hữu nhưng không bao gồm số tiền đã thu do phát hành cổ phiếu ưu đãi được phân loại là nợ phải trả. Số liệu để ghi vào chỉ tiêu này …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 31, thu): đối ứng nhóm TT133-511{4111[C]} + TT133-512{4112} + TT133-513{4118[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**32** 2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu của doanh nghiệp đã phát hành · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả do hoàn lại vốn góp cho các chủ sở hữu của doanh nghiệp dưới các hình thức hoàn trả bằng tiền hoặc mua lại cổ phiếu của doanh nghiệp đã phát hành bằng tiền để hủy bỏ hoặc sử dụng làm cổ phiếu quỹ trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản trả lại cổ phiếu ưu đãi được phân loại là nợ phải trả, vốn góp của chủ sở hữu bằng tài sản phi tiền tệ hoặc sử dụng vốn góp để bù lỗ kinh doanh. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán chi tiết các TK 411, 419 trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (... …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 32, chi): đối ứng nhóm TT133-511{4111[C]} + TT133-512{4112} + TT133-514{419[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**33** 3. Tiền thu từ đi vay · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã nhận được trong kỳ do doanh nghiệp đi vay kể cả phát hành trái phiếu các tổ chức tài chính, tín dụng và các đối tượng khác trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản đi vay bằng tài sản phi tiền tệ hoặc nợ thuê tài chính. Trường hợp vay dưới hình thức phát hành cổ phiếu ưu đãi, chỉ tiêu này phản ánh tổng số tiền đã nhận được trong kỳ do doanh nghiệp phát hành cổ phiếu ưu đãi được phân loại là nợ phải trả. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112, các tài khoản phải trả (chi tiết tiền vay nhận được chuyển trả ngay các khoản nợ phải trả) sau khi đối chiếu với sổ kế toán ch …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 33, thu): đối ứng nhóm TT133-416{3411[C], 3412[C]} + TT133-425{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 3411, 4111; mã 33 không gồm nợ thuê tài chính. Quy tắc cộng 3412 và thiếu 4111.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Bỏ 3412; thêm 4111 phân loại nợ.

**34** 4. Tiền trả nợ gốc vay và nợ gốc thuê tài chính · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả về khoản nợ gốc vay, cổ phiếu ưu đãi được phân loại là nợ phải trả và tổng số tiền đã trả về nợ gốc thuê tài chính trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản trả gốc vay, nợ gốc thuê tài chính bằng tài sản phi tiền tệ hoặc chuyển nợ vay, nợ gốc thuê tài chính thành vốn góp. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sổ kế toán các tài khoản phải thu (phần tiền trả nợ vay từ tiền thu các khoản phải thu), sau khi đối chiếu với sổ kế toán chi tiết TK 341, 4111 trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 34, chi): đối ứng nhóm TT133-416{3411[C], 3412[C]} + TT133-425{trống}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 341 và 4111. Quy tắc có 3411, 3412, thiếu 4111.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm 4111 phân loại nợ.

**35** 5. Cổ tức, lợi nhuận đã trả cho chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền cổ tức và lợi nhuận đã trả cho các chủ sở hữu của doanh nghiệp (kể cả số thuế thu nhập cá nhân đã nộp thay cho chủ sở hữu) trong kỳ báo cáo. Chỉ tiêu này không bao gồm khoản lợi nhuận được chuyển thành vốn góp của chủ sở hữu, trả cổ tức bằng cổ phiếu hoặc trả bằng tài sản phi tiền tệ và các khoản lợi nhuận đã dùng để trích lập các quỹ. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán các TK 421, 338 (chi tiết số tiền đã trả về cổ tức và lợi nhuận) trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 35, chi): đối ứng nhóm TT133-517a{4211} + TT133-517b{4212}
- Vì sao lệch trước khi sửa: Hướng dẫn nêu 421 và 338 (chi tiết số đã trả về cổ tức và lợi nhuận). Quy tắc chỉ nhận đối ứng 4211, 4212.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Thêm 338 chi tiết cổ tức, lợi nhuận phải trả.

**60** Tiền và tương đương tiền đầu kỳ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số liệu chỉ tiêu “Tiền và tương đương tiền” đầu kỳ báo cáo (Mã số 110, cột “Số đầu năm” trên Báo cáo tình hình tài chính).»
- erp2: số dư đầu kỳ (Nợ trừ Có) của nhóm TT133-110{1111[N], 1112[N], 1121[N], 1122[N]}
- Vì sao khớp: Số dư kỳ đầu của nhóm đã nêu; không có tín hiệu lệch tập tài khoản so với hướng dẫn.

**61** Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số chênh lệch tỷ giá hối đoái do đánh giá lại số dư cuối kỳ của tiền và các khoản tương đương tiền bằng ngoại tệ (Mã số 110 của Báo cáo tình hình tài chính) tại thời điểm cuối kỳ báo cáo. Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các TK 111, 112, 128 và các tài khoản liên quan (chi tiết các khoản thỏa mãn định nghĩa là tương đương tiền), sau khi đối chiếu với sổ kế toán chi tiết TK 413 trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số dương nếu có lãi tỷ giá và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...) nếu phát sinh lỗ tỷ giá.»
- erp2: fs.fxRevaluation: scope="cash"; kind="net"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**70** Tiền và tương đương tiền cuối kỳ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số liệu chỉ tiêu “Tiền và tương đương tiền” cuối kỳ báo cáo (Mã số 110, cột “Số cuối năm” trên Báo cáo tình hình tài chính). Chỉ tiêu này bằng số “Tổng cộng” của các chỉ tiêu Mã số 50, 60 và 61 và bằng chỉ tiêu Mã số 110 cột “Số cuối năm” trên Báo cáo tình hình tài chính kỳ đó. Mã số 70 = Mã số 50 + Mã số 60 + Mã số 61.»
- erp2: công thức h50+ms_60+ms_61
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 70 = Mã số 50 + Mã số 60 + Mã số 61" của hướng dẫn.

### TT133 · B03-DNN trực tiếp

**01** 1. Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu (tổng giá thanh toán) trong kỳ do bán hàng hóa, thành phẩm, cung cấp dịch vụ, tiền bản quyền, hoa hồng và các khoản doanh thu khác (như bán chứng khoán kinh doanh), kể cả các khoản tiền đã thu từ các khoản nợ phải thu liên quan đến các giao dịch bán hàng hóa, cung cấp dịch vụ và doanh thu khác phát sinh từ các kỳ trước nhưng kỳ này mới thu được tiền và số tiền ứng trước của người mua hàng hóa, dịch vụ. Chỉ tiêu này không bao gồm các khoản tiền thu từ thanh lý, nhượng bán TSCĐ, BĐSĐT và các tài sản dài hạn khác, tiền thu hồi các khoản cho vay, đầu tư góp vốn vào đơn vị khác, tiền thu lãi cho vay, cổ tức …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 01, thu): đối ứng nhóm TT133-131{131} + TT133-B02-01{5111, 5112, 5113, 5118} + TT133-121{121[N]}, tài khoản 3387
- Vì sao khớp: Như TT99 B03 trực tiếp mã 01 (hướng dẫn nêu 511, 131, 515, 121).

**02** 2. Tiền chi trả cho người cung cấp hàng hóa, dịch vụ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền (tổng giá thanh toán) đã trả trong kỳ do mua hàng hóa, dịch vụ, thanh toán các khoản chi phí phục vụ cho sản xuất, kinh doanh, kể cả số tiền chi mua chứng khoán kinh doanh và số tiền đã thanh toán các khoản nợ phải trả hoặc ứng trước cho người bán hàng hóa, cung cấp dịch vụ liên quan đến hoạt động sản xuất, kinh doanh. Chỉ tiêu này không bao gồm các khoản tiền chi để mua sắm, chi phí đầu tư xây dựng TSCĐ, BĐSĐT (kể cả chi mua NVL để sử dụng cho XDCB), tiền chi cho vay, đầu tư góp vốn vào đơn vị khác và các khoản tiền chi khác được phân loại là luồng tiền từ hoạt động đầu tư; Các khoản tiền chi trả nợ gốc vay v …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 02, chi): đối ứng nhóm TT133-411{331} + TT133-141{151[N], 152[N], 153[N], 154[N], 155[N], 156[N], 157[N]} + TT133-151{1331[N], 1332[N]} + TT133-B02-11{632} + TT133-B02-24{6421, 6422} + TT133-121{121[N]}, tài khoản 335
- Vì sao khớp: Hướng dẫn: "331, các tài khoản phản ánh hàng tồn kho" và định nghĩa gồm chi phí phục vụ sản xuất kinh doanh, mua chứng khoán kinh doanh. Quy tắc gồm 331, hàng tồn kho (151 đến 157), 133 đi kèm hàng, giá vốn, 642, 121, 335 (thanh toán chi phí phải trả): đều thuộc phần định nghĩa; không có 352 (khác TT99).

**03** 3. Tiền chi trả cho người lao động · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả cho người lao động trong kỳ báo cáo về tiền lương, tiền công, phụ cấp, tiền thưởng... mà doanh nghiệp đã thanh toán hoặc tạm ứng. Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các TK 111, 112 (chi tiết tiền trả cho người lao động), sau khi đối chiếu với sổ kế toán TK 334 (chi tiết số đã trả bằng tiền) trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 03, chi): đối ứng nhóm TT133-414{334}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**04** 4. Tiền lãi vay đã trả · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền lãi vay đã trả trong kỳ báo cáo, bao gồm tiền lãi vay phát sinh trong kỳ và trả ngay kỳ này, tiền lãi vay phải trả của các kỳ trước đã trả trong kỳ này, lãi tiền vay trả trước trong kỳ này. Chỉ tiêu này không bao gồm số tiền lãi vay đã trả trong kỳ được vốn hóa vào giá trị các tài sản dở dang được phân loại là luồng tiền từ hoạt động đầu tư. Trường hợp số lãi vay đã trả trong kỳ vừa được vốn hóa, vừa được tính vào chi phí tài chính thì kế toán căn cứ tỷ lệ vốn hóa lãi vay áp dụng cho kỳ báo cáo để xác định số lãi vay đã trả của luồng tiền từ hoạt động kinh doanh và luồng tiền hoạt động đầu tư. Số liệu để ghi v …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 04, chi): đối ứng nhóm TT133-B02-22{635} + TT133-B02-23{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 15 (hướng dẫn nêu 335, 635, 242).
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 15.

**05** 5. Thuế thu nhập doanh nghiệp đã nộp · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền thuế TNDN đã nộp cho Nhà nước trong kỳ báo cáo, bao gồm số tiền thuế TNDN đã nộp của kỳ này, số thuế TNDN còn nợ từ các kỳ trước đã nộp trong kỳ này và số thuế TNDN nộp trước (nếu có). Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các TK 111, 112 (chi tiết tiền nộp thuế TNDN), sau khi đối chiếu với sổ kế toán TK 3334. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 05, chi): đối ứng nhóm (không), tài khoản 3334
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**06** 6. Tiền thu khác từ hoạt động kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu từ các khoản khác của hoạt động kinh doanh, ngoài khoản tiền thu được phản ánh ở Mã số 01, như: Tiền thu từ khoản thu nhập khác (tiền thu về được bồi thường, được phạt, tiền thưởng và các khoản tiền thu khác...); Tiền đã thu do được hoàn thuế; Tiền thu được do nhận ký quỹ, ký cược; Tiền thu hồi các khoản đưa đi ký cược, ký quỹ; Tiền được các tổ chức, cá nhân bên ngoài thưởng, hỗ trợ... Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán các TK 711, 133, 141,138 và sổ kế toán các tài khoản khác có liên quan trong kỳ báo cáo.»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 06, thu): đối ứng nhóm TT133-B02-31{711} + TT133-151{1331[N], 1332[N]} + TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-134{1381}; cộng phần tiền chưa thuộc quy tắc nào (thu còn lại)
- Vì sao khớp: Hướng dẫn kết bằng "và sổ kế toán các tài khoản khác có liên quan"; phần thu còn lại vào mã 06. 1368 (phải thu nội bộ khác) vào đây do nằm trong phần "khác có liên quan".

**07** 7. Tiền chi khác cho hoạt động kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã chi cho các khoản khác, ngoài các khoản tiền chi liên quan đến hoạt động sản xuất, kinh doanh trong kỳ báo cáo đã được phản ánh ở Mã số 02, 03, 04, 05, như: Tiền chi bồi thường, bị phạt và các khoản chi phí khác; Tiền nộp các loại thuế (không bao gồm thuế TNDN); Tiền nộp các loại phí, lệ phí, tiền thuê đất; Tiền nộp các khoản BHXH, BHYT, BHTN, KPCĐ; Tiền chi đưa đi ký cược, ký quỹ; Tiền trả lại các khoản nhận ký cược, ký quỹ, tiền chi trực tiếp bằng nguồn dự phòng phải trả; Tiền chi trực tiếp từ quỹ khen thưởng, phúc lợi; Quỹ phát triển khoa học và công nghệ; Tiền chi trực tiếp từ các quỹ khác thuộc vốn chủ …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 07, chi): đối ứng nhóm TT133-B02-32{811} + TT133-413{33311, 33312, 3332, 3333, 3334, 3335, 3336, 3337, 33381, 33382, 3339} + TT133-415{335[C], 3368[C], 3381, 3382, 3383, 3384, 3385, 3386, 3387, 3388} + TT133-417{3521[C], 3522[C], 3524[C]} + TT133-418{3531[C], 3532[C], 3533[C], 3534[C]} + TT133-427{3561[C], 3562[C]} + TT133-133{1368[N], 1386, 1388, 141[N]} + TT133-134{1381} + TT133-426{trống}; cộng phần tiền chưa thuộc quy tắc nào (chi còn lại)
- Vì sao khớp: Hướng dẫn kết bằng "và các Tài khoản liên quan khác"; phần chi còn lại vào mã 07; 335, 3368, 1368, 141 là tài khoản liên quan khác.

**20** Lưu chuyển tiền thuần từ hoạt động kinh doanh · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Số liệu để ghi vào chỉ tiêu này được tính bằng tổng cộng số liệu các chỉ tiêu từ Mã số 01 đến Mã số 07. Nếu số liệu chỉ tiêu này là số âm thì ghi trong ngoặc đơn (...). Mã số 20 = Mã số 01 + Mã số 02 + Mã số 03 + Mã số 04 + Mã số 05 + Mã số 06 + Mã số 07.»
- erp2: công thức ms_01+ms_02+ms_03+ms_04+ms_05+ms_06+ms_07
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 20 = Mã số 01 + Mã số 02 + Mã số 03 + Mã số 04 + Mã số 05 + Mã số 06 + Mã số 07" của hướng dẫn.

**21** 1. Tiền chi để mua sắm, xây dựng TSCĐ, BĐSĐT và các tài sản dài hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thực chi để mua sắm, xây dựng TSCĐ hữu hình, BĐSĐT, TSCĐ vô hình, tiền chi cho giai đoạn triển khai đã được vốn hóa thành TSCĐ vô hình, tiền chi cho hoạt động đầu tư xây dựng dở dang, đầu tư bất động sản trong kỳ báo cáo. Chi phí sản xuất thử sau khi bù trừ với số tiền thu từ bán sản phẩm sản xuất thử của TSCĐ hình thành từ hoạt động XDCB được cộng vào chỉ tiêu này (nếu chi lớn hơn thu) hoặc trừ vào chỉ tiêu này (nếu thu lớn hơn chi). Chỉ tiêu này phản ánh cả số tiền đã thực trả để mua nguyên vật liệu, tài sản, sử dụng cho XDCB nhưng đến cuối kỳ chưa xuất dùng cho hoạt động đầu tư XDCB; Số tiền đã ứng trước …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 21, chi): đối ứng nhóm TT133-221{2111[N], 2112[N], 2113[N]} + TT133-231{217[N]} + TT133-240{2411[N], 2412[N], 2413[N]}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 21.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 21.

**22** 2. Tiền thu từ thanh lý, nhượng bán TSCĐ, BĐSĐT và các tài sản dài hạn khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số tiền thuần đã thu từ việc thanh lý, nhượng bán TSCĐ hữu hình, TSCĐ vô hình và BĐSĐT trong kỳ báo cáo, kể cả số tiền thu hồi các khoản nợ phải thu liên quan trực tiếp tới việc thanh lý, nhượng bán TSCĐ, BĐSĐT và tài sản dài hạn khác. Chỉ tiêu này không bao gồm số thu bằng tài sản phi tiền tệ hoặc số tiền phải thu nhưng chưa thu được trong kỳ báo cáo từ việc thanh lý nhượng bán TSCĐ, BĐSĐT và tài sản dài hạn khác; Không bao gồm các khoản chi phí phi tiền tệ liên quan đến hoạt động thanh lý nhượng bán TSCĐ, BĐSĐT và giá trị còn lại của TSCĐ, BĐSĐT do đem đi góp vốn liên doanh, liên kết hoặc các khoản tổn thất. Số liệu để g …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 22): đối ứng nhóm (không)
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**23** 3. Tiền chi cho vay, đầu tư góp vốn vào đơn vị khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã gửi vào ngân hàng có kỳ hạn trên 3 tháng, tiền đã chi cho bên khác vay, chi mua các công cụ nợ của đơn vị khác (trái phiếu, thương phiếu, cổ phiếu ưu đãi phân loại là nợ phải trả...), chi đầu tư góp vốn vào đơn vị khác (bao gồm tiền chi đầu tư vốn dưới hình thức mua cổ phiếu phổ thông có quyền biểu quyết, mua cổ phiếu ưu đãi được phân loại là vốn chủ sở hữu, góp vốn vào công ty liên doanh, liên kết,...) vì mục đích đầu tư nắm giữ đến ngày đáo hạn trong kỳ báo cáo. Chỉ tiêu này không bao gồm tiền chi mua các công cụ nợ được coi là các khoản tương đương tiền và mua các công cụ nợ nắm giữ vì mục đích kinh doan …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 23, chi): đối ứng nhóm TT133-123{1281[N], 1288[N]} + TT133-251{2281[N], 2288[N]} + TT133-253{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 23.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mở rộng nguồn "thanh toán qua phải trả/phải thu của giao dịch đầu tư tài chính" cho mã này: khoản trả 331 (hoặc thu 131) của chứng từ mua (bán) công cụ nợ / góp vốn vào mã này thay vì mã 02 (01).

**24** 4. Tiền thu hồi cho vay, đầu tư góp vốn vào đơn vị khác · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu từ việc rút tiền gửi ngân hàng có kỳ hạn gốc trên 3 tháng; Tiền thu hồi lại gốc đã cho vay, gốc trái phiếu, cổ phiếu ưu đãi được phân loại là nợ phải trả và các công cụ nợ của đơn vị khác, tổng số tiền đã thu hồi do bán lại hoặc thanh lý các khoản vốn đã đầu tư vào đơn vị khác (kể cả tiền thu nợ phải thu bán công cụ vốn từ kỳ trước) trong kỳ báo cáo. Chỉ tiêu này không bao gồm tiền thu từ bán các công cụ nợ được coi là các khoản tương đương tiền và bán các công cụ nợ được phân loại là chứng khoán kinh doanh; Không bao gồm các khoản thu hồi bằng tài sản phi tiền tệ hoặc chuyển công cụ nợ thành công cụ vố …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 24, thu): đối ứng nhóm TT133-123{1281[N], 1288[N]} + TT133-251{2281[N], 2288[N]} + TT133-253{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 24.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Mở rộng nguồn "thanh toán qua phải trả/phải thu của giao dịch đầu tư tài chính" cho mã này: khoản trả 331 (hoặc thu 131) của chứng từ mua (bán) công cụ nợ / góp vốn vào mã này thay vì mã 02 (01).

**25** 5. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số tiền thu về các khoản tiền lãi cho vay, lãi tiền gửi, lãi trái phiếu, cổ tức và lợi nhuận nhận được từ đầu tư vốn vào các đơn vị khác trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản lãi, cổ tức nhận được bằng cổ phiếu hoặc bằng tài sản phi tiền tệ. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán TK 515.»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 25, thu): đối ứng nhóm TT133-B02-21{515}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**30** Lưu chuyển tiền thuần từ hoạt động đầu tư · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 30 = Mã số 21 + Mã số 22 + Mã số 23 + Mã số 24 + Mã số 25.»
- erp2: công thức ms_21+ms_22+ms_23+ms_24+ms_25
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 30 = Mã số 21 + Mã số 22 + Mã số 23 + Mã số 24 + Mã số 25" của hướng dẫn.

**31** 1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã thu do các chủ sở hữu của doanh nghiệp góp vốn trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản vay và nợ được chuyển thành vốn, khoản lợi nhuận sau thuế chưa phân phối chuyển thành vốn góp (kể cả trả cổ tức bằng cổ phiếu) hoặc nhận vốn góp của chủ sở hữu bằng tài sản phi tiền tệ. Đối với công ty cổ phần, chỉ tiêu này phản ánh số tiền đã thu do phát hành cổ phiếu phổ thông theo giá thực tế phát hành, kể cả tiền thu từ phát hành cổ phiếu ưu đãi được phân loại là vốn chủ sở hữu nhưng không bao gồm số tiền đã thu do phát hành cổ phiếu ưu đãi được phân loại là nợ phải trả. Số liệu để ghi vào chỉ tiêu này …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 31, thu): đối ứng nhóm TT133-511{4111[C]} + TT133-512{4112} + TT133-513{4118[C]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**32** 2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu của doanh nghiệp đã phát hành · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả do hoàn lại vốn góp cho các chủ sở hữu của doanh nghiệp dưới các hình thức hoàn trả bằng tiền hoặc mua lại cổ phiếu của doanh nghiệp đã phát hành bằng tiền để hủy bỏ hoặc sử dụng làm cổ phiếu quỹ trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản trả lại cổ phiếu ưu đãi được phân loại là nợ phải trả, vốn góp của chủ sở hữu bằng tài sản phi tiền tệ hoặc sử dụng vốn góp để bù lỗ kinh doanh. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán chi tiết các TK 411, 419 trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (... …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 32, chi): đối ứng nhóm TT133-511{4111[C]} + TT133-512{4112} + TT133-514{419[N]}
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**33** 3. Tiền thu từ đi vay · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã nhận được trong kỳ do doanh nghiệp đi vay kể cả phát hành trái phiếu các tổ chức tài chính, tín dụng và các đối tượng khác trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản đi vay bằng tài sản phi tiền tệ hoặc nợ thuê tài chính. Trường hợp vay dưới hình thức phát hành cổ phiếu ưu đãi, chỉ tiêu này phản ánh tổng số tiền đã nhận được trong kỳ do doanh nghiệp phát hành cổ phiếu ưu đãi được phân loại là nợ phải trả. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112, các tài khoản phải trả (chi tiết tiền vay nhận được chuyển trả ngay các khoản nợ phải trả) sau khi đối chiếu với sổ kế toán ch …»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 33, thu): đối ứng nhóm TT133-416{3411[C], 3412[C]} + TT133-425{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 33.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 33.

**34** 4. Tiền trả nợ gốc vay và nợ thuê tài chính · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền đã trả về khoản nợ gốc vay, cổ phiếu ưu đãi được phân loại là nợ phải trả và tổng số tiền đã trả về nợ gốc thuê tài chính trong kỳ báo cáo. Chỉ tiêu này không bao gồm các khoản trả gốc vay, nợ gốc thuê tài chính bằng tài sản phi tiền tệ hoặc chuyển nợ vay, nợ gốc thuê tài chính thành vốn góp. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sổ kế toán các tài khoản phải thu (phần tiền trả nợ vay từ tiền thu các khoản phải thu), sau khi đối chiếu với sổ kế toán chi tiết TK 341, 4111 trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 34, chi): đối ứng nhóm TT133-416{3411[C], 3412[C]} + TT133-425{trống}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 34.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 34.

**35** 5. Cổ tức, lợi nhuận đã trả cho chủ sở hữu · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp** (đã sửa, nhóm 2: quy tắc dòng tiền, vai trò dòng tiền và cờ nợ trên tài khoản chi tiết)

- Hướng dẫn: «được lập căn cứ vào tổng số tiền cổ tức và lợi nhuận đã trả cho các chủ sở hữu của doanh nghiệp (kể cả số thuế thu nhập cá nhân đã nộp thay cho chủ sở hữu) trong kỳ báo cáo. Chỉ tiêu này không bao gồm khoản lợi nhuận được chuyển thành vốn góp của chủ sở hữu, trả cổ tức bằng cổ phiếu hoặc trả bằng tài sản phi tiền tệ và các khoản lợi nhuận đã dùng để trích lập các quỹ. Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các TK 111, 112 sau khi đối chiếu với sổ kế toán các TK 421, 338 (chi tiết số tiền đã trả về cổ tức và lợi nhuận) trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...).»
- erp2: dòng tiền (nguồn cashDirect, chỉ tiêu 35, chi): đối ứng nhóm TT133-517a{4211} + TT133-517b{4212}
- Vì sao lệch trước khi sửa: Như B03 gián tiếp mã 35.
- Cách sửa (đề xuất giai đoạn A; cách làm thực tế ở mục 7): Như B03 gián tiếp mã 35.

**40** Lưu chuyển tiền thuần từ hoạt động tài chính · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 40 = Mã số 31 + Mã số 32 + Mã số 33 + Mã số 34 + Mã số 35.»
- erp2: công thức ms_31+ms_32+ms_33+ms_34+ms_35
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 40 = Mã số 31 + Mã số 32 + Mã số 33 + Mã số 34 + Mã số 35" của hướng dẫn.

**50** Lưu chuyển tiền thuần trong kỳ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «Mã số 50 = Mã số 20 + Mã số 30 + Mã số 40.»
- erp2: công thức ms_20+ms_30+ms_40
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 50 = Mã số 20 + Mã số 30 + Mã số 40" của hướng dẫn.

**60** Tiền và tương đương tiền đầu kỳ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số liệu chỉ tiêu “Tiền và tương đương tiền” đầu kỳ báo cáo (Mã số 110, cột “Số đầu năm” trên Báo cáo tình hình tài chính).»
- erp2: số dư đầu kỳ (Nợ trừ Có) của nhóm TT133-110{1111[N], 1112[N], 1121[N], 1122[N]}
- Vì sao khớp: Số dư kỳ đầu của nhóm đã nêu; không có tín hiệu lệch tập tài khoản so với hướng dẫn.

**61** Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào tổng số chênh lệch tỷ giá hối đoái do đánh giá lại số dư cuối kỳ của tiền và các khoản tương đương tiền bằng ngoại tệ (Mã số 110 của Báo cáo tình hình tài chính) tại thời điểm cuối kỳ báo cáo. Số liệu để ghi vào chỉ tiêu này được lấy từ sổ kế toán các TK 111, 112, 128 và các tài khoản liên quan (chi tiết các khoản thỏa mãn định nghĩa là tương đương tiền), sau khi đối chiếu với sổ kế toán chi tiết TK 413 trong kỳ báo cáo. Chỉ tiêu này được ghi bằng số dương nếu có lãi tỷ giá và được ghi bằng số âm dưới hình thức ghi trong ngoặc đơn (...) nếu phát sinh lỗ tỷ giá.»
- erp2: fs.fxRevaluation: scope="cash"; kind="net"
- Vì sao khớp: Tập tài khoản hướng dẫn nêu đều có trong quy tắc (hoặc trong phần chi/thu còn lại của mã 06, 07); script so không thấy tài khoản thừa hay thiếu; bên thu/chi và dấu khớp chữ hướng dẫn.

**70** Tiền và tương đương tiền cuối kỳ · Điều 81, Công báo 1099 + 1100 đến 1107 + 1108/2016 · **khớp**

- Hướng dẫn: «được lập căn cứ vào số liệu chỉ tiêu “Tiền và tương đương tiền” cuối kỳ báo cáo (Mã số 110, cột “Số cuối năm” trên Báo cáo tình hình tài chính). Chỉ tiêu này bằng số “Tổng cộng” của các chỉ tiêu Mã số 50, 60 và 61 và bằng chỉ tiêu Mã số 110 cột “Số cuối năm” trên Báo cáo tình hình tài chính kỳ đó. Mã số 70 = Mã số 50 + Mã số 60 + Mã số 61.»
- erp2: công thức ms_50+ms_60+ms_61
- Vì sao khớp: Công thức erp2 trùng chữ "Mã số 70 = Mã số 50 + Mã số 60 + Mã số 61" của hướng dẫn.

### TT133 · B01-DNNKLT, B01-DNSN, B02-DNSN (bộ của năm không còn hoạt động liên tục và của doanh nghiệp siêu nhỏ)

Thiết kế: `docs/design/accounting-fields/bctc-bo-sung.md` mục 1 và 2. Ba mẫu này dùng chung nhóm báo cáo (`TT133-…`) và nguồn `fs.*` của B01a-DNN và B02-DNN, vì hướng dẫn lập của chúng trỏ về các chỉ tiêu đó ("howToSameAs") hoặc nêu cùng tài khoản. Tập lệnh sinh: `scripts/circulars/tt133_gen_sets.py` (tên dòng, mã số, thứ tự và công thức của dòng tổng lấy từ tệp mẫu; dòng ẩn `h_<mã>_<mã gốc>` chỉ để cộng, có lý do trong `HIDDEN_ROWS` của `tt99-compare.mjs`). Mọi phán quyết là **khớp**.

**B01-DNNKLT** (Công báo 1105 + 1106, trang 1 đến 3). Chỉ tiêu cùng tên với B01a-DNN lấy đúng nguồn của chỉ tiêu đó: 110, 121 đến 123, 131 đến 135, 311 đến 320, 411 đến 417 cùng mã; 160 lấy nguồn mã 170 của B01a (xây dựng cơ bản dở dang), 171 và 172 lấy nguồn mã 181 và 182. Khác B01a ở bốn chỗ, đúng theo hướng dẫn của mẫu KLT:

- Không có dòng dự phòng (mẫu không có 124, 136, 142): 120 = 121 + 122 + 123, 130 = 131 + 132 + 133 + 134 + 135; số dư Có của các tài khoản dự phòng không bị trừ vào dòng nào.
- 140 là số dư Nợ các TK 151 đến 157 (nhóm TT133-141), không trừ dự phòng.
- 150 là số dư Nợ TK 211, 217 trừ số dư Có TK 214 (nhóm 221, 222, 231, 232 cộng lại): một dòng, không tách nguyên giá và hao mòn.
- 170 = 171 + 172 (mục "Tài sản khác"; B01a-DNN gọi mục này là VIII, mã 180).

**B01-DNSN** (Công báo 1105 + 1106, trang 26 đến 27). Mỗi chỉ tiêu tổng hợp cộng các dòng của B01a-DNN theo tài khoản mà hướng dẫn nêu: 120 = 121 đến 124 (TK 121, 228, 128 trừ 2291, 2292); 130 = 131 đến 136 (TK 131, 136, 138, 141, 334, 338, 1288 cho vay, 331 trả trước, trừ 2293); 140 = 141 + 142 (TK 151 đến 157 trừ 2294); 150 = 151 + 152 + 161 + 162 (TK 211, 217 trừ 214); 160 = 170 + 181 + 182 (TK 133, 241, 242, 333); 310 = 311; 320 = 312; 330 = 313; 340 = 314; 350 = 316 (TK 341); 360 = 315 + 317 + 318 + 319 + 320 (TK 1388, 335, 336, 338, 352, 353, 356); 410 = 411 + 412 + 413 (TK 411); 420 = số của 417 của B01a (TK 421 cộng phần lãi lỗ chưa kết chuyển); 430 = 414 + 416 (TK 418 trừ TK 419, đúng chữ hướng dẫn; TK 413 không có số dư cuối kỳ theo Điều 52, nếu còn số dư thì màn báo cáo cảnh báo "chưa kết chuyển", số không in vào mã 430). Dòng chỉ tiêu 110 và 350 cần tài khoản chi tiết do công ty tự mở (như B01a: Điều 10).

**B02-DNSN** (Công báo 1105 + 1106, trang 28). 01 = doanh thu trừ giảm trừ (cùng nguồn với 10 của B02-DNN), 02 = nguồn của 11 (TK 632), 03 = nguồn của 24 (TK 642), 04 = 21 trừ 22 cộng 31 trừ 32 của B02-DNN (TK 515, 711 trừ 635, 811), 06 = nguồn của 51 (TK 821); 05 = 01 − 02 − 03 + 04 và 07 = 05 − 06 theo công thức in trên mẫu. Ba phán quyết "đọc số kết chuyển sang 911" của 02, 03, 06 nằm trong `howto-verdicts.json`.

## 7. Điều đã làm và chưa làm (giai đoạn B, 2026-12-10)

**Đã làm, theo nhóm nguyên nhân.** Mỗi nhóm một commit, có test cho cả hai thông tư (mẫu bút toán vào đúng mã, B01 cân, B03 mã 70 bằng tiền trên B01):

- Nhóm 1 (công thức, nhóm tài khoản): sửa công thức và nhóm trong khuôn và migration; B02 mã 22, 23 theo tỷ giá thuần, mã 31, 32 thanh lý ghi tổng.
- Nhóm 2 (quy tắc dòng tiền): đối ứng sửa trong `flow-profiles.ts` và nguồn `accountMovement`. Thay vì gán nhóm đánh dấu (TT99-B03*) cho từng tài khoản, tài khoản chi tiết có thuộc tính `cashFlowRole` (lãi vay, đầu tư, tài chính) và `liabilityClass`; lý do: nhóm đánh dấu làm tài khoản rời khỏi nhóm B01 của nó nên B01 mất cân, còn thuộc tính thì không đổi nhóm. Trả hoặc thu qua 331, 131 của giao dịch đầu tư tài chính vào mã 25, 26 (TT133 mã 23, 24); dư Nợ 331 và dư Có 131 vào mã 09, 11 (TT133 mã 10, 12).
- Nhóm 3 (kỳ hạn, 81 dòng B01): nguồn `balanceBySide` có tham số `term`. Kỳ hạn còn lại tính tại ngày báo cáo từ lịch đến hạn (ngày, số tiền) khai trên tài khoản chi tiết, phần dài hạn đến hạn trong 12 tháng chuyển sang dòng ngắn; kỳ hạn gốc chỉ cho tương đương tiền (3 tháng trở xuống) và 242; 131, 331 và mọi tài khoản có sổ thanh toán chia theo ngày đến hạn từng chứng từ; khoản ứng trước (131 dư Có, 331 dư Nợ) lấy ngày dự kiến giao hoặc nhận trên phiếu thu, chi (`paymentEntries.expectedDeliveryDate`); dự phòng đi theo kỳ hạn của tài sản (`provisionFor`). Cài đặt "chu kỳ kinh doanh thông thường" (`account_settings.normal_operating_cycle_months`, từ 12, mặc định 12) chỉ áp cho dòng có chữ đó. Thiếu dữ liệu thì dòng giữ số như cũ (B01 vẫn cân) và màn hình báo cáo (không phải bản in) cảnh báo, nêu tên tài khoản.
- Nhóm 4 (theo bản chất): cờ `restrictedUse` đưa tiền hạn chế sử dụng từ mã 111 sang mã 165; cờ `liabilityClass` đưa cổ phiếu ưu đãi phân loại là nợ phải trả vào mã 341 (TT133 316, 425). Hai cờ nhập trên tài khoản chi tiết, cùng màn với kỳ hạn.
- Nhóm 5: B03 mã 60 bằng mã 110 của B01 tại ngày trước kỳ, gồm tương đương tiền theo kỳ hạn gốc; dòng kiểm tiền cuối kỳ đọc cùng nguồn (`balanceBySide` tham số `at: opening`). Dòng 60 của TT99 gồm hai dòng ẩn (tiền, tương đương tiền), của TT133 một dòng.
- B02 mã 70, 71 (lãi cơ bản, lãi suy giảm trên cổ phiếu, chỉ công ty cổ phần): số cổ phiếu phổ thông bình quân gia quyền, số cổ phiếu dự kiến phát hành thêm, số trích quỹ khen thưởng, phúc lợi (ước tính) và hai khoản điều chỉnh lợi nhuận nhập trên **năm tài chính** (Danh mục, Năm tài chính, nhóm "Lãi trên cổ phiếu"). Lãi = (lợi nhuận sau thuế mã 60 + điều chỉnh − trích quỹ) / số cổ phiếu; năm chưa nhập số cổ phiếu thì hai dòng trống và ẩn. Nguồn `tt99.perShareInput`; chỉ TT99 có hai mã này.

**Phán quyết cho tín hiệu "lấy số".** Mỗi tín hiệu (tài khoản hướng dẫn nêu mà erp2 không cộng, hoặc ngược lại) có một phán quyết và lý do trong `tests/fixtures/circulars/{tt99,tt133}/howto-verdicts.json`. `--strict` đỏ khi thiếu phán quyết, khi phán quyết là `lệch`, hoặc khi phán quyết không còn tín hiệu. Hai lệnh `node --no-warnings scripts/circulars/tt99-compare.mjs --strict` và `CIRCULAR_PROFILE=tt133 node --no-warnings scripts/circulars/tt99-compare.mjs --strict` thoát 0.

**Không còn phán quyết "chủ đích".** Văn bản hướng dẫn là chuẩn: mỗi phán quyết là `khớp` và lý do dẫn câu của thông tư; `--strict` đỏ với mọi phán quyết khác `khớp`. Các chỗ từng để lệch đã sửa:

- B02 TT133 mã 02: lọc đối ứng Có 111, 112, 131 (`requireCounter`), loại 911; test có Nợ 511/Có 911 và Nợ 511/Có 33311.
- Mã 01 trực tiếp (cả hai thông tư): tiền thu có đối ứng 515 cùng chứng từ với 121 vào mã 01; 515 đứng riêng vào mã 27 (TT133 mã 25). Test hai thông tư.
- 171: vai trò dòng tiền (`cashFlowRole`) trên tài khoản chi tiết 171: đầu tư vào mã 23/24, tài chính vào mã 33/34; thiếu vai trò thì mã 33/34 và màn báo cáo cảnh báo (`ACCOUNTING_REPORT_MISSING_CLASSIFICATION`, lý do `cashFlowRole`). Test cả ba trường hợp.
- 344 (TT99): kết cấu chỉ ghi "Số dư bên Có" (Công báo 1571 + 1572, tr. 45-46), nên `balance_must_be` Credit (migration 202612100900) và không còn dư Nợ đi vào phải thu khác. TT133 không có 344; 141, 1368 đã Nợ bắt buộc; 1381, 1386 thuộc 138 "có thể có số dư bên Có" nên giữ hai bên (câu dẫn nguyên văn trong phán quyết).
- 635 (chi phí đi vay) và 217 (bất động sản đầu tư): màn báo cáo cảnh báo khi 635 có phát sinh mà chưa tài khoản chi tiết nào thuộc nhóm Chi phí đi vay, và khi 217 có số dư mà chưa tài khoản nào thuộc nhóm bất động sản đầu tư (1288 đã có cảnh báo kỳ hạn). Test và kiểm trình duyệt ở bốn độ rộng.

**Chưa chạy số trên dữ liệu staging.** Kết luận dựa vào test trên cơ sở dữ liệu cô lập và kiểm trình duyệt ở bản dev; số trước và sau trên staging chưa so.
