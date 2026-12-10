# Báo cáo tài chính bổ sung: bộ báo cáo theo tình trạng của kỳ, Thuyết minh (B09), mẫu không hoạt động liên tục, siêu nhỏ, giữa niên độ

Trạng thái: **thiết kế, chờ chủ dự án duyệt, chưa sửa mã.** Ngày lập 2026-12-10. Lệnh của chủ dự án cùng ngày: "cứ đầy đủ, không thừa và không thiếu theo thông tư" (lệnh gốc: "bắt buộc phải chuẩn thông tin theo thông tư, CẤM THỪA VÀ CẤM THIẾU"; "theo thông tư thì bắt buộc phần mềm phải đúng tuyệt đối"). Phạm vi: mọi mẫu báo cáo tài chính của Thông tư 133/2016/TT-BTC và Thông tư 99/2025/TT-BTC mà erp2 chưa có. Đã có và đúng tuyệt đối, không đổi: TT99 B01-DN, B02-DN, B03-DN; TT133 B01a-DNN, B01b-DNN, B02-DNN, B03-DNN, F01-DNN; phiếu thu, phiếu chi cả hai thông tư.

Nguồn chữ của thông tư dùng ở đây: toàn văn Thông tư 133 (Công báo 1099 + 1100 đến 1107 + 1108, bản trích máy ở `tt133-src/full.txt` của phiên điều phối, đối chiếu mắt với fixture `tests/fixtures/circulars/tt133/`); toàn văn Thông tư 99 (Công báo 1563 + 1564, các tệp Công báo đã tải ở `/tmp/claude-0/cb/`). Fixture TT99 cho các mẫu còn thiếu đang do phiên `tt99-trich` làm, chưa có: phần TT99 của tài liệu này ghi rõ chỗ nào chờ.

## 1. Tình trạng lập báo cáo: lưu theo năm tài chính, không phải cột cố định trên công ty

### 1.1 Thông tư nói gì (nguyên văn)

Thông tư 133, Điều 71 (hệ thống báo cáo):

> 1. Hệ thống báo cáo tài chính năm áp dụng cho các doanh nghiệp nhỏ và vừa **đáp ứng giả định hoạt động liên tục** bao gồm: a) Báo cáo bắt buộc: B01a - DNN, B02 - DNN, B09 - DNN. Tùy theo đặc điểm hoạt động và yêu cầu quản lý, doanh nghiệp có thể lựa chọn lập Báo cáo tình hình tài chính theo Mẫu số B01b - DNN thay cho Mẫu số B01a - DNN. Báo cáo tài chính gửi cho cơ quan thuế phải lập và gửi thêm Bảng cân đối tài khoản (Mẫu số F01 - DNN). b) Báo cáo không bắt buộc mà khuyến khích lập: B03 - DNN.
> 2. Hệ thống báo cáo tài chính năm áp dụng cho các doanh nghiệp nhỏ và vừa **không đáp ứng giả định hoạt động liên tục** bao gồm: a) Báo cáo bắt buộc: B01 - DNNKLT, B02 - DNN, B09 - DNNKLT. b) Báo cáo không bắt buộc mà khuyến khích lập: B03 - DNN.
> 3. Hệ thống báo cáo tài chính năm bắt buộc áp dụng cho các doanh nghiệp **siêu nhỏ** bao gồm: B01 - DNSN, B02 - DNSN, B09 - DNSN. …

Điều 74 (khi không đáp ứng giả định hoạt động liên tục), khoản 1: "…Doanh nghiệp bị coi là không hoạt động liên tục nếu hết thời hạn hoạt động mà không có hồ sơ xin gia hạn hoạt động, bị giải thể, phá sản, chấm dứt hoạt động (phải có văn bản cụ thể gửi cơ quan có thẩm quyền) **trong vòng không quá 12 tháng kể từ thời điểm lập Báo cáo tài chính**. Đối với doanh nghiệp có chu kỳ sản xuất, kinh doanh thông thường hơn 12 tháng thì không quá một chu kỳ sản xuất kinh doanh thông thường." Khoản 3: "Khi không đáp ứng giả định hoạt động liên tục, doanh nghiệp vẫn phải trình bày đủ các Báo cáo tài chính và ghi rõ là: Báo cáo tình hình tài chính … theo Mẫu B01 - DNNKLT; Báo cáo kết quả hoạt động kinh doanh, Báo cáo lưu chuyển tiền tệ được trình bày theo mẫu B02 - DNN và B03 - DNN đáp ứng giả định hoạt động liên tục; Thuyết minh … theo Mẫu B09 - DNNKLT." Khoản 4: "Trường hợp giả định về sự hoạt động liên tục **không còn phù hợp tại thời điểm báo cáo**, doanh nghiệp không phải phân loại tài sản và nợ phải trả thành ngắn hạn và dài hạn mà trình bày theo tính thanh khoản giảm dần."

Điều 74 khoản 2: các trường hợp "vẫn được coi là hoạt động liên tục": đổi hình thức sở hữu, đổi loại hình doanh nghiệp; chuyển đơn vị có tư cách pháp nhân hạch toán độc lập thành đơn vị hạch toán phụ thuộc hoặc ngược lại.

Điều 74 khoản 8 (phần thuyết minh khi giả định không còn phù hợp): thuyết minh khả năng thu hồi, khả năng thanh toán nợ theo thứ tự ưu tiên, khả năng thanh toán cho chủ sở hữu, thời gian thanh toán, và "Lý do không so sánh được thông tin kỳ báo cáo và kỳ so sánh: Do kỳ trước doanh nghiệp trình bày Báo cáo tài chính dựa trên nguyên tắc doanh nghiệp đáp ứng giả định hoạt động liên tục…". Mẫu B09-DNNKLT mục I.5 có dòng "Lý do không đáp ứng giả định hoạt động liên tục."

Thông tư 99, Điều 24 khoản 1: "…Doanh nghiệp bị coi là không hoạt động liên tục nếu doanh nghiệp dự kiến bị giải thể hoặc phá sản hoặc ngừng sản xuất kinh doanh hoặc thu hẹp đáng kể quy mô hoạt động theo quy định trong thời hạn từ 12 tháng trở xuống **kể từ thời điểm kết thúc kỳ kế toán**." Khoản 2: vẫn là hoạt động liên tục khi chuyển đổi loại hình (kể cả cổ phần hóa), chia, tách, hợp nhất, sáp nhập, đổi công ty con thành chi nhánh hoặc ngược lại. Điều 19 khoản 5: "Khi doanh nghiệp thay đổi nguyên tắc lập và trình bày Báo cáo tài chính từ đáp ứng giả định hoạt động liên tục sang không đáp ứng giả định hoạt động liên tục hoặc ngược lại thì doanh nghiệp phải trình bày trên Thuyết minh Báo cáo tài chính về tính chất, số liệu và lý do việc phân loại lại số liệu so sánh … (trừ khi việc này không thể thực hiện được)." Điều 17 liệt kê bộ báo cáo năm (khoản 2a hoạt động liên tục: B01, B02, B03, B09 - DN; khoản 2b không đáp ứng: B01, B02, B03, B09 - DNKLT) và giữa niên độ (khoản 3a: B01a, B02a, B03a, B09a - DN; khoản 3b: B01b, B02b, B03b, B09a - DN).

Thông tư 133 không có điều nào nói thời điểm xác định "siêu nhỏ" hay cách chuyển từ doanh nghiệp nhỏ và vừa sang siêu nhỏ: Điều 2 khoản 1 chỉ nói áp dụng cho doanh nghiệp nhỏ và vừa "(bao gồm cả doanh nghiệp siêu nhỏ) … theo quy định của pháp luật về hỗ trợ doanh nghiệp nhỏ và vừa". Tiêu chí và thời điểm xét quy mô nằm ở luật hỗ trợ doanh nghiệp nhỏ và vừa, **chưa đọc trong đợt này**. Thông tư 99 không có bộ riêng cho doanh nghiệp siêu nhỏ (Điều 17 chỉ liệt kê các bộ ở trên).

### 1.2 Quyết định: lưu theo năm tài chính

Cả hai thông tư gắn tình trạng "hoạt động liên tục" với **thời điểm lập báo cáo / kết thúc kỳ kế toán** và dự kiến trong 12 tháng sau đó; thông tư còn dự liệu chuyển từ liên tục sang không liên tục và ngược lại giữa hai kỳ (TT133 Điều 74 khoản 8, TT99 Điều 19 khoản 5). Một cột cố định trên công ty không diễn đạt được "kỳ trước liên tục, kỳ này không". Vì vậy:

- Thêm cột **`statementBasis`** trên `fiscalYears` (nhóm "Bộ báo cáo tài chính", cạnh nhóm "Lãi trên cổ phiếu" đã có), ba giá trị: `goingConcern` (đáp ứng giả định hoạt động liên tục, mặc định), `notGoingConcern` (không đáp ứng), `micro` (doanh nghiệp siêu nhỏ).
- **Báo cáo của một kỳ dùng tình trạng của năm tài chính chứa ngày cuối kỳ** (`asAt` của báo cáo dạng số dư, `periodEndDate` hoặc ngày cuối của năm cuối trong dải năm của báo cáo dạng kỳ). Khớp với "thời điểm lập / kết thúc kỳ kế toán". Cột so sánh ("Số đầu năm", "Năm trước") giữ khuôn của kỳ đang lập: Điều 74 khoản 8 nói rõ kỳ báo cáo và kỳ so sánh có thể không so sánh được và phải thuyết minh lý do (ô chữ của B09, mục 3).
- **Mặc định khi tạo năm mới**: lấy theo năm liền trước của công ty (năm đầu tiên: `goingConcern`). Migration điền `goingConcern` cho mọi năm đã có (không đổi hành vi nào hiện nay) và có `down` bỏ cột. Giá trị `micro` chỉ nhận khi chế độ là TT133 (TT99 không có bộ siêu nhỏ); `notGoingConcern` nhận ở cả hai chế độ. Máy chủ từ chối giá trị không hợp lệ bằng lỗi chuẩn, trường `fieldViolations` trên `statementBasis`.
- **Ai đổi**: người có quyền sửa Năm tài chính theo quyền danh mục hiện có của module kế toán; không thêm quyền mới, không cấp gì cho "Thành viên", `authenticated:*` hay `member`. Mỗi lần đổi nằm trong Nhật ký của năm tài chính (luật Nhật ký, bản ghi danh mục đã có audit).
- **Chế độ vẫn suy ra từ sơ đồ tài khoản** (`accountingFramework`), không đổi. Tình trạng là ô thứ hai: chế độ (TT99 hay TT133) × tình trạng của năm = bộ mẫu.

Lý do chọn năm tài chính thay vì cột công ty: (a) thông tư đánh giá tại thời điểm báo cáo; (b) công ty mở lại số liệu năm cũ vẫn ra bộ mẫu đúng của năm đó; (c) đã có chỗ nhập theo năm cho lãi trên cổ phiếu và màn Năm tài chính, không cần màn mới; (d) đổi tình trạng của năm này không làm đổi báo cáo năm đã lập.

Điều thiết kế không làm: không tự suy ra "không hoạt động liên tục" hay "siêu nhỏ" từ dữ liệu sổ. Cả hai là xét đoán của doanh nghiệp (Điều 74 khoản 1 đòi văn bản gửi cơ quan có thẩm quyền; quy mô theo luật khác), nên là ô chọn của người có quyền, kèm lời nhắc dẫn Điều 74 / Điều 24 ngay dưới ô.

### 1.3 Bộ mẫu theo (chế độ, tình trạng)

| Chế độ | Tình trạng                                    | Bộ mẫu năm (Điều dẫn)                                                                       | Ghi chú                                                                              |
| ------ | --------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| TT133  | hoạt động liên tục                            | B01a hoặc B01b (chọn), B02-DNN, B09-DNN, F01-DNN (nộp cơ quan thuế), B03-DNN (khuyến khích) | Điều 71 khoản 1. Đã có trừ B09                                                       |
| TT133  | không hoạt động liên tục                      | B01-DNNKLT, B02-DNN, B09-DNNKLT, B03-DNN (khuyến khích)                                     | Điều 71 khoản 2, Điều 74 khoản 3. F01 không thuộc bộ này (Điều 71 khoản 2 không nêu) |
| TT133  | siêu nhỏ                                      | B01-DNSN, B02-DNSN, B09-DNSN                                                                | Điều 71 khoản 3. Không có B03, không có F01                                          |
| TT99   | hoạt động liên tục                            | B01-DN, B02-DN, B03-DN, B09-DN                                                              | Điều 17 khoản 2a. Đã có trừ B09                                                      |
| TT99   | không hoạt động liên tục                      | B01-DNKLT, B02-DNKLT, B03-DNKLT, B09-DNKLT                                                  | Điều 17 khoản 2b. Chờ fixture                                                        |
| TT99   | giữa niên độ (không phải tình trạng, xem 1.5) | dạng đầy đủ B01a, B02a, B03a, B09a - DN; dạng tóm lược B01b, B02b, B03b, B09a - DN          | Điều 17 khoản 3. Chờ fixture                                                         |

F01-DNN: bộ KLT không có F01 theo chữ Điều 71; thiết kế theo chữ (menu và API của F01 chỉ cho năm `goingConcern`). Đây là chỗ chữ thông tư ngắn hơn thực tế nộp thuế; ghi để chủ dự án biết, không tự thêm.

### 1.4 Menu, route, API, in, AI theo tình trạng

- **Menu** (nhóm của chế độ, `client/lib/accounting-framework-routes.ts` mở rộng thành bảng `(chế độ, tình trạng) → tập route`): chỉ hiện route của bộ mẫu **năm tài chính chứa hôm nay**. Route giữ tên cũ cho mẫu đã có (id quyền trang không đổi); thêm route mới: `accountingTt133B01Klt`, `accountingTt133B01Sn`, `accountingTt133B02Sn`, `accountingTt133B09` (một route "Thuyết minh" cho cả ba biến thể B09, biến thể chọn theo năm), và phía TT99 `accountingTt99B09`, `…B01Klt`, `…B02Klt`, `…B03Klt`, giữa niên độ (mục 1.5). Mỗi route mới có `authz` (cùng mục `accounting.reports`), `navigation`, `breadcrumb`, và tên trong `page-permission-titles.ts`.
- **Chọn kỳ khác năm**: mỗi màn báo cáo có chọn kỳ như hiện nay. Chọn kỳ rơi vào năm có tình trạng khác với mẫu của màn đó thì màn hiện một dải thông báo "Năm này lập theo bộ <tên>" kèm nút mở màn đúng của năm này với cùng kỳ, và không chạy báo cáo sai mẫu. Máy chủ từ chối cùng việc đó bằng `FAILED_PRECONDITION` lý do `ACCOUNTING_REPORT_BASIS_MISMATCH` (cùng kiểu `ACCOUNTING_REPORT_FRAMEWORK_MISMATCH` đã có), nên gọi API trực tiếp cũng không ra mẫu sai.
- **API**: `GET /accounting/financial/framework` trả thêm `basis` của năm hiện tại và danh sách mẫu áp dụng (`forms`); thêm `GET /accounting/financial/basis?date=` cho một ngày bất kỳ. `POST /accounting/financial/tt133/:report` nhận thêm `b01klt`, `b01sn`, `b02sn` (và `tt99/:report` nhận `b01klt`, `b02klt`, `b03klt` khi có fixture). Lỗi theo chuẩn `ApiError`; người không có `accounting.reports` view: 403; chưa đăng nhập: 401 (như route hiện có).
- **Mẫu in** (`seeds.ts`, `REGIME_SEEDS` nới thành `(chế độ, tình trạng)`): khóa in mới `tt133.b01klt`, `tt133.b01sn`, `tt133.b02sn`, `tt133.b09`, `tt133.b09klt`, `tt133.b09sn` và phía TT99 sau; `PrintService.pick()` bỏ mẫu cấp sẵn không thuộc bộ của năm. Mẫu in dựng từ fixture bằng `scripts/print/build-templates.ts`, không gõ tay chữ.
- **Gợi ý của AI** (`ai-reports/catalog.ts`, `catalog-words.ts`): mục `tt133-b01klt`, `tt133-b01sn`, `tt133-b02sn`, `tt133-b09`; mục nào không thuộc bộ của năm tài chính hiện tại thì không liệt kê, gọi nhầm trả `ACCOUNTING_REPORT_BASIS_MISMATCH`. Mô tả mục dùng đúng tên mẫu.
- **Xuất Excel** (`accounting/reports/export.ts`): khóa mới cho từng mẫu, cùng cơ chế các mẫu đã có.

### 1.5 Giữa niên độ TT99 (a, b): kỳ báo cáo, không phải tình trạng

Thông tư 99 Điều 16 khoản 1: "Việc lập Báo cáo tài chính giữa niên độ, Báo cáo tài chính theo kỳ kế toán khác thực hiện theo quy định của pháp luật có liên quan hoặc yêu cầu quản lý của đơn vị… doanh nghiệp được lựa chọn lập Báo cáo tài chính giữa niên độ dưới dạng đầy đủ hoặc tóm lược." Vậy giữa niên độ là **một lựa chọn lúc chạy** (dạng đầy đủ a hay tóm lược b) trên một kỳ ngắn hơn năm, không lưu ở năm tài chính. Màn báo cáo giữa niên độ có ô "Kỳ": quý I, II, III, IV, sáu tháng đầu năm, chín tháng (hai ô cuối lũy kế từ đầu năm) trong năm tài chính đã chọn, và cột theo đúng mẫu (tên cột, số cột, cột so sánh) **đọc từ fixture khi `tt99-trich` giao**; thiết kế này chưa khẳng định tên cột. Bộ giữa niên độ dùng tình trạng của năm tài chính chứa ngày cuối kỳ như báo cáo năm (mẫu KLT giữa niên độ không có trong Điều 17, nên năm `notGoingConcern` chạy giữa niên độ thì máy chủ từ chối với `ACCOUNTING_REPORT_BASIS_MISMATCH` thay vì tự chọn mẫu).

## 2. B09: Bản thuyết minh Báo cáo tài chính

### 2.1 Bản chất của mẫu (đọc từ fixture)

B09 không có mã số chỉ tiêu: nó là các phần chữ do kế toán viết cộng các bảng chi tiết dẫn từ B01, B02, B03. Fixture (`rows[].type`): B09-DNN 232 dòng gồm 8 mục (`section`), 48 phần chữ (`part`), 4 dòng chữ (`text`), 22 tiêu đề bảng, 112 dòng bảng, 12 dòng "Cộng", 19 dòng nhãn, 7 dòng nhóm; B09-DNNKLT 195 dòng (8, 43, 4, 19, 90, 11, 20); B09-DNSN 47 dòng (6, 7, 2, 8, 18, 5, 1). Cột của bảng: hai cột "Cuối năm, Đầu năm" (bảng V) hoặc "Năm nay, Năm trước" (bảng VI) trừ các bảng nhiều cột liệt kê ở 2.4. Hai lỗi in của Công báo giữ nguyên (mục IV của B09-DNSN in "tinh"; "Chu kỳ" ở mục I.4).

Thông tư 133 Điều 81 mục 2.5.5 đến 2.5.7 (nguyên văn): số "Đầu năm" "được lấy từ cột 'Số cuối năm' trong Bản thuyết minh Báo cáo tài chính năm trước", số "Cuối năm" "được lập trên cơ sở số liệu lấy từ: Báo cáo tình hình tài chính năm nay; Sổ kế toán tổng hợp; Sổ và thẻ kế toán chi tiết hoặc Bảng tổng hợp chi tiết có liên quan"; "Năm trước" của mục VI lấy "từ Bản thuyết minh Báo cáo tài chính năm trước". Mục 2.5.3: cơ sở lập còn có "Bản thuyết minh Báo cáo tài chính kỳ trước" và "tình hình thực tế của doanh nghiệp và các tài liệu liên quan".

### 2.2 Cách lập: ba loại ô

Mỗi dòng và mỗi ô của B09 thuộc đúng một loại, ghi trong tệp `tests/fixtures/circulars/tt133/b09-sources.json` (mới, một mục cho từng dòng của ba mẫu, khóa là `order`; có `kind`, `source`, và `reason` cho ô nhập tay). `--strict` đỏ khi thiếu mục, thừa mục, hoặc ô nhập tay không có lý do:

1. **Số tự lập** (`auto`): máy tính từ sổ bằng một khuôn báo cáo `customFinancialStatement` riêng của từng B09 (`TT133 B09-DNN …`, `…B09-DNNKLT`, `…B09-DNSN`), mỗi dòng bảng là một dòng khuôn dùng lại các nguồn `fs.*` (`balanceBySide`, `partyBalance`, `plMovement`, `accountMovement`, kỳ hạn gốc cho tương đương tiền), dòng "Cộng" là `calculatedAmount`. Cột "Đầu năm" tính cùng nguồn tại ngày liền trước đầu năm (khớp "số cuối năm của thuyết minh năm trước" khi sổ năm trước không bị sửa; sửa hồi tố thì thuyết minh đã chốt giữ số cũ, xem 2.3).
2. **Phần chữ** (`text`): ô nhập có nhãn đúng chữ thông tư (48 phần chữ của B09-DNN, mục I, II, III, IV, các phần "Thuyết minh và giải trình khác", mục 14, 15, 16, VII, VIII, các câu "Nguyên nhân và hướng xử lý…").
3. **Số nhập tay** (`manual`): ô số mà erp2 chưa có dữ liệu để tính, hoặc thông tư cần thông tin ngoài sổ. Khóa lý do của từng loại ở 2.4. Ô nhập tay cũng là một nguồn của khuôn (`fs.noteCell`): đọc ô đã lưu của lần lập nên dòng "Cộng" và các kiểm tra cộng được cả ô nhập tay.

Kiểm tra bắt buộc (hiện cảnh báo trên màn lập, không chặn): (a) mọi "Cộng" của bảng có tương ứng trên B01, B02 phải bằng số trên báo cáo đó (V.1 Cộng bằng mã 110, V.4 Cộng bằng mã 141 của B01b, V.7 Cộng bằng B01b mã 240… bảng đối chiếu 2.4); (b) tổng các ô nhập tay của một dòng "trong đó" không vượt dòng mẹ; (c) bảng vốn chủ sở hữu V.13 đúng hàng "Số dư cuối năm" = B01 vốn chủ sở hữu.

### 2.3 Lưu trữ, lịch sử, chốt

- Loại chứng từ khai báo mới (`defineDocumentType`, như các danh mục kế toán) **`financialNote`**, bảng `financialNotes`: một bản ghi cho (công ty, năm tài chính, biến thể B09: `b09dnn` | `b09dnnklt` | `b09dnsn` | phía TT99 sau), duy nhất theo bộ ba đó (ràng buộc duy nhất trong migration; tạo trùng trả `ALREADY_EXISTS` 409). Cột: `fiscalYearId`, `form`, `status` (`draft` | `final`), `finalizedAt`, `finalizedById`, `version`. Dòng con: `financialNoteTexts` (`partKey`, `text`) và `financialNoteCells` (`rowKey`, `column`, `amount`, `note`), `partKey`/`rowKey` là `order` của dòng trong fixture. Phiên bản số (`version`) làm khóa lạc quan: sửa với phiên bản cũ trả 409 (`lifecycleErrorFields`).
- **Lịch sử**: bản ghi và dòng con đi qua bộ máy audit của chứng từ, nên có tab "Nhật ký" riêng theo luật record-layout.md mục 25 (không gập vào tab khác), ghi ai sửa phần nào lúc nào, và tab hiện đầy đủ.
- **Chốt**: "Chốt" đặt `final`, lưu ảnh chụp số tự lập (cột `snapshot` JSON của số hiển thị) để năm sau lấy "Đầu năm" và "Năm trước" từ thuyết minh năm trước đúng như Điều 81 mục 2.5.5 nói, kể cả khi sổ năm trước bị sửa sau đó. Chốt rồi chỉ sửa được bằng "Mở lại" (ghi Nhật ký). Chưa có thuyết minh năm trước hoặc chưa chốt thì "Đầu năm" tính từ sổ và màn nói rõ nguồn.
- **Quyền**: dùng quyền hiện có của module kế toán (xem báo cáo = `accounting.reports` view; sửa nội dung thuyết minh = quyền sửa của loại `financialNote` cấu hình ở `permission-workspace`, ba tab của trình sửa vai trò). Không gán cho `member`. Người thường không có quyền: 403 ở API, nút ẩn.

### 2.4 Nguồn từng bảng và từng dòng (B09-DNN; KLT và SN ở 2.5)

Ký hiệu: **A** tự lập từ sổ; **T** nhập tay; ô nhãn không có số. Tài khoản theo Phụ lục 1 (`accounts.json`). "Cuối năm / Đầu năm": cùng nguồn tại hai ngày.

**V.1 Tiền và tương đương tiền** (Cuối năm, Đầu năm). Tiền mặt A dư Nợ 111; Tiền gửi ngân hàng không kỳ hạn A dư Nợ 112; Tương đương tiền A phần 1281, 1288 có kỳ hạn gốc không quá 3 tháng (nguồn `balanceBySide` `term.part: equivalent` đã có, đúng Điều 81 mã 110); Cộng = tổng ba dòng, kiểm bằng B01 mã 110.

**V.2 Các khoản đầu tư tài chính.** a) Chứng khoán kinh doanh A dư Nợ 121; "Tổng giá trị cổ phiếu", "trái phiếu", "các loại chứng khoán khác" **T** (sơ đồ chỉ có 121, không có tài khoản cấp 2 theo loại; công ty mở tài khoản chi tiết thì chuyển thành A ở lượt sau, ghi trong lý do). b) Tiền gửi có kỳ hạn A dư Nợ 1281 trừ phần tương đương tiền; Các khoản đầu tư khác nắm giữ đến ngày đáo hạn A dư Nợ 1288 trừ phần tương đương tiền. c) Dự phòng giảm giá chứng khoán kinh doanh A dư Có 2291; Dự phòng tổn thất đầu tư vào đơn vị khác A dư Có 2292.

**V.3 Các khoản phải thu.** a) Phải thu của khách hàng A (`fs.partyBalance` dư Nợ 131, mọi kỳ hạn); "Trong đó: các bên liên quan" **T** (đối tác chưa có thuộc tính bên liên quan); b) Trả trước cho người bán A (`fs.partyBalance` dư Nợ 331); "Trong đó: các bên liên quan" **T**; c) Phải thu khác: Phải thu về cho vay A dư Nợ 1288 phần là khoản cho vay (vai trò dòng tiền đầu tư của tài khoản chi tiết; chưa gán thì **T** và cảnh báo thiếu phân loại), Tạm ứng A dư Nợ 141, Phải thu nội bộ khác A dư Nợ 1368, Phải thu khác A dư Nợ 1388 và 334, 338 dư Nợ (đúng tập B01a mã 134); d) Tài sản thiếu chờ xử lý A dư Nợ 1381 và 4 dòng con (Tiền, Hàng tồn kho, TSCĐ, Tài sản khác) **T** (1381 không chia theo loại tài sản); đ) Nợ xấu **T** (cần ngày đến hạn và đánh giá khả năng thu hồi theo chứng từ; sổ thanh toán có `due_date` nhưng "khó có khả năng thu hồi" là xét đoán).

**V.4 Hàng tồn kho (Mã số 141).** Hàng đang đi trên đường A 151; Nguyên liệu, vật liệu A 152; Công cụ, dụng cụ A 153; Chi phí sản xuất kinh doanh dở dang A 154; Thành phẩm A 155; Hàng hóa A 156; Hàng gửi đi bán A 157 (đều dư Nợ); Cộng, kiểm bằng B01 mã 141 sau trừ dự phòng 2294 hoặc theo đúng chữ mã 141 (so ở `cach-lay-so.md` mục B01b mã 141 lúc dựng); "Hàng tồn kho ứ đọng, kém, mất phẩm chất…" **T**; "dùng để thế chấp, cầm cố…" **T**; hai dòng chữ "Nguyên nhân và hướng xử lý…", "Lý do… dự phòng giảm giá" là phần chữ.

**V.5 Tăng, giảm tài sản cố định** (4 cột: Số dư đầu năm, Tăng trong năm, Giảm trong năm, Số dư cuối năm; bảng kẻ khung, cột đầu "Khoản mục"). Ba nhóm A. TSCĐ hữu hình, B. TSCĐ vô hình, C. TSCĐ thuê tài chính, mỗi nhóm ba dòng Nguyên giá, Giá trị hao mòn lũy kế, Giá trị còn lại: **A** từ sổ tài sản (`asset-schedule.ts`: nguyên giá, khấu hao lũy kế, tăng, giảm trong năm theo loại tài sản gắn 2111, 2113, 2112) và đối chiếu với dư 2111/2141, 2113/2143, 2112/2142 trong sổ cái; "Giá trị còn lại" = nguyên giá trừ hao mòn (dòng tính). Các dòng chữ dưới bảng ("Giá trị còn lại cuối kỳ của TSCĐ dùng để thế chấp…", "Nguyên giá TSCĐ cuối năm đã khấu hao hết nhưng vẫn còn sử dụng", "chờ thanh lý", "TSCĐ thuê tài chính", "Thuyết minh số liệu và giải trình khác") là `part`, nhập tay (thông tư dùng "Nguyên giá… đã khấu hao hết" là thông tin sổ tài sản có thể tính, **để làm sau** nếu sổ tài sản có đủ trường; lần đầu là phần chữ nhập tay đúng nhãn).

**V.6 Tăng, giảm bất động sản đầu tư.** a) cho thuê (Nguyên giá, Hao mòn lũy kế, Giá trị còn lại), b) nắm giữ chờ tăng giá (Nguyên giá, Hao mòn lũy kế của BĐSĐT cho thuê/TSCĐ chuyển sang…, Tổn thất do suy giảm giá trị, Giá trị còn lại): **A** khi công ty đã gán tài khoản chi tiết 217 vào nhóm bất động sản đầu tư (nhóm của TT133 chưa có, cảnh báo `investmentProperty` đã có cho TT99), nếu chưa thì cả bảng **T** kèm lý do "217 chưa phân loại cho thuê hay nắm giữ chờ tăng giá". Các `part` dưới bảng như V.5.

**V.7 Xây dựng cơ bản dở dang.** Mua sắm A 2411; XDCB A 2412; Sửa chữa lớn TSCĐ A 2413; Cộng (kiểm bằng B01 mã 240).

**V.8 Tài sản khác.** Chi phí trả trước A dư Nợ 242 (chi tiết ngắn hạn, dài hạn theo kỳ hạn gốc, `balanceBySide` có sẵn); Các khoản phải thu của Nhà nước A dư Nợ 333.

**V.9 Các khoản phải trả.** a) Phải trả người bán A (`fs.partyBalance` dư Có 331); "Trong đó: các bên liên quan" **T**; b) Người mua trả tiền trước A (dư Có 131); "Nhận trước của các bên liên quan" **T**; c) Phải trả khác: Chi phí phải trả A dư Có 335 (và 3368, 338 theo chữ B01a mã 315 lúc dựng); Phải trả nội bộ khác A dư Có 1368 và 3368; Phải trả, phải nộp khác A 338 trừ các dòng "+": Tài sản thừa chờ xử lý A 3381, Các khoản phải nộp theo lương A 3382, 3383, 3384, 3385, Các khoản khác A phần 338 còn lại; d) Nợ quá hạn chưa thanh toán **T** (cần ngày đến hạn theo chứng từ và nghĩa vụ chưa trả: sổ thanh toán có `due_date` nhưng chưa có báo cáo tuổi nợ phải trả gắn vào dòng này; để làm sau, lần đầu **T**).

**V.10 Thuế và các khoản phải nộp Nhà nước** (4 cột: Đầu năm, Số phải nộp trong năm, Số đã thực nộp trong năm, Cuối năm; "Chi tiết cho từng loại thuế"). Một dòng cho mỗi tài khoản cấp 2 của 333 có số liệu (3331 đến 3339, tách 33311, 33312): **A** Đầu năm và Cuối năm (số dư Có trừ Nợ), Số phải nộp = phát sinh Có, Số đã thực nộp = phát sinh Nợ, loại trừ bút toán kết chuyển cuối năm; Cộng. Đây là bảng có số dòng theo dữ liệu, nên dòng là "một dòng thông tư cho mỗi loại thuế", in đúng nhãn tài khoản.

**V.11 Vay và nợ thuê tài chính** (cột đúng chữ fixture: Cuối năm, Tăng trong năm, Giảm trong năm, Đầu năm, nhóm "Trong năm"). a) Vay ngắn hạn, b) Vay dài hạn (tách theo kỳ hạn còn lại bằng lịch đến hạn của tài khoản chi tiết 341, `balanceBySide` `term.part`), c) Nợ gốc thuê tài chính (3412): **A** (Cuối năm, Đầu năm từ số dư; Tăng = phát sinh Có, Giảm = phát sinh Nợ trong năm, không tính đánh giá lại ngoại tệ vào tăng giảm; phần đánh giá lại hiện ở dòng riêng của thông tư lúc đối chiếu); các dòng "Trong đó: … từ các bên liên quan" **T**; Cộng.

**V.12 Dự phòng phải trả.** Dự phòng bảo hành sản phẩm hàng hóa A 3521; bảo hành công trình xây dựng A 3522; Dự phòng phải trả khác A 3524; Cộng.

**V.13 Vốn chủ sở hữu** (bảng kẻ khung 7 cột, `A` và `1` đến `7`; cột đầu "Nội dung"). Bốn dòng: Số dư đầu năm, Tăng vốn trong năm, Giảm vốn trong năm, Số dư cuối năm. Cột: 1 Vốn góp (4111), 2 Thặng dư vốn cổ phần (4112), 3 Vốn khác (4118), 4 Cổ phiếu quỹ (419), 5 Chênh lệch tỷ giá (413 theo B01a), 6 LNST chưa phân phối và các quỹ (421 và 418), 7 Cộng. **A** hai dòng số dư (số dư tại hai ngày), Tăng/Giảm = phát sinh Có/Nợ trong năm theo từng tài khoản, **loại trừ kết chuyển lợi nhuận**: dòng lợi nhuận sau thuế của năm vào cột 6 là chênh lệch kết chuyển 911 sang 421 nên đưa vào "Tăng" khi lãi, "Giảm" khi lỗ (đúng cách B01 mã 421 lấy 421 sau kết chuyển); kiểm "Số dư cuối năm" cột 7 bằng B01 vốn chủ sở hữu. `part` "Thuyết minh và giải trình khác về vốn chủ sở hữu…" nhập tay.

**Mục 14 (các khoản mục ngoài báo cáo), 15 (bên liên quan), 16.** Toàn bộ `part`, nhập tay đúng nhãn; "Ngoại tệ các loại" có thể gợi ý số dư nguyên tệ của 1112, 1122, ở lượt sau, không bắt buộc.

**VI.1 Tổng doanh thu** (Năm nay, Năm trước). Doanh thu bán hàng hóa A 5111; bán thành phẩm A 5112; cung cấp dịch vụ A 5113; Doanh thu khác A 5118; Cộng kiểm bằng B02 mã 01; "Doanh thu từ các bên liên quan" và "doanh thu cho thuê trả trước" là `part`/**T**. Số phát sinh Có của tài khoản trừ phát sinh Nợ không kể kết chuyển 911 (nguồn `plMovement`, như B02 mã 01 đã làm).

**VI.2 Các khoản giảm trừ doanh thu.** Chiết khấu thương mại, Giảm giá hàng bán, Hàng bán bị trả lại: phát sinh Nợ 511 đối ứng Có 111, 112, 131 (đúng B02 mã 02). Sơ đồ không có tài khoản riêng cho từng loại giảm trừ: **A** khi 511 có tài khoản chi tiết gán loại (thuộc tính phân loại giảm trừ, **chưa có**), nên lần đầu cả ba dòng **T** với lý do "không có phân loại giảm trừ trong sổ"; Cộng bằng B02 mã 02.

**VI.3 Giá vốn hàng bán.** Giá vốn của hàng hóa/thành phẩm/dịch vụ đã bán, giá vốn khác, chi phí khác tính vào giá vốn, các khoản ghi giảm giá vốn: 632 là một tài khoản không chia cấp 2 nên các dòng này **T** (lý do "632 không phân loại"), Cộng bằng B02 mã 11. Khi sổ có tài khoản chi tiết 632 theo loại, chuyển thành A bằng thuộc tính phân loại; không thêm tài khoản (Điều 10).

**VI.4 Doanh thu hoạt động tài chính.** Lãi tiền gửi, tiền cho vay; Lãi bán đầu tư; Cổ tức, lợi nhuận được chia; Lãi chênh lệch tỷ giá; Lãi bán hàng trả chậm, chiết khấu thanh toán; Doanh thu hoạt động tài chính khác: 515 là một tài khoản nên **T**, trừ "Lãi chênh lệch tỷ giá" **A** từ nguồn `fxRevaluation` và phát sinh tỷ giá của 515; Cộng bằng B02 mã 21.

**VI.5 Chi phí tài chính.** Lãi tiền vay (A theo nhóm chi phí đi vay đã có `TT133-B02-23`, kiểm bằng B02 mã 23), Lỗ chênh lệch tỷ giá (A như trên), Dự phòng giảm giá chứng khoán kinh doanh và tổn thất đầu tư (A phát sinh trích lập 2291, 2292; trong fixture dòng này in hai hàng "…" vì ngắt dòng, `rows` ghi một cặp ô), các dòng còn lại **T**; dòng "Các khoản ghi giảm chi phí tài chính" **T**; không có dòng Cộng trên mẫu (đúng chữ Công báo; kiểm bằng B02 mã 22 ở phía mã).

**VI.6 Chi phí quản lý kinh doanh.** a) chi phí quản lý doanh nghiệp A phát sinh Nợ 6422, b) chi phí bán hàng A phát sinh Nợ 6421, c) các khoản ghi giảm chi phí quản lý kinh doanh A phát sinh Có 642 (không kể kết chuyển), hai dòng nhãn "Hoàn nhập các khoản dự phòng", "Các khoản ghi giảm khác" là nhãn không số.

**VI.7 Thu nhập khác.** Lãi thanh lý, nhượng bán TSCĐ A (`fs.disposalGainLoss`, như B02 mã 31 đã dùng), Lãi do đánh giá lại tài sản, Tiền phạt thu được, Thuế được giảm, được hoàn, Các khoản khác: 711 một tài khoản nên **T**, trừ dòng thanh lý **A**; Cộng bằng B02 mã 31.

**VI.8 Chi phí khác.** Lỗ thanh lý TSCĐ A, các dòng còn lại **T**; Cộng bằng B02 mã 32.

**VI.9 Chi phí thuế thu nhập doanh nghiệp hiện hành.** Chi phí thuế tính trên thu nhập chịu thuế năm hiện hành **T** (sổ chỉ có tổng 821 gộp thuế hiện hành và điều chỉnh năm trước), Điều chỉnh chi phí thuế của các năm trước **T**, Tổng chi phí thuế hiện hành A phát sinh 821 (khớp B02 mã 51); kiểm tổng của hai ô nhập tay bằng dòng tổng.

**VII và VIII.** Đều `part` nhập tay (VII "các khoản tiền do doanh nghiệp nắm giữ nhưng không được sử dụng": gợi ý số tiền hạn chế sử dụng từ cờ `restrictedUse` của tài khoản chi tiết, hiển thị cạnh ô, không tự điền chữ).

Tóm số lượng B09-DNN: bảng tự lập hoàn toàn (V.1, V.4 phần số, V.7, V.8, V.12, V.13, VI.1 phần số, VI.6), tự lập một phần (V.2, V.3, V.5, V.6, V.9 đến V.11, VI.3 đến VI.5, VI.7 đến VI.9), và không có bảng nào hoàn toàn nhập tay. Số dòng cụ thể A, T lập trong `b09-sources.json` khi dựng; mỗi T có lý do đã nêu ở trên (không có tài khoản chi tiết theo loại; thông tin bên liên quan; xét đoán khó đòi, quá hạn; số thuế tính trên thu nhập chịu thuế).

### 2.5 B09-DNNKLT và B09-DNSN

**B09-DNNKLT** (195 dòng, mục I.5 "Lý do không đáp ứng giả định hoạt động liên tục", 10 bảng V, 9 bảng VI) dùng cùng quy tắc nguồn với B09-DNN theo bảng tương ứng: V.1 đến V.4 = DNN V.1 đến V.4; V.5 (Giá trị còn lại TSCĐ hữu hình, vô hình, thuê tài chính, BĐSĐT; 4 cột) = giá trị còn lại từ sổ tài sản (Điều 74 khoản 6b: khi không liên tục, khấu hao ghi giảm trực tiếp vào giá trị ghi sổ, không dùng 214); V.6 Vay và nợ thuê tài chính = DNN V.11 gộp ngắn hạn, dài hạn; V.7 = DNN V.9; V.8 Thuế = DNN V.10; V.9 Dự phòng phải trả = DNN V.12; V.10 vốn chủ sở hữu = DNN V.13; VI.1 đến VI.9 = DNN VI.1 đến VI.9. Dòng V.2 gồm "Đầu tư góp vốn vào đơn vị khác" thay cho "Dự phòng". Điểm cần quyết: Điều 74 khoản 6 cho doanh nghiệp không liên tục ghi giảm giá trị tài sản trực tiếp thay cho TK 229, 214; số trên B01-DNNKLT khi sổ vẫn dùng 214, 229 là tổng đã trừ nên **bằng nhau**, không cần xử lý riêng ở báo cáo; việc ghi sổ theo cách khác là việc của người dùng, không phải của báo cáo (ghi để không thêm tài khoản).

**B09-DNSN** (47 dòng, 5 bảng IV, 3 bảng V): IV.1 Tiền (3 dòng A như V.1, Cộng); IV.2 Các khoản phải thu "Chi tiết theo yêu cầu quản lý" hai dòng trống in sẵn: nhập tay (dòng do người lập đặt tên, thông tư không cho tên) với Cộng bằng B01-DNSN mã 130; IV.3 Hàng tồn kho (6 dòng A theo 151 đến 157, "Thành phẩm, hàng hóa" A 155 + 156; Cộng); IV.4 Thuế (4 cột như V.10, A); IV.5 Phải trả khác (nhập tay các dòng, Cộng bằng B01-DNSN mã 360); V.1 Doanh thu thuần: Tổng doanh thu A, Các khoản giảm trừ A (511 phát sinh Nợ); V.2 Chi phí quản lý kinh doanh: Chi phí bán hàng A 6421, Chi phí quản lý doanh nghiệp A 6422; V.3 Lãi/lỗ hoạt động tài chính A (515 trừ 635), hoạt động khác A (711 trừ 811); mục VI và `part` còn lại nhập tay.

### 2.6 Màn lập, màn xem, in

- **Màn**: một chứng từ theo record-layout.md (đọc đầu pha dựng cùng line-details.md, components.md): đầu trang (mã, chip trạng thái Nháp/Đã chốt, dòng sự kiện: năm tài chính, biến thể, người chốt), tab "Thuyết minh" (thân trái: lần lượt các mục I đến VIII như mẫu, bảng dày chữ, không thẻ gập; chữ nhập ngay ô gạch đứt "Gõ nội dung"; ô số nhập tay là ô gạch đứt; ô số tự lập chỉ đọc và mở sổ khi bấm, như các báo cáo khác), cột thuộc tính phải (năm, biến thể, trạng thái, kiểm tra cộng với B01/B02, nhắc tình trạng của năm), tab "Tệp đính kèm", "Bình luận", "Nhật ký" theo thứ tự luật 25. Ô nhập tay và kiểm tra cộng cập nhật tức thì; lưu từng ô khi rời ô (một lần gọi `PATCH`, khóa lạc quan `version`); lưu lỗi báo ngay tại ô.
- **Điều hướng**: danh sách "Thuyết minh" (các lần lập), mở một lần lập ở ngăn bên theo ưu tiên ngăn của chủ dự án (record-layout); tạo lần lập mới tự gợi ý biến thể theo tình trạng của năm chọn và sao chép phần chữ từ lần lập năm trước (chữ nhập tay kế thừa, số tay không kế thừa) kèm nhãn "Sao từ năm trước".
- **Bản in**: Word đúng mẫu từ fixture (`layout`, dòng "Mẫu số", dòng ban hành, "Đơn vị báo cáo", "Địa chỉ", kỳ, đơn vị tính, các mục và bảng đúng thứ tự, nhãn, chỗ ký "Lập, ngày... tháng... năm...", NGƯỜI LẬP BIỂU, KẾ TOÁN TRƯỞNG, NGƯỜI ĐẠI DIỆN THEO PHÁP LUẬT). Phần chữ nhập tay in thay dãy chấm; ô trống in "." đúng như mẫu để điền tay; bản in lấy thẻ Carbone từ `report-data.ts` mở rộng (`kind: 'note'`). Bản in chỉ có các dòng của fixture: dòng dư không có.
- **Xuất Excel**: một trang tính cho mỗi bảng, chữ và số y như màn.

## 3. Mẫu KLT, siêu nhỏ, giữa niên độ: máy khuôn sẵn có

- **B01-DNNKLT** (40 dòng, 38 chỉ tiêu, cột Số cuối năm / Số đầu năm): khuôn `TT133 B01-DNNKLT …` sinh từ `b01-dnnklt.json` bằng cùng tập lệnh sinh đầu (`tt133_gen_templates.py`, thêm mẫu) rồi sửa tay công thức theo `howTo` (trường `howToSameAs` nói "như B01a-DNN" cho phần lớn dòng); dùng lại nhóm `TT133-<mã>` của B01a (tt133.md 6.2), không thêm nhóm mới.
- **B02-DNN** dùng cho cả bộ KLT: không có khuôn mới, chỉ đưa vào bộ mẫu. **B03-DNN** cũng vậy.
- **B01-DNSN** (21 dòng) và **B02-DNSN** (7 dòng): hai khuôn mới, cột Số cuối năm/Số đầu năm và Năm nay/Năm trước; nguồn theo tài khoản mà `howTo` nêu: ví dụ B01-DNSN mã 130 theo `howTo` (131, 136, 138, 141, 334, 338, 1288, 331, 2293), dùng `balanceBySide` trên tập tài khoản, không thêm nhóm nếu nhóm TT133 hiện có không khớp; B02-DNSN mã 01 (511, 911), 02 (632, 911), 03 (642, 911), 04 (515, 711, 635, 811), 06 (821, 911). Đối ứng và loại trừ kết chuyển theo `howTo`, kiểm bằng `plMovement` như B02-DNN. Siêu nhỏ B01 trình bày theo "tính thanh khoản giảm dần" (Điều 73 khoản 3): không tách ngắn hạn, dài hạn, nên **không cần dữ liệu kỳ hạn** (đỡ cảnh báo thiếu kỳ hạn).
- **Cách lấy số** từng chỉ tiêu: lập bảng khớp/lệch như `cach-lay-so.md` (thêm các mục TT133 B01-DNNKLT, B01-DNSN, B02-DNSN), mọi dòng phải **khớp** trước khi xong; phán quyết vào `howto-verdicts.json` (chỉ nhận "khớp", lý do dẫn câu thông tư).
- **TT99 KLT, giữa niên độ**: cùng phương pháp khi `tt99-trich` giao fixture; trước đó không đoán chữ. Việc cần biết trước: Thông tư 99 B02-DNKLT, B03-DNKLT "được trình bày theo mẫu chung tương tự" mẫu đáp ứng giả định (Điều 24 khoản 3) nhưng có số hiệu riêng: khuôn sẽ có tên riêng, công thức giống mẫu liên tục, đối chiếu bằng fixture khi có.

## 4. Script so (`scripts/circulars/tt99-compare.mjs`) và cổng `--strict`

Mở rộng, giữ nguyên các kiểm có sẵn:

1. Hồ sơ `tt133`: thêm `statements` `B01KLT` (`b01-dnnklt.json`), `B01SN` (`b01-dnsn.json`), `B02SN` (`b02-dnsn.json`) và `print` tương ứng (`b01-dnnklt.docx`, `b01-dnsn.docx`, `b02-dnsn.docx`); danh sách miễn trừ dòng ẩn có lý do giữ như hiện nay.
2. **Kiểm B09 mới** cho ba mẫu: (a) khuôn B09 là chuỗi dòng nhìn thấy trùng chữ với `rows` của fixture về thứ tự, `type`, tên (kể cả số thứ tự đầu dòng), `table`, số ô; (b) bảng: `id`, `title`, `columns`, `columnGroups`, `columnLetters`, `bordered`, `firstColumn` đúng chữ; (c) module nhãn phần chữ (`notes/tt133-note-parts.ts`, sinh từ fixture) trùng chữ từng `part` và `section`; (d) `b09-sources.json` đủ mục, không thừa, ô nhập tay có lý do, tên nguồn tồn tại trong sổ đăng ký nguồn; (e) mẫu in B09 chứa đủ từng dòng (`lines` của fixture) và chỗ ký; (f) chữ của cả các lỗi chính tả in giữ nguyên.
3. `--strict` đỏ khi sai một chữ, thừa hoặc thiếu dòng, phán quyết khác "khớp", hoặc mục nguồn B09 thiếu.
4. Hồ sơ `tt99` thêm mẫu mới khi fixture có (cùng cơ chế).

## 5. Migration

Mọi migration mới, tự đủ, có `down`, không sửa migration đã chạy:

1. `…_fiscal_year_statement_basis`: cột `statementBasis` trên `fiscalYears`, không rỗng, mặc định `goingConcern`, ràng buộc giá trị; điền các năm cũ; `down` bỏ cột.
2. `…_financial_notes`: bảng `financialNotes`, `financialNoteTexts`, `financialNoteCells`, chỉ mục duy nhất `(fiscalYearId, form)`, chỉ mục khóa ngoại và `(documentId, rowKey)`; `down` xóa bảng theo thứ tự ngược.
3. `…_tt133_templates_klt_sn_note`: gieo khuôn mới cho công ty TT133 đã có (khuôn gieo lần đầu theo cơ chế `seedFramework` thêm khuôn thiếu theo tên, không đổi khuôn có sẵn, nên migration chỉ cần khi công ty đã gieo trước; xem 7). Không đổi chữ, số của mẫu đã đúng.

## 6. Trình tự dựng (chỉ sau "làm đi")

1. TT133 trước: cột `statementBasis` và màn, menu/route/API theo tình trạng; B01-DNNKLT; B01-DNSN, B02-DNSN; từng mẫu một commit có test và có script so xanh.
2. B09-DNN rồi B09-DNNKLT, B09-DNSN (khuôn số, `b09-sources.json`, chứng từ `financialNote`, màn, in, Excel, AI).
3. TT99 KLT, giữa niên độ, B09 khi `tt99-trich` báo fixture đã commit.
4. Đọc ở đầu pha dựng (chưa đọc đợt thiết kế này, cần cho phần B09): `.agents/rules/documents.md`, `audit.md`, `components.md`, `record-page.md`, `line-details.md`, `permission-matrix.md` và ví dụ khai báo loại chứng từ có dòng con.

## 7. Test (khi dựng)

- So tuyệt đối từng khuôn và từng B09 với fixture (server test dùng phép so của script, `tests/server/accounting-tt133-*.test.ts`, `circular-tt99-strict`).
- Số: bút toán mẫu cho từng mẫu mới, B01-DNNKLT và B01-DNSN cân (tổng tài sản bằng tổng nguồn vốn), B03 mã 70 bằng tiền trên B01; B09: mỗi "Cộng" bằng số báo cáo tương ứng trong bảng 2.2, V.13 bằng vốn chủ sở hữu, V.5 bằng sổ tài sản và dư 211/214; hai năm: "Đầu năm" lấy từ ảnh chụp thuyết minh đã chốt.
- Tình trạng: công ty mỗi (chế độ, tình trạng) chỉ thấy đúng bộ mẫu (menu, route, mẫu in, AI, Excel), kỳ nằm ở năm khác tình trạng bị từ chối `ACCOUNTING_REPORT_BASIS_MISMATCH`; người thường không có quyền: 401 khi chưa đăng nhập, 403 khi thiếu quyền, nút ẩn; `statementBasis = micro` bị từ chối ở công ty TT99; sửa phiên bản cũ của thuyết minh trả 409; tạo trùng trả 409 `ALREADY_EXISTS`.
- Test hiện có phải xanh: `accounting-financial`, `accounting-tt133-*`, `circular-tt99-strict`, in, `ai-reports`, `authorization-assignment-safety`, `agents-md`, `page-permission-titles`, `client-routes`, `vi-copy-english` (vitest `--maxWorkers=2`, lần lượt); tsc một lần; lint tệp sửa.
- Chữ giao diện: vi-VN, en-US, zh-CN theo `i18n-vi.md` (mã mẫu `DNKLT`, `DNSN` là mã biểu mẫu của thông tư như `DNN`: thêm vào `KEEP` của `scripts/i18n/english-words.mjs` chỉ khi test `vi-copy-english` đòi và theo đúng cách `DNN` đã làm).
- Hiệu năng (performance.md): B09 chạy một lượt đọc sổ, số câu truy vấn không tăng theo số dòng (đếm truy vấn với 2 và 10 dòng khuôn); lưu ô theo từng ô không tải lại cả chứng từ.

## 8. Điều chưa kiểm hoặc chờ quyết (ghi thẳng)

- Tiêu chí và thời điểm xét **doanh nghiệp siêu nhỏ** theo luật hỗ trợ doanh nghiệp nhỏ và vừa chưa đọc; thiết kế để người có quyền chọn theo năm và nhắc dẫn Điều 2 Thông tư 133. Nếu chủ dự án muốn tự xác định theo số liệu (lao động, doanh thu) thì cần đọc luật đó trước.
- F01-DNN không thuộc bộ KLT theo chữ Điều 71 khoản 2 (mục 1.3).
- Điều 74 khoản 4 (không phân loại ngắn hạn, dài hạn khi không còn liên tục) đã được thể hiện bằng mẫu B01-DNNKLT; việc ghi giảm tài sản trực tiếp thay 214, 229 (khoản 6) là cách ghi sổ, không phải báo cáo (mục 2.5).
- Nhiều ô B09 là nhập tay vì sổ chưa có phân loại (bên liên quan, nợ quá hạn, nợ khó đòi, loại giảm trừ, loại giá vốn, thuế tính trên thu nhập chịu thuế). Mỗi ô có lý do trong `b09-sources.json`; muốn tự lập thì cần thuộc tính trên tài khoản chi tiết hoặc đối tác (thêm dữ liệu), việc này **không** làm trong đợt này nếu chủ dự án không giao.
- Giữa niên độ TT99: tên cột, số cột, kỳ so sánh chờ fixture.
- Chưa chạy số trên dữ liệu staging; sẽ chạy ở pha dựng, công ty staging giữ TT99 và B01, B02, B03 không đổi số.

## 9. Luật đã áp

- Bản giao việc: đợt thiết kế chỉ viết tài liệu này; không sửa mã, schema, migration, khuôn, fixture. Không đụng `node_modules`, `.agents/skills/`, `deploy/runner/`, `screenshot_1795324897.png`, `server/index.ts`, `timeout`, `storage/ui-workflow/inbox-v3c/*.png`.
- CLAUDE.md chung: đang bàn thiết kế thì chỉ bàn và viết tài liệu, chờ "làm đi".
- "Cấm thừa, cấm thiếu" và "chuẩn theo thông tư" của chủ dự án: chữ lấy từ fixture đã soát mắt với Công báo, không đoán chữ của mẫu chưa có fixture; điều thông tư không nói (thời điểm xét siêu nhỏ) ghi là chưa kiểm, không bịa.
- AGENTS.md: mỗi route có `authz` và tên trang trong `page-permission-titles.ts`; migration tự đủ có `down`; chuỗi giao diện qua khóa dịch; ràng buộc duy nhất và `ALREADY_EXISTS`; không cấp quyền cho `authenticated:*` hay `member`; mọi màn chi tiết có tab Nhật ký riêng.
- Máy 8 GB: lệnh nặng bọc `flock /tmp/erp2-heavy.lock`, chạy lần lượt; commit bằng chỉ mục tạm (`GIT_INDEX_FILE`, `git read-tree HEAD` trước `git add`), không ghi chỉ mục thật, không push.

## 10. Tiến độ dựng (cập nhật 2026-12-10)

Đã làm và commit (mỗi mục có test, hai script `--strict` thoát 0):

- 7b69c5fe: cột `fiscalYears.statementBasis` (migration `202612101000`), ô chọn "Tình trạng báo cáo" trên năm tài chính, từ chối `micro` với công ty TT99, năm tự tạo kế thừa tình trạng; dòng gợi ý dẫn Điều 5 Nghị định 80/2021/NĐ-CP. Luật Phát triển doanh nghiệp nhỏ và vừa 2026 (số 28/2026/QH16) có hiệu lực 01/7/2027 và có thể thay tiêu chí: sửa dòng gợi ý khi đó (`catalogs.hints.fiscalYearBasis` ở `client/locales/catalog-masters/*`). Chưa đọc được nguyên văn Điều 5 (thuvienphapluat.vn chặn truy cập tự động); dòng gợi ý chỉ nêu số hiệu và điều, không nêu ngưỡng.
- 754cabbe: B01-DNNKLT, B01-DNSN, B02-DNSN (khuôn sinh bởi `scripts/circulars/tt133_gen_sets.py`, in Word từ fixture, Excel, AI, màn, menu), `GET /accounting/financial/framework` trả `basis` và `forms`, `ACCOUNTING_REPORT_BASIS_MISMATCH`, menu và danh sách AI theo tình trạng của năm hiện tại.

Điều chưa làm: B09 (ba mẫu), cờ "Bên liên quan", trường sổ tài sản cho V.5, V.6, TT99 (chờ báo fixture), nghiệm thu trình duyệt bốn cỡ, deploy. Điểm phải ghi cho chủ dự án: B01-DNSN mã 430 cộng thêm chênh lệch tỷ giá (TK 413) để tổng nguồn vốn bằng tổng tài sản; hướng dẫn của mẫu chỉ nêu TK 418 trừ 419.

### 10.1 B09, điểm dừng (2026-12-10)

Đã khảo sát fixture, chưa viết mã B09. Cấu trúc `b09-*.json`: `rows[]` có `type` (`section`, `part`, `text`, `tableTitle`, `tableLabel`, `tableRow`, `tableTotal`, `tableGroup`), `table` (mã bảng, ví dụ `V.1`), `values` (`"..."` cho mỗi cột), `lineOrders` trỏ về `lines[]` (dòng in); `tables[]` có `id`, `title`, `columns`, `columnGroups`, `firstColumn`. Số liệu: B09-DNN 232 dòng, 22 bảng (V.1 đến V.13, VI.1 đến VI.9; V.11 và V.13 có nhóm cột); B09-DNNKLT 195 dòng, 19 bảng (V.1 đến V.10, VI.1 đến VI.9); B09-DNSN 47 dòng, 8 bảng (IV.1 đến IV.5, V.1 đến V.3; IV.5 không có dòng).

Việc kế tiếp, theo thứ tự: (1) sinh `tests/fixtures/circulars/tt133/b09-sources.json` từ ba fixture, mỗi dòng `tableRow` một mục `kind` auto/text/manual, `source`, `reason`; (2) migration `financialNotes`, `financialNoteTexts`, `financialNoteCells` (unique năm + mẫu, `version`, ảnh chụp khi chốt, `down`); (3) loại chứng từ `financialNote` với tab Nhật ký, mục trong `permission-workspace.ts`; (4) nguồn `fs.noteCell` và khuôn `customFinancialStatement` cho từng B09; (5) màn theo `record-layout.md`; (6) in Word từ fixture, Excel, AI; (7) mở rộng `tt99-compare.mjs` cho mục, bảng, cột, dòng, nhãn; (8) cờ "Bên liên quan" trên khách hàng và nhà cung cấp; (9) trường sổ tài sản cho V.5, V.6 (đọc `asset-schedule.ts` trước, 929 dòng).

### 10.2 Ghi nhận từ phiên điều phối (2026-12-10)

Fixture TT99 đã có (59837457, 9e86bee3, ccb9e83c, 1d8465cf; `tt99-doi-chieu.md` mục 12): mẫu theo Điều 17, B02 và B03-DNKLT dùng mẫu chung theo Điều 24 khoản 3, B09a-DN dùng chung cho hai dạng giữa niên độ, mẫu giữa niên độ không có hướng dẫn lập riêng (phải dẫn câu thông tư cho phép dùng cách lập của mẫu năm; không tìm thấy thì báo điều phối). Thứ tự giữ nguyên: xong B09 TT133 và các việc còn lại rồi mới làm TT99.

Khảo sát B09-DNN cho thấy khoảng 110 dòng bảng cần một mục nguồn (kind, source, reason) trong `b09-sources.json`; các dòng "Trong đó: ... bên liên quan" phụ thuộc cờ bên liên quan, V.5 và V.6 phụ thuộc trường sổ tài sản, V.9 d) và V.3 đ) phụ thuộc hạn thanh toán trong sổ thanh toán. Nên dựng theo từng bảng, mỗi bảng một commit có test.

### 10.3 B09-DNSN: tiến độ dựng (cập nhật 2026-12-10, phiên bctc-bo-sung thứ hai)

Đã xong và commit (có test; tsc sạch trước mỗi commit):

- 0330ee1c: B01-DNSN mã 430 đúng chữ hướng dẫn (418 trừ 419, bỏ 413); màn báo cáo cảnh báo "chưa kết chuyển chênh lệch tỷ giá 413" (không in); TT133 Điều 52 nói TK 413 không có số dư cuối kỳ nên số dư 413 tại ngày lập là do chưa kết chuyển.
- d10a16cf: số của B09-DNSN từ sổ cái. Nguồn nằm trong mã TypeScript, không phải JSON như §2.2 viết: `server/accounting/notes/` gồm `tt133-note-forms.ts` (sinh bởi `scripts/circulars/tt133_gen_notes.py` từ fixture), `note-dsl.ts`, `note-source.ts` (nguồn `fs.noteMovement`), `note-figures.ts` (`autoFigures` chạy hai mẫu trong bộ nhớ: số dư theo ngày và phát sinh theo năm; `assemble` ghép số từ sổ, số nhập tay, dòng theo từng tài khoản và dòng Cộng), `b09-dnsn-sources.ts` (nguồn từng dòng theo số thứ tự dòng của mẫu, mỗi ô là auto hoặc manual).
- 1b276b6b: lưu trữ và dịch vụ. Migration `202612101100_financial_notes` (`financialNotes`, `financialNoteTexts`, `financialNoteCells`; duy nhất theo (năm, mẫu); có `down`), loại danh mục `financialNote` (tên `B09-DNSN <năm>` do luật đặt, mẫu theo tình trạng của năm, trùng thì 409), `NoteService` (xem, sửa chữ, sửa số, chốt, mở lại; khoá lạc quan bằng `noteVersion`, ảnh chụp JSON khi chốt, "Đầu năm"/"Năm trước" lấy từ bản đã chốt của năm trước theo TT133 Điều 81 mục 2.5.5, kiểm tổng IV.2 so B01-DNSN mã 130), tuyến `/accounting/notes/:id` (`GET`, `PUT text|cell|finalize|reopen`), nhật ký `accounting.noteText|noteCell|noteFinalize|noteReopen`. Migration `202612101050` thêm chỉ mục còn thiếu cho `fiscalYears.statementBasis` và `accounts.cashFlowRole` (test documents-indexes đang đỏ vì hai cột này).
- 1f61f7f4: màn. Tab "Thuyết minh" trong trang bản ghi (`client/pages/accounting/notes/`: dựng theo mẫu thông tư, ô số nhập tay lưu khi rời ô, phần chữ, tên dòng tự đặt, cảnh báo số không khớp báo cáo, nút Chốt/Mở lại có hỏi lại), danh mục `financialNote` (menu trong nhóm Thông tư 133, ẩn với công ty TT99), ngôn ngữ vi/en/zh (`client/locales/accounting-notes/`), test `tests/client/accounting-financial-note-tab.test.tsx`.

Chưa làm của B09-DNSN: in Word (`server/print`, `scripts/print`, mục tiêu in cần một ghi chú cụ thể chứ không phải bộ lọc nên phải thêm loại mục tiêu `note` cạnh `tt99`/`tt133`/`f01`/`tree` trong `report-data.ts`), Excel, danh mục AI, mở rộng `tt99-compare.mjs` cho B09, kiểm trình duyệt bốn cỡ.

Việc kế: in Word và Excel của B09-DNSN làm mẫu cho cả ba mẫu, rồi B09-DNN (22 bảng) và B09-DNNKLT (19 bảng) theo từng bảng, mỗi bảng một commit có test. Cờ "Bên liên quan" và trường sổ tài sản V.5, V.6 làm khi tới bảng cần chúng. Màn và dịch vụ đã dùng chung cho cả ba mẫu: thêm một mẫu chỉ cần thêm bảng nguồn vào `NOTE_SOURCES` (`note-service.ts`) và kiểm tra bằng test nối B01a/B02.

### 10.4 Cập nhật tiếp (2026-12-10)

- 2c663ab8: in Word cho cả ba mẫu B09. Loại mục tiêu in `note` (`server/print/report-data.ts`: `noteTags`, `noteData`; khoá `tt133.b09dnn|b09dnnklt|b09dnsn`; `filters.noteId`; nút In trên tab Thuyết minh), ba mẫu `b09-*.docx` do `scripts/print/build-templates.ts` dựng từ `tt133-note-forms.ts` (phần chữ `{d.t<order>}`, dòng bảng `{d.r<order>.c<i>Text}`, dòng theo từng tài khoản lặp `{d.d<order>[i]...}`), test thẻ và dữ liệu trong `tests/server/accounting-tt133-print.test.ts`. Mẫu Word đã render thử bằng carbone: chữ, số nhập và dòng lặp đều ra. Bản in chỉ kiểm quyền `accounting.reports` xem + quyền In, không kiểm quyền xem bản ghi `financialNote` (bản ghi theo năm, không có phạm vi theo dòng).
- 89bcdcad và 2918ecfb: nguồn số của B09-DNN `server/accounting/notes/b09-dnn-sources.ts`, theo số thứ tự dòng của mẫu. Xong V.1 đến V.4, V.7 đến V.10, V.12, VI.1 đến VI.9 (dòng lấy từ tài khoản, dòng dẫn lại một chỉ tiêu B01a-DNN hoặc B02-DNN dùng chính cách đọc của chỉ tiêu đó qua `same()`, dòng sổ cái không tách được thì nhập tay kèm lý do, và bảng Cộng đối chiếu với chỉ tiêu báo cáo qua `B09_DNN_CHECKS`). Test `tests/server/accounting-notes-b09-dnn.test.ts` chạy trên sổ cái số liệu biết trước.
- Còn lại của B09-DNN: V.5 và V.6 (tăng giảm TSCĐ và BĐS đầu tư, bốn cột, cần trường sổ tài sản: đọc `asset-schedule.ts` trước), V.11 (vay, nhóm cột), V.13 (vốn chủ sở hữu, bảy cột); các dòng "Trong đó: bên liên quan" của V.9 (117, 119) đang nhập tay vì chưa có cờ "Bên liên quan" trên khách hàng và nhà cung cấp (cờ làm xong thì thay hai dòng này và thêm vào V.3). Hàm `lift` (số "Đầu năm"/"Năm trước" lấy từ thuyết minh đã chốt năm trước) nhận cột theo tên "Đầu năm" và "Năm trước": bảng có tên cột khác (V.5 "Số dư đầu năm", V.6 "Số đầu năm") cần thêm tên vào `lift` khi làm.
- Còn lại cả B09-DNNKLT (19 bảng), Excel và danh mục AI cho B09, mở rộng `tt99-compare.mjs` cho B09, kiểm trình duyệt bốn cỡ (chưa có máy chạy bản mới: staging còn bản cũ), deploy, TT99.

### 10.5 Cập nhật tiếp (2026-12-10, cuối phiên)

Xong và commit (có test, tsc sạch):

- 8c9f13d3, f9f5b63d: B09-DNN V.13 (vốn chủ sở hữu: số dư là các chỉ tiêu B01a, phát sinh theo tài khoản, đẳng thức đúng), V.5 và V.6 (TSCĐ, BĐS đầu tư, thuê tài chính theo tài khoản; giá trị còn lại = nguyên giá trừ hao mòn, khớp B01a). Giả định V.6: sơ đồ TT133 chỉ có một tài khoản 217 và 2147 nên dòng "cho thuê" lấy cả hai tài khoản, dòng "nắm giữ chờ tăng giá" nhập tay. V.11 (vay): số ngắn hạn cuối kỳ theo nhóm TT133-416, phát sinh theo kỳ hạn, Cộng = B01a ms_316 + phát sinh 341. Hàm `lift` nhận thêm tên cột "Số dư đầu năm" và "Số đầu năm".
- 4d30ff31, c5088bcf: B09-DNNKLT. Dòng nào cùng tên với B09-DNN thì dùng chung nguồn (bảng `TWINS`), dòng riêng 39, 41, 44, 46, 73 đến 76, 81 đến 84, 87, 90, 100; các kiểm tra `B09_DNNKLT_CHECKS` đã nối vào dịch vụ.
- f9f5b63d: `tt99-compare.mjs` (profile tt133) so mẫu B09 với fixture, báo dòng bảng chưa có nguồn, nguồn không trỏ vào dòng, ô nhập tay không có lý do (qua `scripts/circulars/note-sources-report.ts` chạy bằng tsx). Cả hai chế độ `--strict` thoát 0.
- 06527327, b7c9f92b: cờ "Bên liên quan" (`relatedParty`) trên khách hàng và nhà cung cấp (migration `202612101200_related_party`, nằm trong nhóm "Thông tin thêm" của form, ngôn ngữ vi/en/zh). Nguồn `fs.partyBalance` nhận thêm tham số `related` (true = chỉ bên đã đánh dấu), hàm `related()` trong `note-dsl.ts`. Các dòng "Trong đó: bên liên quan" của DNN V.9 (117, 119) và KLT V.3 (44, 46), V.7 (90) đọc tự động từ sổ nợ theo cờ và nằm ngoài Cộng. Còn nhập tay (có lý do): các dòng vay từ bên liên quan (DNN 133, 135, 137; KLT 82, 84) vì sổ nợ không giữ khoản vay theo bên.

- 76c8c8fe: kiểm trình duyệt ở 1440/1024/768/390 trên một máy dev có cơ sở dữ liệu trống nạp biểu đồ TT133 (staging là công ty TT99 nên menu Thuyết minh ẩn): danh sách, trang bản ghi, tab Thuyết minh, gõ một ô chữ rồi rời ô, một bảng số; không cuộn ngang trang (bảng tự cuộn trong khung ở 390). Bài kiểm `tests/playwright/accounting-notes-flows.test.ts`, ảnh ở `storage/ui-workflow/bctc-bo-sung/`. Lỗi tìm thấy và đã sửa: cột "Năm tài chính" của danh sách hiện nguyên khoá dịch.
- Deploy staging: 9df16bd9 rồi 76c8c8fe (sao lưu DB `/srv/erp/staging/backups/2026-12-10_073008` trước khi lên; smoke 9/9 cả hai lần; staging vẫn là công ty TT99, B01/B02/B03 không đổi số).

Chưa làm (ghi thẳng): Excel và danh mục AI cho B09 (danh sách điều phối chỉ nêu in Word); các dòng vay từ bên liên quan nhập tay; TT99 (chỉ làm sau khi TT133 xong).

### 10.6 Excel, AI và vay từ bên liên quan (2026-12-10, phiên bctc-bo-sung thứ ba)

- 0224d9f9: Excel cho ba B09 (nút "Xuất Excel" trên tab Thuyết minh, khoá `tt133b09dnn|b09dnnklt|b09dnsn`, lọc `noteId`, một bảng tính theo đúng thứ tự mẫu, số của màn) và ba báo cáo AI `tt133-b09-dnn|dnnklt|dnsn` (đọc bản đã lập của năm `fiscalYear`, chỉ hiện đúng mẫu theo tình trạng của năm hiện tại, chưa lập thì trả `AI_REPORT_NOTE_MISSING`).
- Vay từ bên liên quan (DNN 133, 135, 137; KLT 82, 84). Sổ cái có cột đối tượng, nhưng TK 3411, 3412 của biểu đồ TT133 không có loại tài khoản nên bút toán nhật ký không cho chọn đối tượng; đặt loại "Phải trả" cho tài khoản vay thì mỗi dòng bắt buộc có nhà cung cấp (bên cho vay). Vì vậy: khi mọi dòng sổ của tài khoản vay (trong năm, và số dư trước năm) đều có đối tượng, bốn số đọc từ sổ cái theo cờ "Bên liên quan" (nguồn `fs.noteRelatedLoan`: số dư theo từng đối tượng, phát sinh Có là tăng, Nợ là giảm); còn một dòng không ghi đối tượng thì cả dòng thuyết minh là ô nhập tay, màn ghi lý do và cách làm để tự lấy. 133 và 135 tách ngắn hạn, dài hạn theo nhóm của tài khoản con 3411 (TT133-416, TT133-425); 137 và KLT 84 là 3412. Test: `accounting-notes-b09-dnn.test.ts` (đổi loại tài khoản qua API, lập bút toán có nhà cung cấp, đọc lại).
- Ghi nhận, chưa đổi: B09-DNNKLT dòng a) "Vay" (81) và b) "nợ gốc thuê tài chính" (83) vẫn nhập tay từ đợt trước.

### 10.7 TT99 không hoạt động liên tục: B01-DNKLT, B02-DNKLT, B03-DNKLT (xong)

- B01-DNKLT: khuôn `server/accounting/financial/tt99-sets-templates.ts`. Mỗi dòng cộng đúng các dòng B01-DN tương ứng (ngắn hạn + dài hạn, mục 2.3), B01-DN nằm trong khuôn dưới dạng dòng ẩn nên hai mẫu không thể đọc tài khoản khác nhau. Không có dòng dự phòng (điểm 2.1b, 2.2); số dư còn lại trên TK dự phòng, 412, 413 hiện thành chênh lệch ở dòng kiểm.
- B02-DNKLT, B03-DNKLT: Điều 24 khoản 3 dùng mẫu chung, nên chạy khuôn B02-DN, B03-DN; bản in ghi "Mẫu số B 02 – DNKLT", "B 03 – DNKLT".
- Đã nối: màn và menu (chỉ hiện khi năm tài chính "không hoạt động liên tục"; route TT99 nay từ chối mẫu sai tình trạng như TT133), in Word, Excel, gửi email định kỳ, gợi ý AI, vi/en/zh.
- Kiểm: `tests/server/accounting-statement-sets-tt99.test.ts`; `tt99-compare.mjs --strict` gồm B01-DNKLT và bốn bản in DNKLT.
- Sửa lỗi có sẵn: mẫu in B09-DNN và B09-DNNKLT dựng thiếu danh sách "mỗi tài khoản một dòng", nên in báo lỗi thẻ; đã dựng lại hai tệp.
- B09-DNKLT chưa có (làm cùng B09-DN).
### 10.8 Cổng trình duyệt cho DNKLT (2026-12-10)

- App thử riêng (SQLite tạm, TT99): B01/B02/B03-DNKLT ở 1440, 1024, 768, 390 (`tests/playwright/accounting-statement-sets-flows.test.ts`, ảnh `storage/ui-workflow/bctc-bo-sung/*-tt99-b0*klt.png`), bản in PDF bốn mẫu (`print-b0*klt*.png`); đổi năm về hoạt động liên tục thì B01/B02/B03-DN vẫn đúng ở bốn khổ.
- Sửa khi kiểm: B01-DNKLT còn cảnh báo "chưa chia ngắn hạn, dài hạn" dù mẫu không phân biệt; engine bỏ cảnh báo này cho mẫu đó.
- Giữa niên độ: điều phối chốt dạng đầy đủ dùng đủ chỉ tiêu mẫu năm, dạng tóm lược gộp các chỉ tiêu cùng nội dung; căn cứ "Phụ lục IV E.2.b dẫn VAS 27" (repo chưa có văn bản VAS 27 thì ghi là chưa trích được). Làm sau B09-DN.

### 10.9 B09-DN và B09-DNKLT: khung (2026-12-10)

- Staging đã lên `a1bc76a5` (sao lưu `2026-12-10_120101`).
- Đã có: hai mẫu sinh từ fixture (`scripts/circulars/tt99_gen_notes.py`), chọn mẫu theo tình trạng năm tài chính, nhóm cột, cột ghi chữ (V.6 "Đối tượng nợ"), màn lập, "Đầu năm" lấy từ bản đã chốt năm trước, Excel, bản in Word, gợi ý AI, đủ en-US/zh-CN, `--strict` đối chiếu cả hai mẫu. Bản in TT133 được thêm hàng nhóm cột trước đây bị sót. Test: `tests/server/accounting-notes-b09-dn.test.ts`.
- CHƯA xong: mọi ô của hai mẫu TT99 còn nhập tay (`b09-tt99-sources.ts`, lý do tạm "Chưa đọc từ sổ"). Việc tiếp: thêm nguồn tự động từng bảng (V.1, V.7, V.9 đến V.11, V.27, VII...), ô nào còn nhập tay phải ghi lý do thật; rồi kiểm trình duyệt 4 khổ; rồi báo cáo giữa niên độ. Chưa deploy phần này.

### 10.10 B09-DN và B09-DNKLT: số từ sổ cái, cổng trình duyệt (2026-12-10)

- Nguồn số ở `server/accounting/notes/b09-tt99-sources.ts`. Ô lấy từ sổ: tiền (V.1), vốn góp vào đơn vị khác (giá gốc), phải thu và phải trả (tổng ngắn, dài hạn, bên liên quan), hàng tồn kho (giá gốc theo tài khoản 151 đến 158), TSCĐ (cột Tổng cộng: nguyên giá, hao mòn, còn lại), chi phí chờ phân bổ, tài sản khác, vay (số dư; vay bên liên quan khi mọi dòng 341 ghi người cho vay), thuế (số dư), chi phí phải trả, 338 theo tài khoản, doanh thu chờ phân bổ, dự phòng phải trả (số dư), chi phí đi vay, chi phí bán hàng và quản lý, lợi nhuận trước thuế và chi phí thuế. Ô lấy theo chỉ tiêu B01-DN, B02-DN dùng đúng công thức của chỉ tiêu đó.
- Ô còn nhập tay ghi lý do ngay trong tệp nguồn: giá trị hợp lý và có thể thu hồi (đánh giá của doanh nghiệp), chi tiết theo đối tượng trên 10%, tách theo loại mà sơ đồ tài khoản không tách (doanh thu, giá vốn, TSCĐ theo loại), nguyên nhân tăng giảm, hợp đồng vay (kỳ hạn, quá hạn), tính thuế, số lượng cổ phiếu và các khoản ngoài sổ.
- Bảy dòng Cộng ở phần kết quả kinh doanh được so với B02; lệch thì màn hình báo.
- Dòng Cộng của bảng hai phần (V.8, V.17, V.19, V.23.1, V.25, V.31) chỉ cộng phần của nó; dòng chi tiết nằm dưới dòng đã cộng không cộng lại.
- Màn Thuyết minh nằm ở nhóm menu Báo cáo tài chính (cả hai thông tư thấy); trước đó nằm trong nhóm TT133 nên công ty TT99 không vào được.
- Kiểm: hai `--strict` thoát 0; `accounting-notes-b09-dn.test.ts` đối chiếu ô tự động với B01, B02; trình duyệt 1440, 1024, 768, 390 cho cả hai mẫu (`storage/ui-workflow/bctc-bo-sung/b09dn`, `b09dnklt`); in PDF cả hai mẫu và xem bằng mắt (đã sửa cột tên bị bóp trên màn hình và số bị gãy dòng khi in bảng nhiều cột).
- Còn lại của TT99: báo cáo giữa niên độ (B01a, B02a, B03a, B01b, B02b, B03b, B09a-DN).


### 10.11 Giữa niên độ TT99: B01a, B02a, B03a, B01b, B02b, B03b, B09a-DN (2026-12-10)

- Căn cứ cách lấy số: Phụ lục IV E.2.b dẫn VAS 27 (Chuẩn mực số 27, ban hành theo QĐ 12/2005/QĐ-BTC ngày 15/02/2005; văn bản đọc tại https://vanban.vcci.com.vn/quyet-dinh-122005qd-btc-cua-bo-tai-chinh-ve-viec-ban-hanh-va-cong-bo-sau-06-chuan-muc-ke-toan-viet-nam-dot-4, bản đăng lại, chưa đối chiếu Công báo). Thông tư in "..." ở chỉ tiêu của dạng đầy đủ và không cho cách lấy số riêng.
  - Đoạn 8: "Nếu doanh nghiệp lập và trình bày báo cáo tài chính đầy đủ giữa niên độ, thì hình thức và nội dung của từng báo cáo đó phải phù hợp với quy định tại Chuẩn mực kế toán số 21 “Trình bày báo cáo tài chính”."
  - Đoạn 9: "Nếu doanh nghiệp lập và trình bày báo cáo tài chính tóm lược giữa niên độ, thì hình thức và nội dung của từng báo cáo tài chính tóm lược đó tối thiểu phải bao gồm các đề mục và số cộng chi tiết được trình bày trong báo cáo tài chính năm gần nhất và phần thuyết minh được chọn lọc theo yêu cầu của Chuẩn mực này. Để báo cáo tài chính tóm lược giữa niên độ không bị sai lệch, doanh nghiệp cần phải trình bày các khoản mục hoặc các phần thuyết minh bổ sung."
- Dạng đầy đủ (a): đủ chỉ tiêu của mẫu năm. Dạng tóm lược (b): đúng các dòng thông tư in, mỗi dòng đọc từ chỉ tiêu mẫu năm cùng nội dung (`scripts/circulars/tt99_gen_interim.py`). B02b mã 31 = mã 22 + mã 31 của B02-DN. B03b mã 62 (ảnh hưởng của việc tái phân loại tương đương tiền) bằng 0: mẫu năm không có chỉ tiêu này (mã 70 = 50+60+61; mã 61 là tỷ giá, đã lấy ở dòng 61); sổ phân loại tương đương tiền theo kỳ hạn gốc (B01-DN mã 112) nên không có tái phân loại lúc lập báo cáo, còn chuyển một khoản sang tài khoản khác là bút toán, đã nằm trong lưu chuyển tiền.
- Cột: B01 là số cuối quý và số đầu năm; B02a, B02b, B03b có quý này và luỹ kế, mỗi thứ cho năm nay và năm trước; B03a chỉ luỹ kế. Báo cáo sáu tháng là quý II (cột luỹ kế là sáu tháng).
- Mỗi cột là một lần chạy khuôn năm (`server/accounting/financial/interim.ts`), nên số giữa niên độ và số năm không thể lệch cách tính.
- B09a-DN: mẫu chữ, một bản cho mỗi quý (khoá `b09aq1` đến `b09aq4`, không cần migration). Ô "Mẫu thuyết minh" để trống thì lập thuyết minh năm; ô chọn còn liệt kê cả mẫu của thông tư khác, server từ chối mẫu sai.
- Đã nối: menu "Giữa niên độ (Thông tư 99)" (chỉ năm hoạt động liên tục), chọn quý, in Word, Excel, AI, vi/en/zh; `--strict` đối chiếu bảy bản in.
- Kiểm: `tests/server/accounting-interim-tt99.test.ts`; trình duyệt 1440, 1024, 768, 390 (`tests/playwright/accounting-interim-flows.test.ts`, ảnh `storage/ui-workflow/bctc-bo-sung/interim`); xem bằng mắt bản PDF B02a và B09a.

### 10.12 Lỗi có sẵn: B03 gián tiếp tính trùng "tiền thu khác, chi khác" (commit 8f1cbd86)

- Dòng thu khác, chi khác của phương pháp gián tiếp (TT99 mã 16, 17; TT133 mã 17, 18) lấy toàn bộ tiền của mã 06, 07 phương pháp trực tiếp, gồm cả tiền đã nằm trong lợi nhuận (711, 811) hoặc trong dòng vốn lưu động (138, 338…), nên tiền cuối kỳ không khớp bảng cân đối.
- Sửa: nguồn `cashDirect` nhận tham số `indirect`, chỉ giữ phần chưa dòng nào tính; migration `202612101300_b03_indirect_other_flows` đặt tham số cho khuôn đã có. Test: `tests/server/accounting-cash-flow-methods.test.ts`.

### 10.13 Deploy staging 54505759 (2026-12-10)

- Sao lưu trước: `/srv/erp/staging/backups/2026-12-10_135448`. Smoke 9/9. Bản trước: `9961935e`.
- Số năm chỉ lệch đúng hoá đơn smoke 3.750.000: B01 280 = 440 = 1.675.977.100; B03 mã 70 = B01 mã 110 = 1.033.544.000 ở cả hai phương pháp.
- B01b, B02b, B03b quý IV đọc được trên staging; luỹ kế khớp số năm, B03b mã 62 = 0.

### 10.14 Đóng đợt: lọc mẫu theo thông tư, soát bản in, deploy 3b00231b (2026-12-10)

- Chỉ hiện mẫu của thông tư công ty đang áp (lọc ở server): ô "Mẫu thuyết minh", báo cáo gửi email định kỳ, đối tượng và danh sách mẫu in. Test `accounting-circular-pickers.test.ts`.
- Xuất Word cả bảy mẫu giữa niên độ và B09-DNKLT, xem từng bản, đối chiếu Công báo 1579+1580. Sửa: B01a, B01b in "(Dạng …)" trên dòng ngày; bản in thuyết minh (cả TT133 và TT99) thiếu tiêu đề nhóm, dòng nhãn và mục nằm trong bảng; bảng 4 cột bị gãy số hàng tỷ. Test `accounting-note-templates.test.ts` soát mọi dòng chữ của từng mẫu.
- Staging `3b00231b` (sao lưu `2026-12-10_143111`, smoke 9/9, bản trước `54505759`). Bảy mẫu mở bằng trình duyệt ở 1440, 1024, 768, 390 (`storage/ui-workflow/bctc-bo-sung/staging-interim`). Đã tạo trên staging bản "B09a-DN Quý IV 2026" (trống) để kiểm.

### 10.15 Kiểu chữ bản in thuyết minh theo Công báo; đợt này đã xong (2026-12-10)

- Từng dòng chữ của B09 (TT133, TT99) và B09a-DN in đậm, nghiêng đúng như Công báo: mục đánh số in thường, tên bảng đậm nghiêng, đầu cột bảng TT133 phần lớn in thường. Kiểu chữ đọc từ lớp chữ của PDF Công báo bằng `scripts/circulars/note_styles.py`, lưu ở `scripts/print/note-styles.json`. Năm dòng không dò được (B09-DN 528, 541; B09-DNKLT 479, 489, 490) lấy kiểu thường như các dòng cùng loại.
- Sửa thêm: B09-DNN, B09-DNNKLT, B09-DNKLT thiếu dòng "(Áp dụng cho doanh nghiệp …)"; B09-DNKLT phải ghi "Kỳ kế toán từ ngày … đến ngày …" thay cho "Năm …".
- Commit `14c31a6b`, staging `14c31a6b` (sao lưu `2026-12-10_145959`, smoke 9/9, bản trước `3b00231b`; bản này gồm cả ba commit điều hướng phân hệ `ce9ab490`, `20622e7a`, `15df545f`). B01 280 = 440 = 1.683.477.100; B03 mã 70 = B01 mã 110 = 1.033.544.000 ở cả hai phương pháp.
- Mọi mẫu trong phạm vi đã dựng, kiểm và lên staging. Đợt `bctc-bo-sung` đóng.
