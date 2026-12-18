# Phân theo loại công ty (2026-12-16)

Trạng thái: chủ đã đồng ý ý tưởng và luồng thiết lập ("đúng ý tôi đấy"). Đang chuẩn bị vẽ màn thiết lập. **Chưa viết mã.**
Nền có sẵn: [tat-phan-he.md](tat-phan-he.md) (bật tắt phân hệ và mục nhỏ), mục "Thiết lập ban đầu" ở `.agents/rules/accounting.md`.

Vấn đề chủ nêu: ERPNext cái gì cũng nhét vào, khó dùng và khó vận hành. App chỉ hiện những gì loại công ty đó cần.

## Hai trục

1. **Ngành nghề** là trục chính, quyết định app có những việc gì. Chọn được nhiều: Thương mại, Dịch vụ, Sản xuất, Xây dựng.
2. **Quy mô** quyết định sổ sách: hộ kinh doanh (TT152/2025), siêu nhỏ (TT58/2026), nhỏ và vừa (TT133), mọi quy mô (TT99).

Loại công ty là cấu hình bật sẵn trên cùng một bộ mã và cùng bộ chứng từ, không tách thành phần mềm khác nhau.

| Ngành      | Luồng chính                                                    | Phân hệ                                 | Giá vốn              |
| ---------- | -------------------------------------------------------------- | --------------------------------------- | -------------------- |
| Thương mại | mua, nhập kho, bán, giao hàng, thu tiền                        | Mua hàng, Kho, Bán hàng                 | giá mua              |
| Dịch vụ    | báo giá, dự án, giao việc, ghi giờ, hoá đơn, thu tiền          | Bán hàng, Dự án                         | chi phí theo dự án   |
| Sản xuất   | đơn bán, tính nguyên liệu, mua, lệnh sản xuất, nhập thành phẩm | như Thương mại, thêm Sản xuất           | giá thành sản phẩm   |
| Xây dựng   | công trình, dự toán, mua vật tư, nghiệm thu, thu tiền theo đợt | Mua hàng, Kho, Bán hàng, Dự án, dự toán | giá thành công trình |

ERPNext không có phần riêng cho dự toán và nghiệm thu xây dựng; phần đó tự thiết kế theo cách làm ở Việt Nam.

## Kế toán ba lớp

- **Luôn có**: thu chi, công nợ, phiếu kế toán, số dư đầu kỳ, thuế, khoá sổ, sổ cái, báo cáo tài chính của đúng chế độ.
- **Bật khi cần**: ngoại tệ, đối chiếu ngân hàng, bảo lãnh, ngân sách, trung tâm chi phí, dự án, phân bổ dần doanh thu và chi phí, tài sản cố định, thuê bao.
- **Chỉ quản trị thấy**: ghi lại sổ, gộp tài khoản, mẫu báo cáo, quy tắc tự động.

Phần mà sổ sẽ sai nếu thiếu thì không được ẩn khi đã phát sinh (hoá đơn ngoại tệ đầu tiên thì bật đánh giá lại tỷ giá). Xây dựng theo TT133 khoá kiểm kê
định kỳ (Phương pháp vận dụng TK 154 trong ngành xây dựng, `storage/legal-sources/tt133/tt133full.txt` dòng 1299).

## Hộ kinh doanh và siêu nhỏ

Là bản tắt Kế toán, thêm sổ đơn giản lấy số từ chứng từ. Không làm bộ máy sổ mới; bút toán vẫn ghi ngầm nên sau này lên TT133 không phải nhập lại. Kèm theo: màn bán tại
quầy gọn và hoá đơn điện tử. Luật đã đối chiếu ở `storage/ui-workflow/loai-cong-ty/luat-ho-sieu-nho.md` (140 câu trích khớp nguyên văn). Điều bắt buộc app phải có:

- Hộ doanh thu trên 1 tỷ đồng một năm bắt buộc dùng hoá đơn điện tử; bán lẻ, ăn uống thì lập từ máy tính tiền. Nối qua một nhà cung cấp dịch vụ, không gửi thẳng cho thuế.
- TT58 dùng từ năm tài chính bắt đầu sau 01/07/2026, tức 01/01/2027 với năm dương lịch. Trước đó siêu nhỏ theo TT132 hoặc chọn TT133.
- Giá xuất kho là bình quân cả kỳ theo kỳ kê khai. Kho mới chốt theo tháng, phải thêm kỳ quý và năm.
- Sổ doanh thu tách theo nhóm ngành cùng tỷ lệ thuế và theo địa điểm kinh doanh: mặt hàng và dòng bán cần nhóm ngành tính thuế, công ty cần danh sách địa điểm. Làm cùng Bán hàng.
- Khoản chi được xếp vào sáu nhóm chi phí của mẫu sổ và đánh dấu không được trừ. Lương chưa có bảng lương thì nhập tay.
- Mẫu tờ khai, tỷ lệ, ngưỡng và mức giảm là dữ liệu có ngày hiệu lực, không viết cứng: riêng năm 2026 mẫu đã đổi ba lần.

Còn phải đối chiếu trước khi dựng tờ khai: từng ô của các tờ khai trong TT89, bảng ngành nghề theo tỷ lệ thuế.

## Luồng thiết lập

Nối vào màn "Thiết lập công ty" đang có, quản trị làm một lần:

1. **Công ty bạn làm gì?** Bốn ngành, chọn được nhiều.
2. **Quy mô nào?** Máy chọn chế độ kế toán phù hợp, và hỏi có dùng phần Kế toán trong app không.
3. **Thông tin công ty**: tên, mã số thuế, địa chỉ, ngày bắt đầu dùng. Kèm danh sách phần sẽ bật, gạt thêm bớt tại chỗ.

Bước 3 hỏi thẳng các lựa chọn dưới đây **ngay trên màn, bày đủ các cách, chọn sẵn một cách** (chủ, 16/12/2026: "sao cái gì bạn cũng ẩn về sau rồi mặc định thế"; đối chiếu màn "Thêm
dữ liệu" của MISA). Không giấu trong danh sách xổ xuống, sau nút "Thay đổi" hay ở trang cài đặt. Luật chung: thứ gì dùng rồi thì khó đổi phải hỏi ở thiết lập ban đầu.

- **Phương pháp tính giá xuất kho** (khi có Kho): bốn cách, chọn sẵn Nhập trước, xuất trước. Đã phát sinh kho thì không đổi được bằng lưu thường. Hộ và siêu nhỏ chỉ có bình quân cả
  kỳ theo luật nên hiện đúng một cách đó.
- **Phương pháp tính thuế GTGT**: khấu trừ hay trực tiếp trên doanh thu. Chọn sẵn theo quy mô: công ty doanh thu từ 1 tỷ đồng một năm là khấu trừ; dưới 1 tỷ là trực tiếp, trừ khi
  tự nguyện khấu trừ; hộ là trực tiếp (Luật thuế GTGT, VBHN114 Điều 11 khoản 2, Điều 12 khoản 2). App chưa có thông tin này: công ty thêm trường phương pháp thuế; trực tiếp thì thuế
  trên hoá đơn mua vào giá nhập, bán ra dùng hoá đơn bán hàng không tách thuế.
- **Đồng tiền hạch toán**: chọn sẵn VND, kèm ô "Có mua bán bằng ngoại tệ" (không chọn thì ẩn ô tiền tệ và tỷ giá).

Không chờ tới bước chọn loại công ty: màn "Thiết lập công ty" đang chạy thêm hai câu giá xuất kho và thuế GTGT cùng đợt 2 Mua hàng, là lúc hoá đơn mua bắt đầu tính theo phương pháp thuế.

Không đưa Thông tư 200 vào lựa chọn vì Thông tư 99 đã thay thế từ 01/01/2026. Hoá đơn điện tử thêm vào màn này khi đã có kết nối nhà cung cấp.

"Hoàn thành" thì máy nạp tài khoản, năm tài chính, thuế, đơn vị tính, kho, cách tính giá vốn. Trang chủ dẫn các bước đầu theo loại:

| Loại       | Bước                                                                            |
| ---------- | ------------------------------------------------------------------------------- |
| Hộ bán lẻ  | hàng hoá, tồn kho, bán đơn đầu tiên                                             |
| Thương mại | nhà cung cấp, khách hàng, hàng hoá, tồn kho và công nợ đầu kỳ, đơn mua đầu tiên |
| Dịch vụ    | khách hàng, dịch vụ và giá, dự án đầu tiên                                      |
| Sản xuất   | nguyên liệu và thành phẩm, định mức, tồn kho, lệnh sản xuất đầu tiên            |
| Xây dựng   | công trình, dự toán, vật tư và nhà cung cấp, nhận vật tư về công trình          |

Loại nào cũng có thêm tài khoản ngân hàng và người dùng.

**Về sau.** Trang "Loại công ty": thêm ngành thì phần mới hiện ra; bớt thì ẩn, dữ liệu giữ nguyên, còn chứng từ dở dang thì báo trước. Đổi chế độ kế toán chỉ từ
đầu năm tài chính. Dự án riêng đặt sẵn câu trả lời bằng cấu hình thì khách không thấy ba bước.

Ngành nào chưa dựng xong phân hệ thì chưa hiện ở bước 1.

## Quyết định của điều phối sau khi xem mẫu (16/12/2026)

Mẫu: [loai-cong-ty-ui.md](loai-cong-ty-ui.md). Mục này thắng khi hai tài liệu khác nhau.

1. **TT133 hay TT99**: bày cả hai, chọn sẵn TT133, không hỏi thêm. Đổi từ đầu năm tài chính.
2. **Siêu nhỏ tự ghi sổ, doanh thu không quá 3 tỷ** thì hỏi thêm "Thuế thu nhập doanh nghiệp tính theo": Lãi (chọn sẵn) hoặc Doanh thu. Chỉ mức này mới được tính theo doanh thu, khi không xác
   định được chi phí (NĐ320 Điều 11, `mua-hang/nd320-2025-1.txt:448`). Cùng cách tính GTGT, câu trả lời quyết định bộ sổ S1, S2, S3 hay S2 kèm S3b (TT58 Điều 5 đến 8). Trên 3 tỷ thì theo lãi, không hỏi.
3. **Siêu nhỏ bắt đầu trong năm 2026**: vẫn lập chứng từ được ngay, sổ theo TT58 tính từ 01/01/2027. Công ty thành lập từ 01/07/2026 có năm tài chính đầu bắt đầu sau ngày đó nên dùng TT58 ngay
   (TT58 dòng 637).
4. **Hộ kinh doanh**: bỏ câu "Đồng tiền hạch toán", luôn là VND vì sổ và tờ khai đều ghi "Đơn vị tiền: Đồng Việt Nam"; giữ ô "Có mua bán bằng ngoại tệ". Địa điểm kinh doanh đầu tiên
   lấy từ địa chỉ; nhóm ngành tính thuế mặc định lấy theo ngành ở bước 1, sửa được trên từng mặt hàng. Không thêm câu hỏi. Phân hệ tên "Sổ và thuế".
5. **Thực tế đích danh** thì "Hàng theo lô" tự bật và không tắt riêng được.
6. **Lớp quản trị** nằm ở một mục "Công cụ kế toán" cuối nhóm Thiết lập, chỉ người quản trị kế toán thấy; mở ra một trang ba nhóm như mẫu. Vẫn tìm được bằng ô tìm kiếm. Nhận nhóm
   "Thanh toán nhiều đợt"; hạn thanh toán trên hoá đơn luôn có, không phụ thuộc nhóm này.
7. **Mặc định của "Phần sẽ bật"**: công ty Thương mại, Sản xuất, Xây dựng bật "Đặt hàng trước khi nhận", hộ kinh doanh tắt. "Đối chiếu ngân hàng" tắt, vì không cần để chạy trọn luồng.
8. **Đồng tiền hạch toán khác VND** chỉ hiện khi đã làm và kiểm phần chuyển báo cáo tài chính sang VND. Trước đó chỉ có VND và ô ngoại tệ.
9. Menu Sản xuất trong mẫu là tạm, chốt khi thiết kế phân hệ đó.

## Thứ tự

**18/12/2026, chủ xếp lại ưu tiên:** Loại công ty (kèm kế toán ba lớp, sổ hộ và siêu nhỏ, chốt giá quý/năm), rồi Bán hàng (kèm bán tại quầy gọn), rồi Sản xuất. Sau đó hoá đơn điện tử, Dự án, Xây dựng. Trước đó: Mua hàng hoàn tất.

## Tiêu chí nghiệm thu

Chủ giao điều phối nghiệm thu theo mục tiêu (16/12/2026): **công ty loại nào chỉ thấy phần loại đó cần, dễ dùng và dễ vận hành.** Một loại công ty chỉ được coi là xong khi đạt
đủ các điều dưới đây, kiểm bằng thao tác thật trên PostgreSQL, không chỉ bằng test.

1. **Vào dùng được ngay.** Người không rành kế toán đi từ lần mở đầu tiên tới chứng từ đầu tiên mà không gặp câu hỏi phải biết kế toán mới trả lời được.
2. **Không thừa.** Đi hết menu, tìm kiếm, thiết lập, phân quyền, thông báo, báo cáo, bản in và Excel: không có mục, ô hay chữ nào của phần loại đó không dùng. Mỗi mục menu phải
   gắn với một việc có trong luồng của loại đó; không gắn được thì tắt.
3. **Không thiếu.** Chạy trọn luồng chính của loại đó từ đầu tới cuối, kể cả sai sót thường gặp (giao thiếu, trả hàng, sửa giá, huỷ), không phải bật thêm gì.
4. **Đúng luật.** Sổ, tờ khai và báo cáo của đúng chế độ, đối chiếu từng cột với văn bản gốc và với một bộ số tính tay.
5. **Đổi được.** Thêm ngành, bớt ngành, đổi chế độ đầu năm: dữ liệu cũ còn đủ, số không đổi.
6. **Một bộ mã.** Không nhánh mã riêng theo loại; loại chỉ là cấu hình. Dự án riêng kéo cập nhật về không phải sửa tay.
7. **Giao diện** đạt luật chung ở bốn khổ, ui-audit 0 lỗi, giống bản vẽ.

Kiểm bằng năm công ty thử, mỗi công ty một bộ dữ liệu một tháng: hộ bán lẻ, siêu nhỏ dịch vụ, thương mại nhỏ và vừa, xưởng sản xuất, nhà thầu xây dựng. Số mục menu của từng loại ghi vào
tài liệu trước khi làm và đếm lại khi nghiệm thu.
