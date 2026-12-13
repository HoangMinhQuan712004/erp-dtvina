# Vòng 3: Tình trạng hệ thống và AI (phác, 2026-12-12)

Phạm vi: tám tab của Tình trạng hệ thống (Tình trạng, Việc nền, Tác vụ định kỳ, Lưu trữ tệp, Xác thực, API key, Cơ sở dữ liệu, Plugin) và bốn tab của AI (Tổng quan, Nơi chạy, Skill, Mức sử dụng) cùng các ngăn chi tiết. Đây là bản phác, chưa sửa mã. Hướng chung theo [vong-3-day-dan.md](vong-3-day-dan.md): nguyên tắc 9 đến 15, trong đó "ít chữ" đã bỏ hẳn.

Ảnh và HTML nằm ở `storage/ui-workflow/vong-3/tinh-trang-ai/` (`<màn>-1440.png`, `<màn>-390.png`, `html/`, `tham-khao/`). Mã dựng: `build.mjs`, `lib.mjs` (token copy từ `client/theme/themes/default.css`), `screens-sys.mjs`, `screens-ai.mjs`.

## Vì sao vòng 2 trống

Vòng 2 chỉ trừ: bỏ mô tả, bỏ khối thông tin, một dòng kết luận rồi đến bảng. Với dữ liệu ít (staging có 1 tác vụ, 1 lượt AI, 0 API key, 0 tệp), bảng chỉ còn một dòng và phần còn lại trắng. Vòng này mỗi màn có bốn lớp: câu nói trang để làm gì, dải số, thân việc chính, cột bên "sự kiện" hay "sắp tới". Màn không có dữ liệu thì dạy bước tiếp theo bằng ví dụ thật.

## Tham khảo (mở bằng Playwright 1440, không đăng nhập; ảnh trong `tham-khao/`)

| Sản phẩm | Ảnh đã xem | Học được |
| --- | --- | --- |
| Cronitor https://cronitor.io/cron-job-monitoring | `cronitor-1/2/3`, `cronitor-jobs-1` | Tác vụ định kỳ: mỗi job một hàng, trục thời gian chung có vạch "Bây giờ"; lần chạy tương lai vẽ nét đứt (nên thẻ vẫn có hình khi mới chạy 1 lần: các ô chưa tới là ô nét đứt); từng job có tỷ lệ thành công, p50, p95, thời gian chạy; cảnh báo nói rõ "lỗi", "không bao giờ bắt đầu" hay "chạy quá lâu"; mỗi lần chạy giữ lại dòng in ra. Dùng cho dải 14 lần chạy, ô "Sắp chạy" và "Kết quả lần cuối". |
| Better Stack https://betterstack.com/uptime | `betterstack-uptime-1/2`, `betterstack-chart-1/2` | Màn một monitor: đầu có tên, "Up", "kiểm tra mỗi 30 giây", rồi ba ô số (đang chạy được bao lâu, kiểm lần cuối, số sự cố) rồi biểu đồ có chọn Hour/Day/Week/Month. Phần "cron monitoring" và "heartbeats" là thẻ có hình đồng hồ và một câu nói lợi ích. Dùng cho dải ba đến bốn số đầu mọi màn và ngăn chi tiết dòng Tình trạng. |
| Helicone https://www.helicone.ai | `helicone-1`, `helicone-dash-1/2` | Dashboard dùng AI: ô Requests (số lớn + đường), Costs (số lớn + cột theo ngày), Latency, bảng "Top models" và "Top countries" với thanh tỷ trọng ngay trong dòng, khung chọn 24H/7D/1M/3M. Dùng cho Mức sử dụng: ô số lớn, cột theo ngày, thẻ "Dùng nhiều nhất" cạnh biểu đồ. |
| Vercel Observability https://vercel.com/products/observability | `vercel-obs-1/2`, `vercel-dash-1/2` | Biểu đồ vùng có chú thích 2xx/4xx/5xx ngay góc thẻ, bảng route bên dưới với tỷ lệ lỗi tô đỏ khi cao, cảnh báo bất thường là một thẻ có biểu đồ nhỏ và câu nói "tăng lên 42%". Dùng cho dòng Tình trạng (số liệu to, chip mức, câu nêu ngưỡng) và cột Lỗi của Việc nền. |
| Supabase Cron https://supabase.com/modules/cron | `supabase-cron-1/2/3` | Trang giới thiệu mỗi tính năng bằng sáu thẻ nhỏ: biểu tượng, tên, một câu. Màn cron nói bằng chữ thường "mỗi 5 phút", không chỉ biểu thức cron. Dùng cho cách viết lịch ("Hằng ngày lúc 10:00" trước, biểu thức cron ở ngăn chi tiết). |
| Inngest https://www.inngest.com và Trigger.dev https://trigger.dev | `inngest-1/2`, `triggerdev-1/2/3` | Chỉ là trang quảng bá, ảnh sản phẩm tải chậm không hiện; học được ít. Chỉ ghi nhận cách họ gắn chip trạng thái "COMPLETED 1.2S", "RUNNING" cạnh từng bước (chip màu + thời gian). Không dùng làm căn cứ chính. |
| Không dùng được | `sentry-crons-*` (404), `grafana-play-1` (kẹt "Loading"), `langfuse-2` (trang quảng bá) | Ghi lại cho đủ; không lấy ý. |

Tóm lại chỗ trống được lấp bằng: (1) dải 3 đến 4 số có ngữ cảnh ("còn 19 giờ", "tăng 0,4 MB mỗi ngày"), (2) dải thời gian có phần chưa tới vẽ nét đứt, (3) cột bên "sự kiện gần đây", (4) thanh tỷ trọng ngay trong dòng, (5) câu "nên làm gì" cạnh mỗi cảnh báo.

## Việc người dùng làm và từng màn

Mọi màn dưới đây giữ đủ chức năng đang có (xem cột "Giữ"); chỗ vòng 2 cắt chữ thì đưa lại.

### Tình trạng (`tinh-trang-1440/390`, `tinh-trang-ngan-1440`)
Việc: biết hệ thống ổn không, thấy lúc nào bắt đầu hỏng, biết làm gì kế tiếp.
Giữ: câu kết luận, chọn khoảng 24 giờ/7/30/90 ngày, Kiểm lại, danh sách chỗ cần xem có nút tới màn xử lý, khung tám dòng chung trục và mở ngăn từng dòng, hai phép kiểm kho tệp và AI chỉ nằm ở "Cần xử lý".
Thêm: câu mô tả; bốn ô số (phép kiểm tốt trên 10, sao lưu gần nhất, cảnh báo 7 ngày, ổ đĩa còn trống); mỗi chỗ cần xử lý có câu "Nên làm" và cột "Sự kiện gần đây"; mỗi dòng biểu đồ ghi ngưỡng ("Cần xem từ 85%"). Ngăn dòng: đầu có bốn số (đã dùng, còn trống, tăng 7 ngày, đầy sau bao lâu), thân là biểu đồ 7 ngày và "Nên làm gì", cột bên là sự kiện.
Server thêm: danh sách sự kiện (đã có `episodes`, chỉ cần thêm lần gửi cảnh báo), số cảnh báo 7 ngày, ước tính ngày đầy ổ đĩa (hồi quy từ chuỗi `disk`), các phép kiểm nói rõ ngưỡng (đã có hằng số trong `checks.ts`, cần trả ra).

### Việc nền (`viec-nen-1440/390`, `viec-nen-co-loi-1440`)
Việc: có việc hỏng không, vì sao, chạy lại; hàng đợi có dồn không.
Giữ: chọn backend, Làm mới, ba chế độ Hàng đợi/Lịch chạy/Worker (nút phân đoạn), bảng hàng đợi, danh sách việc hỏng kèm Chạy lại.
Thêm: bốn ô (đang chờ, đang chạy, hẹn giờ, lỗi 24 giờ); biểu đồ "Việc đã xong theo giờ" 24 giờ có cột lỗi; thẻ Worker (tiến trình, rảnh bao lâu); khi không có lỗi hiện khối xanh nói rõ khi nào lỗi sẽ hiện ở đâu; khi có lỗi là khối đỏ ở đầu, mỗi việc nói lý do bằng câu thường và có "Chạy lại cả hai". Bảng thêm cột "Xong 24 giờ" và "Chạy lần cuối". Ở 390 mỗi hàng là một thẻ.
Server thêm: số việc xong và lỗi theo giờ (metric của hàng đợi), thời điểm chạy lần cuối mỗi hàng đợi, lý do lỗi rút gọn (có trong dữ liệu việc hỏng).

### Tác vụ định kỳ (`tac-vu-dinh-ky-1440/390`, `-nhieu-1440`, `-ngan-1440/390`)
Việc: tác vụ nào lần cuối lỗi, bao giờ chạy tiếp, tạm dừng hoặc bật lại.
Giữ: hai chế độ Tác vụ/Lịch sử chạy, ô tìm, công tắc bật, bảng đã chuyển thành thẻ.
Mới: mỗi tác vụ là một thẻ có đầu (biểu tượng, tên, chip Đang bật, chip kết quả cuối, công tắc), một câu mô tả, bốn sự thật (chạy khi nào, lần cuối, lần tới và còn bao lâu, kết quả cuối viết bằng câu), và dải 14 lần chạy gần nhất (ô xanh thành công, đỏ lỗi, vàng bỏ qua, ô nét đứt là chưa có). Màn staging (một tác vụ, một lần chạy) vẫn đầy: bốn ô số, lịch 7 ngày tới, cột "Sắp chạy" và "Vừa chạy". Bản `-nhieu` cho thấy bốn tác vụ có dải đủ ô. Ngăn: đầu có bốn số, thân là dải lớn, lần chạy cuối, lịch chữ thường và biểu thức cron; cột bên 5 lần chạy tới; chân Đóng, Tạm dừng.
Server thêm: không cần endpoint mới nếu dùng `GET /scheduler/occurrences?scheduleId=` mỗi tác vụ; nếu có hơn 20 tác vụ thì thêm một lần gọi gộp 14 lần gần nhất mỗi tác vụ (tránh N lần gọi). Cần đưa `resultSummary` thành câu (hiện chỉ là object).

### Lưu trữ tệp (`luu-tru-tep-1440/390`)
Việc: nơi lưu còn chạy không, còn trống bao nhiêu, kiểm tra lại, biết khi nào nên chuyển sang kho riêng.
Giữ: danh sách nơi lưu, chip Mặc định/Đang dùng, Kiểm tra ngay, ngăn chi tiết, dải cảnh báo ổ đĩa.
Thêm: bốn ô số; mỗi nơi lưu là một thẻ có thanh dung lượng thật, đang lưu, dùng cho tính năng nào, kiểm tra lần cuối; kho riêng chưa cài là màn dạy: ba lý do nên dùng, một câu nói ai cài, nút mở hướng dẫn; khối "Tệp theo tính năng" khi rỗng nói khi nào sẽ có.
Server thêm: số tệp và dung lượng theo tính năng, tên các tính năng dùng nơi lưu đó.

### Xác thực (`xac-thuc-1440/390`)
Việc: đang bật cách đăng nhập nào, có chỗ nào đáng lo, bật cách mới ở đâu.
Giữ: toàn bộ bảng cách đăng nhập, hai khối chính sách, khối cảnh báo khôi phục mật khẩu với hai nút. Vòng 3 đưa lại câu "chỉ để xem" vì quy tắc ít chữ đã bỏ.
Thêm: bốn ô (tài khoản hoạt động, phiên đang mở, bật hai yếu tố, đăng nhập sai 24 giờ); cột "Đang dùng bởi" trong bảng; cột bên "Đăng nhập gần đây".
Server thêm (đã nêu ở vòng 2 là chưa có): đếm đăng nhập theo cách, phiên đang mở, đăng nhập sai. Nếu chưa làm được thì ở bản dựng chỉ giữ các ô lấy được từ bảng người dùng và phiên có sẵn, không bịa số.

### API key (`api-key-trong-1440/390`, `api-key-co-khoa-1440`, `api-key-ngan-1440`)
Việc: khoá nào hết hạn hoặc lâu không dùng, xoay hoặc thu hồi, tạo khoá.
Giữ: ba nút Khoá của thành viên/Quy tắc khoá/Khoá của tôi, Tạo API key, ô tìm, ngăn xoay/tạm dừng/thu hồi.
Màn trống (nguyên tắc 12): khối lớn có biểu tượng, nói API key để làm gì, một khoá ví dụ, nút "Tạo API key đầu tiên" nằm ngay trong khối, ba thẻ giải thích ba nút phụ, ba điều nên làm. Có khoá: bốn ô, khối "Cần xem" đặt lên đầu có nút ngay, bảng có chủ khoá và quyền tóm tắt. Ngăn: đầu có số còn hạn, lần dùng cuối, số lần gọi 30 ngày, lỗi quyền; thân là "Khoá làm được gì" và biểu đồ gọi; cột bên 3 lời gọi gần nhất.
Server thêm: số lần gọi và lỗi quyền theo khoá, vài lời gọi gần nhất (nhật ký truy cập khoá).

### Cơ sở dữ liệu (`co-so-du-lieu-1440/390`, `-chon-bang-1440`)
Việc: tìm một bảng, xem cột, hiểu dữ liệu nằm đâu.
Giữ: chọn kết nối, tìm bảng, danh sách bảng, xem trường.
Thêm: bốn ô (kết nối, số bảng, dung lượng, bảng lớn nhất); khi chưa chọn bảng thì bên phải hiện "Bảng lớn nhất" có thanh tỷ trọng thay cho khung trắng; mỗi bảng ở danh sách có số dòng; khi chọn bảng có đầu (tên, mô tả, số dòng, dung lượng) và bảng trường có cột Bắt buộc, Ghi chú.
Server thêm: số dòng và dung lượng mỗi bảng (một truy vấn thống kê của PostgreSQL, nhớ 5 phút).

### Plugin (`plugin-1440/390`)
Việc: plugin nào đang bật, bản bao nhiêu, bật tắt thế nào.
Giữ: ba nút lọc (nút phân đoạn), ô tìm, nhóm, cột phiên bản, trạng thái, nút Lệnh.
Thêm: bốn ô; nhóm theo công dụng, mỗi plugin có ô biểu tượng màu; mô tả tiếng Việt qua khối `overrides` (ghi "Mô tả dịch" ở dưới bảng). Server thêm: không.

### AI Tổng quan (`ai-tong-quan-1440/390`)
Việc: bật tắt agent, chọn mặc định, thấy ai đang hết hạn mức, ai dùng và tốn bao nhiêu.
Giữ: cảnh báo hạn mức, chọn agent mặc định, Thêm agent, công tắc, mọi thông tin của bảng agent cũ (giúp việc gì, ai được dùng, chạy ở đâu, mức suy luận).
Mới: bảng agent đổi thành thẻ, mỗi thẻ thêm "30 ngày qua" (lượt, token, chi phí) và dải lượt chạy mỗi ngày; bốn ô (lượt, chi phí, agent dùng nhiều nhất, người dùng nhiều nhất); cột bên "Hoạt động gần đây" và "Nơi chạy". Dữ liệu staging thật: 1 lượt, 592 token, 0,0335 US$. Server thêm: lượt chạy gần đây (đã có trong dữ liệu dùng), lượt mỗi ngày theo agent.

### AI Nơi chạy (`ai-noi-chay-1440/390`)
Việc: runner nào trực tuyến, mất kết nối vì sao, thu hồi, thêm dịch vụ mô hình.
Giữ: bảng runner đổi thành thẻ, vẫn đủ trạng thái, công cụ, thấy lần cuối, dùng chung, menu; hai nút Thêm runner, Thêm dịch vụ.
Thêm: bốn ô; mỗi thẻ nói điều nên làm khi mất kết nối hay bị thu hồi; dịch vụ mô hình liệt kê tên mô hình và nói "cần làm". Server thêm: lượt chạy 30 ngày theo runner.

### AI Skill (`ai-skill-1440/390`)
Việc: xem skill nào có, nhập, tạo, gắn cho agent.
Giữ: danh sách, Nhập .zip, Skill mới, mở vào trình sửa của plugin.
Mới: thẻ có biểu tượng, mô tả, nguồn (có sẵn, nhập vào, tự tạo), dung lượng, lần sửa, agent đang dùng, công tắc gắn mặc định cho mọi agent; ba ô số đầu. Server thêm: agent nào gắn skill nào (có sẵn qua `scopeSkills`, chỉ cần gộp).

### AI Mức sử dụng (`ai-muc-su-dung-1440/390`, `ai-bang-gia-ngan-1440`)
Việc: tốn bao nhiêu, ai và agent nào dùng nhiều nhất, đặt giá.
Giữ: lọc khoảng, agent, người, "Xem theo", Bảng giá, Chi phí/Token, bảng tỷ trọng.
Mới: ít dữ liệu thì mặc định 7 ngày (có câu nói vì sao), đủ 7 cột có nhãn ngày, ô chú thích ngay trên cột có số; thẻ "Dùng nhiều nhất" (agent, người, mô hình) cạnh biểu đồ thay cho khoảng trắng; thêm bảng "Lượt chạy gần đây" (giờ, agent, người, mô hình, token vào/ra, thời gian, chi phí, kết quả). Ngăn Bảng giá có hộp "Thử tính ngay" (nguyên tắc 13): sửa giá thì ví dụ 10 000 token vào, 2 000 ra đổi theo. Server thêm: danh sách lượt chạy có token vào/ra, trả `fromFirstRun` để mặc định chọn khoảng theo dữ liệu.

## Chỗ chưa chắc chắn

Số liệu trong các ô và cột bên mang tính minh hoạ ở những chỗ ghi "Server thêm" (đăng nhập gần đây, số lần gọi khoá, số dòng mỗi bảng, lượt chạy mỗi ngày); chỉ các số lấy từ staging (1 tác vụ, 1 lượt AI, 592 token, 0,0335 US$, 38 MB, 322 bảng, 4% đĩa) là thật. Khi dựng, chỗ nào server chưa có thì không hiện ô đó thay vì hiện số giả. Trục thời gian màn Tình trạng vẽ theo mẫu 24 giờ nên các nhãn giờ là ví dụ.

## Đối chiếu quy tắc

- Ít chữ bị bỏ: có câu mô tả dưới tab, dòng gợi ý dưới cảnh báo ("Nên làm"), nhãn đầy đủ, nút có chữ, màn trống nói bước tiếp theo. Chỉ tránh đoạn dài lặp điều đã thấy. `technical-screens.md`, `system-status.md` và các ghi chú vòng 2 vẫn còn câu "không đoạn giải thích"; khi dựng phải sửa theo `components.md` mục "Words help".
- Nguyên tắc 9 đến 14: mỗi màn có dải số, thẻ dòng có biểu tượng + chip + 1–2 sự thật, ngăn có đầu (số chính) thân và cột bên, màn trống có hình, ví dụ, nút trong khối, "Thử tính ngay" ở Bảng giá, một lớp thẻ (nhóm trong thẻ tách bằng đường kẻ và tiêu đề nhỏ).
- Không nút viên thuốc: nút và chip đều chữ nhật bo 6 đến 8px (`--radius-control`); nút phân đoạn bo 8px hai đầu, giữa vuông.
- Không dấu "·": dựng có kiểm tự động, mọi tệp HTML không chứa ký tự đó (build dừng nếu thấy).
- Thẻ không viền một phía: mọi thẻ viền đủ bốn cạnh; chỗ có đường dọc trong thẻ là đường chia cột (`facts`, bảng), không phải viền thẻ.
- Không gập "n mục ›": không có chỗ nào gập; danh sách hiện đủ hoặc có phân trang.
- Bảng: đường kẻ cột mảnh giữa cột, ô căn giữa chiều cao.
- Màu trạng thái tươi, mỗi trạng thái một màu: Tốt xanh lá, Cần xem vàng cam, Hỏng đỏ, Đang chạy xanh da trời, Hẹn giờ tím, Tạm dừng hồng, Đã thu hồi đỏ, Chưa dùng xám; lấy từ biến `--status-*` của `default.css`.
- Máy tính bảng và điện thoại ngang hàng: ở dưới 1100px nút, ô chọn cao tối thiểu 44px; cột bên xuống dưới; ở 390 mọi bảng thành thẻ và dải số một cột. Đã chụp 1440 và 390; chưa chụp 1024 và 768 (khi dựng sẽ kiểm bốn cỡ).
- Hiệu năng (`performance.md`): các chỉ số mới cần số liệu tính sẵn (số dòng bảng, lượt mỗi ngày) phải nhớ trong tiến trình hoặc bảng số đo; không tính lúc mở trang.
- `i18n-vi.md`: giữ nguyên "runner", "API key", "plugin", "token", "skill", "worker", "agent".
- Mọi chuỗi dựng sẽ qua khoá dịch vi-VN, en-US, zh-CN.

## Việc chờ điều phối duyệt

Chưa sửa mã app. Cần quyết hai điều khi duyệt: (1) có làm các đếm mới của server (đăng nhập, lượt gọi khoá) ở đợt này không, hay đợt này chỉ hiện ô khi dữ liệu đã có; (2) bản Tình trạng giữ khung tám dòng cũ và thêm ô số và cột sự kiện, không đổi biểu đồ.
