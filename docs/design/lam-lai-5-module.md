# Làm lại năm module cài đặt (chủ, 2026-12-12)

Chủ khoanh Quy trình duyệt, Đánh số chứng từ, In ấn, AI, Tình trạng hệ thống: "làm rất nham nhở", "cái tôi cần là ui/ux thông minh hơn, tiện dụng hơn, dễ hiểu và dễ dùng, chứ không phải nhồi nhét 1 đống chữ vào". Ngăn "Thêm bước duyệt" chỉ là một ví dụ nhỏ trong rất nhiều chỗ.

Tài liệu này thay hướng của [soat-nham-nho.md](soat-nham-nho.md) (danh sách lỗi vẫn dùng để đối chiếu). Ảnh hiện trạng: `storage/ui-workflow/soat-nham-nho/`.

> Chủ, 2026-12-12: "bản phác thảo chỉ là tham khảo thôi". Bố cục cụ thể trong tài liệu này (hàng luồng có ô +, dựng số bằng mảnh, ngăn mẫu lấy xem trước làm chính…) là gợi ý, không bắt chép. Thứ bắt buộc là Nguyên tắc và việc chính của từng module; người dựng chọn cách tốt nhất, và phải tự so với vài sản phẩm làm tốt việc tương tự trước khi chốt.

## Nguyên tắc

1. Mỗi module làm tốt một việc chính người dùng vào để làm; việc đó phải thấy ngay, làm ngay.
2. ~~Ít chữ~~ **BỎ** (chủ, 2026-12-12: "bạn loại bỏ nguyên tắc ít chữ đi, chứ càng điều chỉnh nó càng khó dùng quá"). Mô tả ngắn dưới tiêu đề, dòng gợi ý dưới ô, nhãn đầy đủ được dùng khi giúp hiểu; xem nguyên tắc 15 trong [vong-3-day-dan.md](vong-3-day-dan.md).
3. Máy làm thay người: điền sẵn giá trị hay dùng, tự đặt tên, chọn thay vì gõ, xem trước kết quả thay vì mô tả; cái hiếm dùng chỉ hiện khi cần.
4. Không lặp: nhãn, biểu tượng, dòng phụ giống nhau trên mọi dòng thì bỏ; nhãn chỉ khi khác thường.
5. Không hiện thứ rỗng: nút mở ra hộp trống (Tham số của loại không có tham số) thì ẩn nút.
6. Một khuôn cho cả năm module (mục "Phần chung").
7. Giữ đủ chức năng đang có; chỉ đổi cách làm.
8. Sinh động bằng biểu tượng và màu (chủ, 2026-12-12: "có thể thêm icon để kết hợp hoặc phối màu sắc cho sinh động"). Biểu tượng thay chữ ở chỗ hình nói được ý (loại người duyệt, loại tệp Word/Excel, trạng thái, mảnh của số chứng từ, từng dòng tình trạng hệ thống); màu mang nghĩa và nhất quán (mỗi nhóm hoặc loại một màu riêng trong ô biểu tượng nền nhạt, trạng thái màu tươi). Biểu tượng phải khác nhau theo nghĩa; một biểu tượng giống hệt trên mọi dòng vẫn là nhiễu (nguyên tắc 4). Màu chỉ qua token ngữ nghĩa và bảng màu biểu đồ trong client/theme, không mã màu cứng; đủ tương phản ở chế độ tối.

## Phần chung

- **Đầu trang**: dải tab trang chung (như In ấn, AI đang dùng) ở trên cùng cho cả năm module; Quy trình duyệt và Đánh số chuyển sang dải này. Bỏ khối đầu trang lớn (biểu tượng, tiêu đề, câu mô tả) dưới dải tab, vì breadcrumb và tab đã gọi tên trang. Nút chính nằm bên phải hàng công cụ của nội dung.
- **Ngăn kéo**: đầu một hàng (tiêu đề một dòng, phóng to, đóng); chân "Huỷ" và nút chính, cùng phía ở mọi bề rộng, không che nội dung; lỗi ngay dưới ô, chỉ sau khi rời ô hoặc bấm lưu. Thêm và sửa mở ngăn kéo, không sang trang riêng, không hộp thoại giữa màn.
- **Chọn một trong vài**: nút phân đoạn liền nhau, hai đầu ngoài bo `--radius-control` 8px như mọi nút, chỗ nối thẳng (không viên thuốc, cũng không vuông nhọn: chủ sửa 12-12) cho 2 đến 4 lựa chọn ngắn; ô chọn cho nhiều hơn.
- **Điện thoại**: tên trang trên thanh trên cùng một dòng, cắt có dấu ba chấm.

## Quy trình duyệt

Việc chính: chứng từ nào cần ai duyệt, khi nào.

- Cột trái: tên loại; chỉ loại có bước duyệt mới có "n bước" nhỏ bên phải. Bỏ "Duyệt ngay" trên mọi dòng.
- Bên phải: tên loại và công tắc "Cần duyệt". Bỏ "Quy trình phiên bản 1" (phiên bản xem ở lịch sử).
- Luồng là các hàng: hàng "Mọi chứng từ" (luồng mặc định) và mỗi luồng theo điều kiện một hàng ("Trên 500 triệu"). Mỗi hàng là chuỗi ô: Người lập gửi → các bước → Ghi sổ, có ô + giữa các bước. Bấm ô bước: sửa hoặc xoá; bấm +: thêm bước tại đó. Nút "Thêm trường hợp" dưới cùng: chọn điều kiện, tạo hàng mới. Hàng này thay khối "Ai duyệt" cùng hai nút thêm khó phân biệt và thay trang riêng "Luồng duyệt mới".
- Sơ đồ trạng thái (Nháp, Chờ duyệt, Trả lại…) giữ, nhưng gọn vừa nội dung, đường vuông góc, không khung trống lớn.
- Ngăn bước duyệt: hai ô. "Người duyệt" là một ô chọn có danh sách viết sẵn (Trưởng đơn vị của người lập, trên một cấp, trên hai cấp, Phó đơn vị, Người giữ vai trò…, Một người cụ thể…, Người ghi ở một trường của chứng từ…); chọn mục có "…" thì hiện ô chọn tiếp ngay dưới. "Duyệt khi" chỉ có khi thêm bước trong hàng "Mọi chứng từ" và muốn bước riêng có điều kiện: nút phân đoạn "Luôn / Khi…". Ô giá trị tiền có nhóm số và chữ gợi ý. Tên bước máy tự đặt theo người duyệt, sửa được bằng cách bấm vào tên trên đầu ngăn. Phần "nhiều người cùng duyệt" chỉ hiện khi người duyệt là nhóm (vai trò), lời thường: "Cần [một người / tất cả] đồng ý", "Không có ai thì [bỏ qua bước / báo lỗi]". Câu tóm tắt một dòng, nền nhạt, ngay trên chân.
- Nút "Tham số": ẩn khi loại không có tham số; có thì mở ngăn kéo theo khuôn chung.
- Uỷ quyền: giữ; ngăn "Đặt uỷ quyền hộ" theo khuôn chung.
- Lịch sử chạy: các ô lọc một hàng, cùng chiều cao, không nhãn trên ô; "Việc kéo theo lỗi" đổi lời thường theo đúng nghĩa của nó.

## Đánh số chứng từ

Việc chính: số của mỗi loại chứng từ trông thế nào, sửa cho nhanh.

- Cột trái: tên loại, không biểu tượng; nút phân đoạn "Chứng từ / Danh mục" có số trong nút.
- Bên phải: các mẫu là các dòng của một bảng: số ví dụ thật lớn (PT-2026-00001) | Áp dụng khi (lời: "Mọi chứng từ", "Khi loại thanh toán là Thu tiền") | Đặt lại (Theo năm) | Số tiếp theo | nút Sửa hiện sẵn; thao tác hiếm (ngừng dùng, xoá, đổi thứ tự) trong "⋯". Nhãn chỉ khi "Ngừng dùng". Một lớp viền.
- "Nhập số tay" thành công tắc "Cho nhập số tay". Bỏ ô "Số tiếp theo vào ngày" (số tiếp theo đã có trong bảng, tính theo hôm nay).
- Ngăn thêm hoặc sửa mẫu: dựng số bằng các mảnh thay vì gõ mã. Ô "Tiền tố" (PT), rồi nút bật tắt cho các mảnh Năm, Tháng, Ngày, Mã đơn vị, rồi "Số chạy [5 chữ số]", ký tự nối [-]. Xem trước số thật cỡ lớn ở đầu ngăn, đổi ngay khi bấm. Ai cần gõ mẫu tự do thì bật "Gõ mẫu" (giữ chức năng cũ). "Áp dụng khi" theo khuôn "Luôn / Khi…" như Quy trình duyệt. "Số đầu tiên" có chữ gợi ý 1.
- "Lịch sử đánh số": không nhảy sang Nhật ký với chip thô "mod:numbering". Mở ngăn kéo liệt kê thay đổi của loại đang xem (dùng API nhật ký có sẵn); nếu phải dẫn sang Nhật ký thì chip ghi "Đánh số chứng từ".

## In ấn

Việc chính: mỗi loại chứng từ in bằng mẫu nào, xem trước, đổi mẫu.

- Bảng Mẫu in: Tên mẫu | In cho | Tệp (Word, Excel) | Mặc định (dấu ✓ trong cột hẹp, trống nếu không) | Cập nhật. Bỏ hai nhãn có chấm "Mặc định", "Mẫu chuẩn" lặp trên 42 dòng; chỉ mẫu riêng có nhãn "Mẫu riêng". Lọc Tất cả / Mẫu riêng / Mẫu chuẩn thành ô chọn trong hàng công cụ. Chữ xuống dòng, không cắt.
- Ngăn mẫu: phần lớn là xem trước bản in (PDF) của mẫu. Hàng thao tác: In thử, Tải về, Thay tệp; công tắc "Mặc định cho [loại]". Bỏ chữ giải thích nhỏ và nút mờ.
- Tải mẫu mới: ngăn kéo; In cho; Tệp (kéo thả); Tên mẫu tự điền từ tên tệp. Mô tả chuyển sang ngăn mẫu; "Ghi chú bản này" chỉ hỏi khi thay tệp. Bỏ khối giải thích, giữ link "Xem thẻ dữ liệu".
- Thẻ dữ liệu: cột "Ý nghĩa" đang ghi kiểu ("Chữ", "Ngày") chứ không phải ý nghĩa: đổi thành tên thường của trường (Tên công ty, Mã số thuế…), kiểu bỏ hoặc gộp vào ví dụ. Bấm một thẻ là chép.
- Đầu thư, Điều khoản, Tiêu đề in, Nhật ký: theo phần chung (bỏ khối đầu trang và câu mô tả).

## AI

Theo [lam-lai-ai-2.md](lam-lai-ai-2.md) (đã duyệt, mục 12 lấy mặc định) cộng các nguyên tắc trên. Thêm: bỏ đoạn "Agent là người trợ lý…", câu dài dưới "Agent mặc định của nhóm", câu dài dưới bảng; cột "Chỉnh sửa" bỏ (bấm dòng mở ngăn); "Claude · Opus 5.5" không dùng dấu "·".

## Tình trạng hệ thống

Dựng đúng [tinh-trang-2.md](tinh-trang-2.md) (chủ chốt ngày 12/12, chín dòng). Bỏ khối đầu trang và câu "Mọi thứ có đang chạy không."; câu kết luận là đầu trang.

## Vòng 2 (chủ, 2026-12-12 tối: "ui/ux tệ mà khó dùng quá", 6 ảnh)

> Như mọi phần khác của tài liệu này (chủ: "bản phác thảo chỉ là tham khảo"): bắt buộc là các vấn đề phải hết và Nguyên tắc 1–8; mọi bố cục, cột, cách làm ghi dưới đây chỉ là gợi ý. Người dựng tự so với vài sản phẩm làm tốt việc tương tự rồi chọn cách tốt nhất, và ghi lại đã tham khảo gì, chọn gì, vì sao.

Phạm vi (chủ: "không chỉ riêng mấy ảnh tôi gửi"): mọi màn, ngăn kéo, hộp thoại của sáu module (Quy trình duyệt, Đánh số chứng từ, In ấn, AI, Tình trạng hệ thống và các tab kỹ thuật của nó). Thêm cả nhóm Cài đặt cá nhân (/me: Tài khoản và bảo mật, Tuỳ chọn, Thông báo trình duyệt, Agent, Thông báo, API key). Các mục dưới đây là ví dụ chủ chỉ ra, không phải toàn bộ.

**Không bám vào cái đang có (chủ, 2026-12-12: "tôi rất quan tâm đến ui/ux nên bạn đừng bị bias vào thông tin hiện tại mà mấy module nó có").** Cột, khối, số liệu, cách chia màn hiện tại không phải điểm xuất phát. Mỗi màn bắt đầu từ việc người dùng đến đây để làm: ghi 2 đến 4 việc, việc nào hay làm nhất, cần thấy gì để làm xong ít bước nhất. Rồi mới xét từng thứ đang có: giữ, chuyển chỗ khác (ngăn, menu ⋯, màn chi tiết) hay bỏ, có lý do. Một bảng liệt kê mọi bản ghi với mọi cột sẵn có, chỉ đổi kiểu chữ và màu, là chưa làm lại. Thiết kế mới có thể cần dữ liệu app chưa có (ví dụ ảnh xem trước của mẫu in, số chứng từ đã dùng mỗi dãy): ghi ra rồi làm luôn phần server. Mọi tính năng đang có vẫn phải còn chỗ dùng.

Gốc chung: màn vẫn dựng theo cấu trúc dữ liệu (chọn loại bên trái rồi xem bên phải, thẻ số, khối chữ giải thích), không theo việc người dùng làm: nhìn toàn cảnh, sửa nhanh. Điều phối duyệt bằng ảnh ít dữ liệu, chưa tự dùng như người dùng, và đã tự thu hẹp bảy màn kỹ thuật thành "sửa nhẹ".

**Đánh số chứng từ.** Hai cột "chọn loại rồi xem mẫu" bắt bấm từng loại mới biết số của nó, khung phải trống gần hết. Làm lại thành một bảng mọi loại:

- Cột: Loại | Số tiếp theo (chữ lớn) | Đặt lại | Cho nhập tay (công tắc ngay trong dòng).
- Loại có nhiều mẫu thì các mẫu là dòng con thụt vào, mỗi dòng ghi "Khi …".
- Hàng công cụ: ô tìm, lọc Chứng từ / Danh mục.
- Bấm dòng mở ngăn sửa. Lịch sử nằm trong menu ⋯ của dòng.
- Chữ trong ô không gãy dòng vô lý ("Không bao giờ").

**Quy trình duyệt.**

- Tắt "Cần duyệt" mà vẫn hiện luồng "+ Ghi sổ", nút "Thêm trường hợp" và cả sơ đồ duyệt: mâu thuẫn. Khi tắt chỉ còn công tắc và một dòng "Ghi sổ ngay khi lưu". Bật lần đầu thì máy tự tạo bước "Trưởng đơn vị của người lập" rồi mở ngăn bước.
- Danh sách trái phải cho biết loại nào đang cần duyệt (nhãn màu "n bước"), và có lọc "Đang cần duyệt".
- Sơ đồ trạng thái không chiếm nửa trang: thành nút "Sơ đồ" mở ngăn kéo.
- Đầu trang bị cắt mép phải ("Cần duy…") ở bề rộng của chủ. Kiểm từ 1280 đến 1536, sidebar mở và đóng.

**AI, Mức sử dụng.**

- Một ngày dữ liệu thành một cột khổng lồ chiếm cả bề ngang. Trục phải đủ các ngày của khoảng, cột hẹp cố định.
- "Chi phí / Token" là nút viên thuốc: đổi thành nút phân đoạn (hai đầu bo 8px).
- Tiêu đề cột gãy giữa chữ ("Toke n") trong khi cột cuối trống rộng. Cột số vừa nội dung, không bao giờ gãy giữa chữ.
- Ô nhóm theo "Người" đứng lẻ: đưa vào hàng lọc trên cùng.

**Tình trạng hệ thống.**

- Dữ liệu mới có từ hôm nay mà mặc định 7 ngày: chín biểu đồ trống với một chấm ở mép, trông như hỏng. Mặc định là khoảng nhỏ nhất đủ chứa dữ liệu. Trục không vẽ những ngày chưa có dữ liệu.
- Câu đầu trang và các dòng bên dưới nói lại cùng một điều: đầu trang chỉ ghi "2 chỗ cần xem", các dòng nói chi tiết.
- Nội dung thụt vào so với dải tab: phải thẳng lề như AI, In ấn.
- "App mở được, Chưa nối" là một đường chấm suốt hàng: chưa nối thì hàng gọn một dòng, không vẽ trục.

**Bảy màn kỹ thuật** theo đủ nguyên tắc 1–8, không phải sửa nhẹ.

- Lưu trữ tệp:
  - Băng xanh, ba thẻ số và bảng cùng nói "nơi cất tệp". Bảng là chính, còn lại một dòng tình trạng.
  - Ngăn chi tiết theo khung ngăn chung: chữ không tràn, bỏ đoạn giải thích. Giá trị thô (local, fs, private, application) đổi thành lời thường.
- Xác thực:
  - Bỏ đoạn "Trang này chỉ để xem…".
  - Bỏ khối "Chi tiết kỹ thuật" in khoá cấu hình (auth.emailAndPassword…).
  - Đầu bảng dính đè lên dòng khi cuộn (lỗi).
  - Nhãn cột trái gãy dòng.
- Năm màn còn lại xét cùng tiêu chuẩn.

**Kiểm vòng 2:** điều phối tự dùng từng màn như người dùng, ở bề rộng của chủ (khoảng 1500px, sidebar mở và đóng) và ở 390, với dữ liệu ít và dữ liệu nhiều. Đếm số lần bấm cho việc chính và tìm chữ thừa, chữ gãy, chữ tràn.

## Kiểm

Mỗi màn, ngăn kéo, hộp thoại của năm module ở 1440, 1024, 768, 390, sáng và tối, rỗng, có dữ liệu, có lỗi. Đếm chữ trước và sau trên mỗi màn: phải ít đi. Điều phối tự xem từng ảnh và tự bấm các luồng chính trước khi báo chủ.
