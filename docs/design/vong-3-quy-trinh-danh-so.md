# Vòng 3: Quy trình duyệt và Đánh số chứng từ (bản phác, chưa dựng)

Phác bằng HTML, token màu copy từ `client/theme/themes/default.css`, dữ liệu tiếng Việt minh hoạ. Thư mục: `storage/ui-workflow/vong-3/quy-trinh-danh-so/` (HTML `NN-*.html`, ảnh `NN-*-1440.png` và `-390.png`, nguồn `build.mjs`, ảnh tham khảo trong `tham-khao/`). Chưa đụng code app.

Bản phác đã bị rút hai lần theo chủ ngày 12/12: lần một "nhét quá nhiều thứ, bỏ bớt đi", lần hai "quá nhiều thông tin làm người dùng bị ngợp". Màn chính chỉ còn trạng thái, việc cần làm, vài số chính; thống kê và lịch sử nằm sau nút hoặc tab. Dòng loại chứng từ tối đa ba mẩu ngoài tên (nguyên tắc 16).

## Tham khảo

Đã mở và nhìn (không đăng nhập tài khoản nào):

| Sản phẩm | Link, ảnh đã xem | Học được |
| --- | --- | --- |
| Odoo Studio, quy tắc duyệt | https://www.odoo.com/documentation/18.0/applications/studio/approval_rules.html (2 ảnh: ô duyệt có ảnh đại diện và "Approved on", hộp "Delegate to" gồm Approvers, Until, Notify to). Cộng ảnh bảng Sequence ở https://www.odoo.com/knowledge/article/24775 | Mỗi bước hiện bằng ảnh người duyệt thật, không bằng tên vai trò. Hộp uỷ quyền chỉ có 3 ô. Bảng dãy số gom Prefix, số kế tiếp, bước nhảy vào một bảng. |
| Dribbble, Ledgerline approval rules (Asaad Mahmood) | shot "Ledgerline: approval rules" (mở trang riêng), cộng ba shot đã xem ở vòng 2 (Craze, Niko V., Uscreen) | Đầu màn có ô "Tracing INV-20417 $12,480.00": chọn một chứng từ mẫu rồi cả luồng tính ra theo nó. Đây là gốc của ô "Người duyệt tính theo" và phần Kết quả trong ngăn. Mỗi thẻ luật có biểu tượng, một tiêu đề, một dòng hậu quả. |
| Mobbin, trang công khai Web Toggle UI | https://mobbin.com/explore/web/ui-elements/switch (3 shot: Sana, Rox, Manus) | Sana: đầu quy trình có công tắc, dưới là "Trigger" rồi các bước đánh số thành thẻ. Manus: thẻ có công tắc, tên, một dòng, ngày cập nhật. Rox: công tắc ngay trong dòng bảng. |
| Stripe Invoicing | https://stripe.com/invoicing (2 ảnh chụp trang: lưới biểu tượng và bảng "Invoice age") | Bảng nhỏ có ô màu làm chú thích, mỗi dòng một con số, là cách lấp chỗ trống bằng số liệu mà không viết chữ. Biểu tượng nền nhạt đứng đầu mỗi ý. |
| Jira, trình sửa workflow | https://support.atlassian.com/jira-cloud-administration/docs/work-with-issue-workflows/ (1 ảnh, hai lần tải) | Sơ đồ chiếm thân, bấm một bước thì cột phải mở luật của bước đó theo nhóm; nhãn "Used in 2 projects" cho biết ai bị ảnh hưởng. Ngăn sơ đồ của ta theo hướng sơ đồ là phần tham khảo, sửa nằm ở chỗ khác. |
| Microsoft Power Automate, Approvals | https://learn.microsoft.com/en-us/power-automate/get-started-approvals (1 ảnh) | Mỗi dòng chỉ có ô biểu tượng, tên đậm và một dòng xám. Dòng loại chứng từ của ta theo khuôn đó. |

Giới hạn, nói thẳng: yêu cầu "mỗi sản phẩm ít nhất 3 ảnh" chỉ đạt với Odoo, Dribbble và Mobbin. Jira và Power Automate chỉ tải được 1 ảnh, Stripe 2. Các trang này không mở được: Odoo `applications/productivity/approvals.html` (404), tài liệu GitHub và Stripe (không có ảnh nạp được), Linear docs (52 thẻ ảnh nhưng không nạp), Zapier và Pipefy (trang quảng cáo, chat và cookie che nội dung, không có màn cấu hình). Ảnh các trang này không dùng làm căn cứ.

## Việc người dùng làm ở đây

Quy trình duyệt: (1) biết loại nào đang cần duyệt và hôm nay ai thật sự duyệt; (2) đổi người duyệt hoặc điều kiện của một loại; (3) bật hoặc tắt duyệt; (4) uỷ quyền khi có người vắng; (5) xem chứng từ nào đang kẹt và vì sao. Đánh số chứng từ: (1) xem số kế tiếp của một loại có đúng không; (2) bắt đầu dùng thì đặt tiền tố và số bắt đầu; (3) cho phép nhập số tay; (4) thêm mẫu riêng cho một trường hợp; (5) kịp thấy dãy sắp hết số.

## Từng màn

Ảnh theo thứ tự `01` đến `10`. Cột "Giữ, chuyển, bỏ" so với hiện trạng trên staging (vòng 2).

**01 Theo loại chứng từ, loại cần duyệt** (`01-quy-trinh-co-duyet`, `01b-quy-trinh-danh-sach` cho điện thoại)
- Danh sách trái: mỗi dòng là ô biểu tượng theo phân hệ, tên, chip "Cần duyệt" hoặc "Ghi sổ ngay", và dưới tên là ảnh đại diện cùng tên người duyệt (chỉ loại cần duyệt). Tổng ba mẩu ngoài tên. Lọc Tất cả, Cần duyệt, Ghi sổ ngay có số.
- Ngăn phải: đầu có ô biểu tượng, tên, công tắc Cần duyệt và một hàng ba số (đang chờ, duyệt trung bình, bị trả lại 30 ngày). Dưới là ba nút: Sơ đồ trạng thái, Tham số, Lịch sử chạy. Thân là ô chọn chứng từ mẫu rồi mỗi luồng một thẻ, mỗi bước một hàng: số thứ tự, ô biểu tượng theo loại người duyệt, tên bước, ảnh và tên người duyệt hôm nay; chip chỉ khi bước có điều kiện khác thường (Hạn 3 ngày).
- Giữ: tab, ô tìm, lọc, công tắc, luồng theo điều kiện, "Thêm trường hợp", thêm bước, sơ đồ và tham số (ẩn khi loại không có tham số), "n bước" thành tên người duyệt. Chuyển: sơ đồ, tham số, lịch sử chạy ra nút; mọi thao tác của luồng (đổi điều kiện, bật hoặc ngừng, lên xuống, xoá; đúng các mục menu hiện có `process.admin.flows.*`) vào menu ba chấm của thẻ luồng; nút chèn bước giữa luồng hiện khi rê chuột hoặc chạm giữa hai hàng (khi nghỉ thì ẩn cho gọn). Bỏ: dòng "Người lập bấm Gửi duyệt", dòng "Ghi sổ ngay khi lưu" lặp, cột phải "Lần gửi duyệt gần nhất" (đã có tab Lịch sử chạy và nút), đoạn mô tả dưới tab.

**02 Loại chưa cần duyệt** (`02-quy-trinh-chua-duyet`): một thẻ dạy và mời: ô biểu tượng lớn, một câu, ví dụ chứng từ của Nguyễn Văn An đi qua Trần Thị Mai rồi ghi sổ, nút "Bật Cần duyệt". Bật thì máy tạo bước đầu và mở ngăn bước (giữ từ vòng 2). Hết mâu thuẫn "tắt mà vẫn hiện luồng".

**03 Ngăn sửa bước duyệt** (`03-ngan-buoc-duyet`): thân bên trái là biểu mẫu một lớp (Người duyệt, Duyệt khi, "Cần một người hoặc tất cả đồng ý", "Không có ai thì bỏ qua bước hoặc báo lỗi", sáu tuỳ chọn). Cột phải là Kết quả sống: với chứng từ mẫu, hôm nay bước này do ai duyệt (ảnh, tên, chức danh) và chuyện gì xảy ra nếu người đó vắng. Từ 1024 trở xuống cột phải xuống dưới biểu mẫu. Giữ đủ chức năng: tên bước sửa bằng bút chì, xoá bước, mọi tuỳ chọn. Bỏ khung lồng khung; câu "Cần ... đồng ý" thành một dòng không bị cắt; bỏ câu tóm tắt cuối vì Kết quả đã nói.
Lưu ý khi dựng: vòng 2 có hai nút "Không cho thêm người" và "Không cho chuyển người" (nghĩa phủ định); bản phác viết thành công tắc "Cho thêm người duyệt" và "Cho chuyển người". Khi dựng phải đảo cờ cho đúng, không đổi nghĩa.

**04 Uỷ quyền** (`04-uy-quyen`) và **05 trống** (`05-uy-quyen-trong`): bảng có đường kẻ cột: người vắng, người thay (ảnh và tên), thời gian, loại chứng từ (chip), trạng thái màu tươi (Đang hiệu lực xanh lá, Sắp bắt đầu xanh da trời, Đã kết thúc xanh ngọc, Đã huỷ đỏ), "Huỷ uỷ quyền" cuối dòng. Một câu dưới tab. Giữ ô lọc người và công tắc "Hiện cả đã kết thúc hoặc đã huỷ". Bỏ: dải lịch 14 ngày, cột "đã chuyển", thẻ số (đã thử và rút vì ngợp). Màn trống theo nguyên tắc 12: ô lớn, một câu lợi ích, ví dụ Trần Thị Mai vắng và Lê Hoàng Nam thay, nút ngay trong khối.

**06 Ngăn uỷ quyền** (`06-ngan-uy-quyen`): giữ Người vắng mặt, Người duyệt thay, 3/7/14/30 ngày hoặc Khác, Mọi loại hoặc Chọn loại, "Chuyển cả việc đang chờ". Thêm cột Kết quả: khoảng ngày thật và danh sách 3 việc sẽ chuyển ngay. Một dòng gợi ý duy nhất (người thay không duyệt được chứng từ do chính họ gửi).

**07 Lịch sử chạy** (`07-lich-su-chay`): một hàng công cụ (loại, ô tìm, nút phân đoạn Tất cả, Đang chờ duyệt 14, Có lỗi tự động 2) và bảng: chứng từ và loại, người lập, trạng thái (chip kèm "Lỗi tự động" đỏ khi có), người duyệt hiện tại hoặc cuối cùng với một dòng ngắn (chờ bao lâu, duyệt thay, lý do trả lại), gửi lúc. Bấm dòng mở chi tiết từng bước và "Chạy lại" như hiện nay (giữ ngăn `run-detail`, không phác lại). Bỏ cột "Việc tự động" (gộp vào chip) và hàng thẻ số.

**08 Ngăn sơ đồ** (`08-ngan-so-do`): sơ đồ trạng thái dựng bằng ô màu của từng trạng thái, có mũi tên kèm tên bước chuyển và số hoá đơn đang ở mỗi trạng thái. Một dòng cảnh báo khi có việc tự động lỗi. Bỏ đoạn giải thích từng bước chuyển. Giữ sơ đồ chuẩn (`LifecycleDiagram`) của template ở trang gốc nếu AGENTS.md yêu cầu: bản phác chỉ cho thấy cách gắn số đếm; khi dựng, đặt số đếm vào chính `LifecycleDiagram` thay vì vẽ lại.

**09 Đánh số, bảng** (`09-danh-so`): hàng công cụ (ô tìm, Chứng từ 25, Danh mục 56, Thêm mẫu). Bảng: Loại, Số tiếp theo (chữ mono lớn, chip "Sắp hết số" khi dãy đã dùng từ 90%), Đã dùng kỳ này, Đặt lại, Nhập số tay (công tắc trong dòng), menu ba chấm. Nhóm theo phân hệ có ô biểu tượng; loại nhiều mẫu có dòng con thụt vào với điều kiện bằng lời. Trên 390 mỗi loại là một thẻ (tên, công tắc, số lớn, một dòng). Giữ: nhóm, tìm, lọc, công tắc nhập tay, menu (lịch sử, ngừng dùng, thứ tự). Chuyển: "Cấp gần nhất" và cấu tạo số vào ngăn. Bỏ: dòng mô tả, thẻ số đầu trang (đã thử và rút).

**10 Ngăn dãy số** (`10-ngan-day-so`): biểu mẫu một lớp (Tiền tố, Thêm vào số, Nối bằng, Số chạy, Đặt lại, Áp dụng khi, Gõ mẫu tự do) và cột phải: xem trước số tiếp theo cỡ lớn kèm hai số sau, "Đã dùng năm 2026" và cấp gần nhất, nút "Đặt số tiếp theo" (ngăn `next-drawer` có sẵn), liên kết lịch sử (ngăn `history-drawer` có sẵn). Bỏ các dòng giải thích dài; câu "mẫu đã cấp số nên không đổi chữ mẫu" vẫn cần hiện khi mẫu đã dùng (giữ như hiện nay, không phác lại).

## Dữ liệu server cần thêm (làm kèm test khi dựng)

Quy trình duyệt:
- `GET /process/types`: thêm `approverPeople` (tối đa 3 người của luồng mặc định, tính cho người lập thường gặp nhất 30 ngày qua; không có thì trả tên bước) và cờ `needsApproval`. Số đang chờ đã có (`waitingCount`).
- `GET /process/types/:type`: thêm `stats` (`waitingCount`, thời gian chờ lâu nhất, thời gian duyệt trung bình 30 ngày, số bị trả lại 30 ngày) và `statusCounts` (số chứng từ theo trạng thái, cho ngăn sơ đồ).
- Mới `GET /process/types/:type/sampleDocuments?limit=10`: chứng từ mẫu cho ô "Người duyệt tính theo".
- Mới `POST /process/types/:type/resolve` nhận `documentId` và, tuỳ chọn, bản nháp của một bước đang sửa; trả luồng khớp, người duyệt từng bước sau khi tính chức danh và uỷ quyền, và hành vi khi không có ai. Một endpoint này nuôi cả thẻ bước lẫn cột Kết quả của ngăn.
- `GET /process/types/:type/runs`: mỗi dòng thêm `currentApprover`, `waitingSince`, `delegatedFrom`; phần phản hồi thêm `counts` (đang chờ, có lỗi tự động) cho nút phân đoạn.
- Uỷ quyền: danh sách quản trị thêm chức danh người; mới `POST /approvals/delegations/preview` (người vắng, người thay, khoảng ngày, loại) trả các việc đang chờ sẽ chuyển và xung đột nếu có.

Đánh số:
- `GET /numbering/overview`: mỗi dãy thêm `usedInPeriod`, `capacity`, `nearlyFull`, `lastIssuedAt`, `lastIssuedBy`, `lastIssuedNumber`.
- Mới `GET /numbering/series/:seriesId/next?count=3`: ba số kế tiếp cho ngăn.
- Lịch sử trong ngăn: dùng API nhật ký có sẵn, lấy 2 dòng gần nhất.

Quyền: đọc cần quyền `settings:process` read và `settings:numbering.series` read như hiện nay; các endpoint tính toán chỉ đọc nên không thêm quyền.

## Đối chiếu quy tắc

| Quy tắc | Kết quả |
| --- | --- |
| Nguyên tắc 9 đến 16 (đầy bằng thông tin, thẻ dòng, ngăn đầu thân cột bên, màn trống, kết quả sống, ít lớp khung, chữ vừa đủ) | Có. Thẻ dòng loại tối đa ba mẩu ngoài tên; Kết quả sống ở ngăn bước, ngăn uỷ quyền, ngăn dãy số; màn trống 02 và 05 có ví dụ và nút trong khối; không còn khung trong khung. Đã rút hai lần theo chủ nên màn chính có chỗ trắng ở dưới ở 04 và 07: chủ đã chọn "không ngợp" hơn "kín". |
| Không nút viên thuốc, nút phân đoạn bo hai đầu 8px | Có. Nút phân đoạn dùng `--radius-control`, chỗ nối thẳng. Chip trạng thái bo 6px, không phải viên thuốc. |
| Không dấu "·" ngăn thông tin | Có, chỉ dùng khoảng cách và dấu phẩy. |
| Thẻ không viền một phía | Có. Đường nối giữa các bước là đường bố cục, không phải viền thẻ. |
| Không gập "n mục ›" | Có. Danh sách loại hiện hết trong cột, cuộn; không có gập. |
| Bảng có đường kẻ cột mảnh, ô căn giữa chiều cao | Có (`--table-column-line`, `vertical-align: middle`). |
| Màu trạng thái tươi, mỗi trạng thái một màu | Có, dùng `--status-*` như `docs/design/table.md` mục 4. |
| Máy tính bảng và điện thoại ngang hàng, cảm ứng 44px | 390 đã chụp, nút và ô cao 44px. 768 và 1024 chưa chụp riêng; CSS đã có mốc 1180 (cột bên xuống dưới) nhưng bản dựng phải bật 44px theo `pointer: coarse` chứ không theo bề rộng. |
| Từ giữ tiếng Anh (`i18n-vi.md`) | Không có chữ Anh trong giao diện bản phác. |
| Hiệu năng (dưới 100 ms mỗi thao tác) | Chưa đo (chỉ là bản phác). Danh sách 19 loại và bảng 81 dòng cần phân trang hoặc cuộn ảo ở đánh số khi dựng; endpoint `resolve` phải nhanh vì gọi mỗi lần đổi ô trong ngăn. |
| Bố cục chung `components.md` (khung ngăn: đầu một hàng, chân Huỷ và nút chính) | Có: đầu một hàng với phóng to và đóng, chân Huỷ cùng nút chính bên phải, nút nguy hiểm bên trái. |

Chưa kiểm: chế độ tối, trạng thái lỗi, trạng thái đang tải, bề rộng 768 và 1024.
