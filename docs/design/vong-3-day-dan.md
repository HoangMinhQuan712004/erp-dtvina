# Vòng 3: màn cài đặt phải đầy đặn (chủ, 2026-12-12)

Chủ, sau vòng 2: "mấy cái module bạn sửa tôi thấy nó càng trở nên trống trải mà chả có gì, tôi cực kì khó tính về mặt ui/ux". Ảnh kèm: Quy trình duyệt với ngăn "Trưởng đơn vị".

Tài liệu này sửa hướng của [lam-lai-5-module.md](lam-lai-5-module.md) và các ghi chú vòng 2 (`vong-2-*.md`). Mọi quy tắc giao diện cũ vẫn giữ (danh sách ở mục "Đối chiếu quy tắc" cuối tài liệu).

## Vì sao trống

Nguyên tắc 2, 4, 5 của vòng 1 (ít chữ, bỏ thứ lặp, ẩn thứ rỗng) đều là phép trừ. Vòng 2 trừ tiếp, không có nguyên tắc nào bắt phải thêm. Màn còn lại cái khung, không còn thông tin. Bằng chứng trên staging (`storage/ui-workflow/vong-2-staging/` và ảnh của chủ):

- **Quy trình duyệt:** cột trái chỉ có tên loại chứng từ, không có trạng thái, người duyệt hay số đang chờ. Hai phần ba ngăn phải để trống, chuỗi bước chỉ là một hàng ô nhỏ. Không biết hôm nay ai thật sự sẽ duyệt, đang có bao nhiêu chứng từ chờ, mất bao lâu. Ngăn bước lồng ba lớp khung (ngăn › "Nhóm 2" › "Nguồn"), và câu "Cần [Một người | Tất cả] đồng ý" bị cắt rời.
- **Tác vụ định kỳ:** một dòng bảng, phía dưới trắng cả màn.
- **API key cá nhân:** một biểu tượng nhỏ với dòng "Chưa có khoá nào", nút "Khoá mới" lơ lửng giữa trang.
- **Mức sử dụng AI:** một cột biểu đồ, một dòng bảng, không gợi ý gì thêm.

## Nguyên tắc mới (thắng nguyên tắc 2, 4, 5 cũ khi va nhau)

9. **Đầy bằng thông tin, không bằng chữ.** Chỗ trống được lấp bằng thứ người dùng cần biết: trạng thái, con số, người thật (ảnh đại diện, tên, chức danh), hoạt động gần đây, xem trước kết quả. Không lấp bằng đoạn mô tả. Ở 1440, một màn có dữ liệu không để trống quá khoảng một phần ba vùng nội dung.
10. **Mỗi dòng danh sách là một tấm thẻ thông tin.** Có ô biểu tượng theo màu nhóm, tên, chip trạng thái màu tươi, và 1–2 sự thật chính: ai, bao nhiêu, khi nào. Không bao giờ chỉ có một cái tên.
11. **Ngăn chi tiết có đầu, thân và cột bên.** Đầu là biểu tượng, tên, trạng thái và 3–4 số chính. Thân là việc chính (sơ đồ, bảng, xem trước). Cột bên là hoạt động gần đây hoặc "ai bị ảnh hưởng". Lên đến 1024 thì cột bên xuống dưới.
12. **Màn trống phải dạy và mời.** Có hình minh hoạ hoặc ô biểu tượng lớn theo màu module, một câu nói được lợi ích, một ví dụ cụ thể (một mẫu đã điền) và nút chính ngay trong khối đó. Nút không nằm lơ lửng ở góc.
13. **Xem kết quả ngay khi sửa.** Ngăn sửa có phần "Kết quả" sống: ai sẽ duyệt với một chứng từ mẫu, số chứng từ tiếp theo trông thế nào, mẫu in ra sao, khoá API làm được gì. Ngăn không dùng câu chung chung.
14. **Ít lớp khung.** Trong một ngăn chỉ có một lớp thẻ. Nhóm bên trong tách bằng tiêu đề nhỏ và đường kẻ, không lồng khung trong khung.

Nguyên tắc 1, 3, 6, 7, 8 cũ vẫn giữ. 4 và 5 chỉ áp khi thứ bị bỏ thật sự vô nghĩa.

15. **Nguyên tắc 2 cũ ("Ít chữ") BỊ BỎ HẲN** (chủ, 2026-12-12: "bạn loại bỏ nguyên tắc ít chữ đi, chứ càng điều chỉnh nó càng khó dùng quá"). Chữ được dùng bất cứ khi nào nó giúp người dùng hiểu và làm đúng: một câu mô tả ngắn dưới tiêu đề trang hay tab nói trang này để làm gì; dòng gợi ý dưới ô nói điền gì, ví dụ ra sao, hậu quả của lựa chọn; nhãn đầy đủ nghĩa, không viết tắt; nút có chữ, không chỉ biểu tượng; màn trống giải thích bước tiếp theo. Chỉ tránh đổ đoạn văn dài lặp lại điều ai cũng thấy. Phương án vòng 2 nào đã cắt chữ mà làm khó hiểu thì đưa chữ trở lại.

16. **Vừa đủ, không nhồi** (chủ, 2026-12-12, về bản phác Tình trạng: "sao bạn nhét quá nhiều thứ vào vậy bỏ bớt đi", khoanh đoạn mô tả 3 dòng dưới tab). Nguyên tắc 9 và 15 không có nghĩa là thêm cho đầy:
    - **Mô tả dưới tab:** tối đa MỘT dòng ngắn (khoảng 12 từ), chỉ khi tên tab chưa nói đủ. Không viết đoạn văn, không kể máy đo bao lâu một lần hay lưu bao lâu.
    - **Mỗi thông tin chỉ hiện MỘT lần trên một màn.** Ô số trên cùng không lặp lại dòng bên dưới; sự kiện không lặp cảnh báo. Cái gì đã có trong "Cần xử lý" hay trong bảng thì không làm thêm ô số.
    - **Ô số:** tối đa 4, chỉ những số người dùng nhìn để quyết định. Dưới số nhiều nhất một dòng phụ ngắn, không liệt kê.
    - **Dòng gợi ý dưới ô nhập:** chỉ ở ô dễ hiểu sai, một dòng.
    - **Cột bên** chỉ khi nó trả lời một câu hỏi khác với phần chính.
    - **Thứ tự cân nhắc:** đầu tiên bỏ thứ trùng, sau đó rút chữ, cuối cùng mới thêm. Một màn tốt đọc lướt trong 5 giây là biết tình hình.
    - **Không làm người dùng ngợp** (chủ: "kiểu quá nhiều thông tin làm người dùng bị ngợp á"). Màn chính chỉ bày cái cần thấy ngay: trạng thái, việc cần làm, vài con số chính. Chi tiết (lịch sử, phân tích, giải thích) để trong ngăn hay tab mở khi bấm. Mỗi thẻ dòng có tối đa 3 mẩu thông tin ngoài tên.

17. **Gọn để nhìn tổng quát** (chủ, 2026-12-12, về bản phác vòng 3: "tôi cần mấy cái mockup tối ưu hơn, chứ không gian thừa nhiều quá, nó không đáp ứng được nhu cầu nhìn tổng quát").
    - **Thấy hết trên một màn.** Ở 1440×900, màn chính cho thấy toàn bộ (hoặc gần hết) danh sách và trạng thái của module mà không phải cuộn nhiều. Bố cục mặc định là tổng quát trước: mọi mục trong một bảng hoặc lưới dày. Sửa một mục thì mở ngăn kéo; không dùng khung chính–phụ chỉ xem được một mục một lần.
    - **Mật độ:** bảng theo luật bảng của app (record-layout.md rule 22: dòng 32px, 44px khi chạm, đầu bảng 30px, lề ô 10px, chữ 13px), lề trong thẻ 12px, khoảng cách giữa các khối 12–16px.
    - **Không thẻ rời cách xa.** Danh sách là một khung, các dòng nối nhau bằng đường kẻ mảnh. Không khung nét đứt lớn, không thẻ lồng thẻ.
    - **Thông tin chính nằm ngay trên dòng.** Ví dụ chuỗi bước duyệt viết gọn trong một ô ("Trưởng đơn vị › Kế toán trưởng › Giám đốc tài chính", viết đủ tên vai trò, không viết tắt), không phải một khối cao cho mỗi bước.
    - **Khổ rộng thì dùng hết bề ngang.** Trang dạng form không để nửa màn trắng; dùng hai cột hoặc bảng.

18. **Thứ dùng chung thì dựng cho mọi loại, không theo một loại ví dụ** (chủ, 2026-12-12, về thang "Theo số tiền" trong ngăn luồng duyệt: "có phải chứng từ nào cũng liên quan đến tiền đâu, hoá đơn mua chỉ là 1 trong nhiều chứng từ khác mà. tôi cần cái gì đó tổng quát hơn").
    - Màn cấu hình áp cho nhiều loại chứng từ (luồng duyệt, đánh số, mẫu in, quy trình…) dựng từ khai báo của loại đang sửa: trường, kiểu trường, trạng thái của chính loại đó. Không viết cứng một trường như "Tổng thanh toán", hay một vai trò như "Kế toán trưởng", vào bộ chia, mẫu có sẵn hay khung thử.
    - Bộ chia luồng đổi theo kiểu trường được chọn: số và ngày dùng thang mốc; lựa chọn chia mỗi giá trị một ô, gộp được; có/không ra hai làn; đơn vị chọn theo nhánh tổ chức; người thì chọn người. Luôn có lựa chọn không chia.
    - Ảnh phác và kiểm tra dùng ít nhất ba loại chứng từ thật khác nhau. Trong đó phải có một loại không có trường tiền và một loại không chia gì.

19. **Thông minh là máy chọn bớt, không phải bày thêm** (chủ, 2026-12-12, khoanh khối "Thay đổi gần đây" trên trang đầu Cài đặt hệ thống: "bản phác thảo kiểu cái gì cũng nhét vào nên khá khó chịu"; cùng ngày chê /me v3 "ui/ux hơi tệ và cũng không thông minh").
    - **Mỗi trang một việc.** Trang chỉ chứa thứ phục vụ việc đó. Dòng thời gian, nhật ký, thống kê của module khác không đặt làm cột bên hay khối phụ. Trang đầu Cài đặt hệ thống chỉ để đi tới module và thấy chỗ cần xử lý; "Thay đổi gần đây" là việc của Nhật ký, cùng lắm là một lối "Mở Nhật ký".
    - **Một dòng tối đa ba mẩu ngoài tên** (nhắc lại nguyên tắc 16). Không xếp cùng lúc mô tả, trạng thái, con số "Đang có", việc cần làm và nút trên mọi dòng. Dòng ổn thì chỉ có tên và lối vào. Dòng có việc mới hiện việc đó và nút làm.
    - **Phần thông minh nằm ở việc máy chọn ra MỘT điều quan trọng nhất** và cho làm ngay. Nó không phải thêm khối gợi ý, biểu đồ hay số liệu. Mỗi trang có nhiều nhất một khối gợi ý ở đầu; gợi ý thứ hai trở đi xếp vào sau một cú bấm.
    - **Soát trước khi đưa:** với mỗi khối, hỏi "bỏ nó đi người dùng có mất gì để làm việc của trang này không". Không mất thì bỏ.

20. **Luật giao diện của app áp nguyên cho mọi bản dựng, kể cả bản đã dựng trước đó** (chủ, 2026-12-12: "lúc triển khai bạn đừng có quên quy tắc về bảng ở trên phần mềm đấy", "cả mấy cái lúc build giao diện trước đó nữa, không được quên các quy tắc về mặt giao diện đâu đấy").
    - **Vòng 3 chỉ đổi bố cục và nội dung**, không đổi luật giao diện. Mọi màn dựng ra phải theo `.agents/rules/record-layout.md` (nó thắng các luật cũ hơn), `components.md`, `line-details.md` và `i18n-vi.md`.
    - **Bảng nào cũng là bảng của app:** `DataTable` với mọi hành vi của nó (cài đặt cột, kéo rộng cột, sắp xếp, lọc, chọn, phân trang, Excel, đầu bảng dính, thẻ trên điện thoại), kích thước theo rule 22, vạch cột mảnh, tên không bị cắt bằng "…", hộp chọn không chạm vạch cột (rule 22a), thao tác dòng bằng `RowActions`. Một bảng trước đây là `DataTable` thì không được thay bằng bảng tự vẽ.
    - **Đo trước khi báo xong:** chạy `scripts/ui-audit/run.mjs --screens <id> --base <app dev>` cho mọi màn đã sửa. Màn chỉ xong khi máy đo báo 0 lỗi, hoặc mỗi lỗi còn lại có lý do được điều phối chấp nhận.
    - **Bản phác cũng vậy:** ảnh phác vẽ theo các kích thước trên để bản dựng khỏi phải chọn giữa ảnh phác và luật.

## Việc người dùng làm ở đây (giữ từ vòng 2)

Mỗi màn bắt đầu từ việc người dùng làm, không từ dữ liệu hôm nay. Dữ liệu mà thiết kế cần nhưng server chưa trả (người duyệt thật hôm nay, số chờ duyệt, thời gian duyệt trung bình, lần dùng gần nhất của khoá…) thì dựng thêm ở server, kèm test.

## Gợi ý từng module (gợi ý, không bắt chép)

- **Quy trình duyệt:**
  - Mỗi dòng loại có ô biểu tượng theo phân hệ, chip "Cần duyệt"/"Ghi sổ ngay", ảnh đại diện người duyệt và số đang chờ.
  - Đầu ngăn phải có số đang chờ, thời gian duyệt trung bình 30 ngày, số bị trả lại.
  - Thân ngăn phải là luồng thành thẻ bước lớn: biểu tượng loại người duyệt, ảnh và tên người sẽ duyệt hôm nay, "cần một người / tất cả".
  - Cột bên là 5 lần chạy gần nhất.
  - Ngăn bước có "Với chứng từ mẫu của Nguyễn Văn A (Phòng Kế toán), người duyệt là: …".
- **Đánh số chứng từ:** bảng đã khá đầy. Thêm số đã dùng mỗi dãy, ngày cấp số gần nhất, và xem trước 3 số tiếp theo trong ngăn.
- **In ấn:** lưới mẫu đã đủ. Ngăn mẫu cần xem trước lớn, bị dùng ở loại nào, lần in gần nhất. Các tab Đầu thư, Điều khoản, Tiêu đề in, Thẻ dữ liệu theo nguyên tắc 10.
- **AI:** Tổng quan có số lượt, chi phí, agent dùng nhiều nhất và người dùng nhiều nhất. Nơi chạy và Skill theo nguyên tắc 10. Khi mới có ít dữ liệu, Mức sử dụng cho xem 7 ngày rõ ràng, không phải một cột lẻ trên trục 30 ngày.
- **Tình trạng hệ thống:**
  - Tác vụ định kỳ: mỗi tác vụ là một thẻ có lịch 14 lần chạy gần nhất (ô xanh/đỏ), lần tới, thời gian chạy.
  - Việc nền: số đang chờ, đang chạy, lỗi 24 giờ, kèm biểu đồ nhỏ.
  - Lưu trữ, Xác thực, API key, CSDL, Plugin: đầu có số chính, dòng theo nguyên tắc 10.
- **Cá nhân (/me):**
  - Tài khoản và bảo mật: phiên đăng nhập đang mở (thiết bị, nơi, lúc), lần đổi mật khẩu gần nhất.
  - API key: màn trống theo nguyên tắc 12; khi có khoá thì có lần dùng gần nhất và quyền tóm tắt.
  - Thông báo: nhóm theo việc, có xem trước một thông báo mẫu.
  - Agent: cuộc trò chuyện gần đây.

## Cách làm

1. **Tham khảo trước.** Mở ít nhất 5 sản phẩm làm tốt việc tương tự (ví dụ Linear, Stripe Dashboard, Vercel, GitHub Settings, Jira workflow, Retool, Notion, Attio, Height, Sentry). Mỗi sản phẩm bấm vào ít nhất 3 ảnh hoặc màn cỡ thật, ghi đường link và điều học được: thứ gì lấp chỗ trống, thẻ dòng có gì, màn trống ra sao.
2. **Phác bằng HTML.** Dùng token màu của `client/theme/themes/default.css`, dữ liệu tiếng Việt như thật, ở 1440 và 390. Lưu vào `storage/ui-workflow/vong-3/<module>/`, chụp PNG.
3. **Điều phối duyệt.** Gửi ảnh cho điều phối duyệt. Chủ cũng xem ảnh trước khi dựng. Chưa đụng code trước khi được duyệt.
4. **Dựng.** Dựng, kiểm bằng trình duyệt ở 1440/1024/768/390, chạy test. Không commit (điều phối commit).

## Đối chiếu quy tắc

Đọc trước khi phác:

- `.agents/rules/components.md`: Control shape, SegmentedButtons bo hai đầu, Drawer frame, không viên thuốc, không thẻ viền một phía, không dấu "·", không gập "n mục ›".
- `.agents/rules/record-layout.md`: một căn hàng, căn giữa chiều cao; đường kẻ cột mảnh.
- `.agents/rules/i18n-vi.md`: từ được giữ tiếng Anh, tên tiếng Việt của thuật ngữ.
- `.agents/rules/line-details.md`, `.agents/rules/performance.md` (mỗi thao tác dưới 100 ms).
- Màu trạng thái tươi, mỗi trạng thái một màu: `docs/design/table.md` mục 4.

Mỗi ghi chú thiết kế có mục "Đối chiếu quy tắc" liệt kê từng quy tắc đã giữ thế nào.
