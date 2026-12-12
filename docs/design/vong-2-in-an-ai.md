# Vòng 2 cho In ấn và AI (2026-12-12)

Chủ chê đợt làm lại năm module: "xấu lắm, ui/ux khá tệ, khó dùng". Tài liệu này ghi các trang đã mở và nhìn, ý lấy từ mỗi trang, và cách chọn cho từng màn của In ấn và AI. "Tham khảo" ở đây là tự thiết kế, không chép. Nguyên tắc 1 đến 8 của [lam-lai-5-module.md](lam-lai-5-module.md) vẫn là bắt buộc.

Ảnh mẫu: `storage/ui-workflow/vong-2-in-an-ai/mau/`. Ảnh trước: `truoc/`. Ảnh sau: `sau/`. Các tập lệnh chụp (`chup*.mjs`) và dữ liệu giả (`mock-ai.mjs`, dev chưa có runner hay agent) nằm cùng thư mục `vong-2-in-an-ai/`.

## Trang đã mở và nhìn

Đã mở bằng Playwright, không đăng nhập, và xem từng ảnh:

| Trang | Ảnh | Lấy ý gì |
| --- | --- | --- |
| https://www.pandadoc.com/templates/ (đầu trang và cuộn xuống) | `pandadoc-templates.png`, `pandadoc-grid.png` | Thư viện mẫu: ô tìm ngay đầu, danh mục bên trái, mỗi mẫu một thẻ có ảnh trang giấy, tên đậm, nhãn nhỏ cho loại. Lấy: tìm và lọc là việc đầu tiên, tên mẫu to nhất trên dòng. |
| https://www.jotform.com/form-templates/ (cuộn) | `jotform-grid.png` | Danh mục bên trái có số đếm trong ô nhỏ, thẻ mẫu có nhãn loại nhiều màu. Lấy: số đếm đi cùng tên nhóm, mỗi loại một màu nhãn. |
| https://templates.office.com/en-us/letters | `office-templates.png` | Mẫu thư và đầu thư hiện ảnh trang thật. Lấy: người chọn mẫu nhìn kết quả, không đọc mô tả (đã có trong ngăn mẫu: xem trước PDF chiếm phần lớn). |
| https://openrouter.ai/models | `openrouter-models.png` | Trang quản lý model: ô tìm, ô sắp xếp, lọc theo loại có số đếm trong tab, chuyển Danh sách/Bảng, biểu tượng nhà cung cấp trên mỗi dòng. Lấy: biểu tượng riêng cho từng loại (Claude, Codex, dịch vụ) và nhãn số. |
| https://openrouter.ai/rankings | `openrouter-rankings.png` | Biểu đồ cột theo ngày, trục ngày đầy đủ, menu trái có biểu tượng cho từng mục. Lấy: trục là cả khoảng thời gian. |
| https://ui.shadcn.com/examples/dashboard | `shadcn-dashboard.png` | Dải số liệu bốn ô, rồi biểu đồ có nút chọn khoảng ngày bên phải. Lấy: bốn ô tổng trước biểu đồ. |
| https://blocks.tremor.so/ | `tremor-blocks.png` | Biểu đồ cột mảnh, cột hẹp cố định, bảng chi tiêu có thanh tỷ trọng. Lấy: cột hẹp và thanh tỷ trọng. |
| https://example.admin.refine.dev/ | `refine-demo.png` | Bảng trạng thái có nhãn viền màu theo nghĩa. Lấy: mỗi trạng thái một màu riêng. |
| https://flowbite-admin-dashboard.vercel.app/ | `flowbite-admin.png` | Thẻ doanh số có số lớn, hàng "top" có biểu tượng. Lấy: số lớn, nhãn nhỏ phía trên. |
| Dribbble, "document template gallery" và "ai usage dashboard" (lưới) | `dribbble-luoi-template.png`, `dribbble-luoi-ai-usage.png` | Tìm mẫu. |
| Dribbble shot "Usage dashboard" (Johannes Gerber) | `dribbble-shot-4-usage-donut.png` | Màn dùng/hoá đơn: ô chọn kỳ, hai ô số liệu, biểu đồ chi phí theo ngày với MỌI ngày của kỳ trên trục (ngày chưa có số liệu là cột xám mờ), tooltip có ngày, rồi bảng. Lấy: đúng khung này cho Mức sử dụng; ngày trống vẫn hiện trên trục. |
| Dribbble shot "Orvix, AI Usage Analytics Dashboard" (Cansaas) | `dribbble-shot-1-usage-cost.png` | Tổng chi tiêu lớn kèm biểu đồ, thanh ngân sách, cột hẹp. Lấy: số tổng lớn có biểu tượng, cột hẹp. |
| Dribbble shot "Form Templates Gallery" (Ecem Keskin) | `dribbble-shot-3-letter-list.png` | Thẻ mẫu mỗi cái một màu, nhãn loại. Lấy: mỗi loại một màu có nghĩa. |
| Dribbble shot "Community Gallery" (PandaDoc) | `dribbble-shot-2-templates.png` | Minh hoạ, không lấy gì. |

Không mở được, hoặc mở được nhưng không dùng: Canva templates (chặn bằng "Just a moment", 403); Langfuse demo (đưa về trang đăng nhập); `shadcn-charts-bar.png` (biểu đồ không tải trong lúc chụp, ảnh trắng); `vercel-aigateway-docs.png` và `shadcn-blocks.png` (chỉ là trang tài liệu, không xem kỹ). Chưa mở được trang mẫu nào về màn "cài đặt kết nối (runner, API)" mà không phải đăng nhập, nên Nơi chạy chỉ dựa vào OpenRouter models (bảng có biểu tượng từng loại) và các quy tắc của ứng dụng.

## Chọn cho từng màn

**Mức sử dụng** (viết lại, `client/pages/settings/ai/usage.tsx`, `usage-chart.tsx`). Ảnh: `truoc/mucsd-1536-1ngay.png`, `sau/ai-usage-30-1536.png`, `sau/ai-usage-1280-thugon.png`, `sau/ai-usage-30-390.png`, `sau/ai-usage-1536-toi.png`.
- Một hàng lọc duy nhất: khoảng ngày, agent, người, "Xem theo" (ô nhóm không còn đứng lẻ trên tiêu đề bảng), Bảng giá bên phải. Mỗi ô có biểu tượng riêng. Ở 390 là lưới hai cột.
- Bốn ô tổng, mỗi ô một biểu tượng và màu (Chi phí xanh lá, Lượt chạy xanh dương, Token tím, Thời gian vàng cam), lấy từ shadcn dashboard và Flowbite.
- Biểu đồ vẽ MỌI ngày của khoảng (lấy từ Dribbble "Usage dashboard" và OpenRouter rankings); cột hẹp, tối đa 28px, ở giữa ô ngày; ngày không có số liệu là một vạch xám mờ. Một ngày dữ liệu trong khoảng 30 ngày là một cột hẹp giữa 30 ô, không còn cột khổng lồ. Nhãn ngày cách nhau tối thiểu 56px, luôn có ngày đầu và ngày cuối; tooltip theo cột, chạm cũng hiện.
- "Chi phí / Token" là nút phân đoạn vuông (SegmentedButtons), không viên thuốc.
- Bảng tự dựng (vài dòng, nên không dùng DataTable): đầu cột không bao giờ gãy giữa chữ (`whitespace-nowrap`), cột số vừa nội dung, cột cuối "Tỷ trọng" là thanh có số % và nhận phần còn lại, nên không còn khoảng trống rộng ở cuối (lấy từ Tremor). Dòng tên có ô biểu tượng theo cách nhóm (người, agent, công cụ, mô hình, ngày). Dưới 768px mỗi dòng là một thẻ.
- Trạng thái rỗng có biểu tượng thay vì một câu trong khung.

**Tổng quan, Nơi chạy, Skill** (`overview.tsx`, `places.tsx`, `skills.tsx`, `bits.tsx`). Ảnh: `truoc/tongquan-d-1536-1ngay.png`, `sau/ai-tongquan-1536.png`, `sau/ai-noichay-1536.png`. Tiêu đề từng mục (Agent, Runner, Dịch vụ mô hình, Dùng ngoài lượt chạy) có ô biểu tượng màu (cách OpenRouter dùng biểu tượng cho từng loại); trạng thái rỗng có ô biểu tượng 40px thay vì chỉ một dòng chữ. Bảng dịch vụ: cột "Mô hình" liệt kê tên các mô hình, lấp phần trống cuối hàng. Giữ nguyên ngăn agent, runner, dịch vụ, bảng giá, thêm agent (đã theo khung ngăn chung).

**Mẫu in** (`print/templates.tsx`). Ảnh: `truoc/mau-in-1536.png`, `sau/in-ds-1536.png`, `sau/in-tim-1536.png`, `sau/in-ds-390.png`. Chưa làm lưới thẻ có ảnh trang như PandaDoc và Office: ảnh phải sinh bằng LibreOffice cho 43 loại, nặng, và ngăn mẫu đã cho xem trước thật. Chọn: bảng một dòng mỗi loại (đúng việc "mỗi loại in bằng mẫu nào"), biểu tượng tệp Word xanh dương và Excel xanh lá bằng token tông, ở 390 thẻ có biểu tượng tệp bên phải. Không thêm biểu tượng giống hệt trên 40 dòng (nguyên tắc 4).

**Ngăn mẫu, Tải mẫu mới** (`template-drawer.tsx`, `upload-drawer.tsx`). Giữ khung ngăn chung: xem trước PDF chiếm phần lớn, hàng In thử, Tải về, Thay tệp, công tắc mặc định. Ảnh: `sau/in-ngan-2-mau-1536.png`, `sau/in-tai-mau-1536.png`, `sau/in-tai-mau-390.png`, `sau/in-ngan-mau-390.png`. Không đổi mã ở vòng này.

**Thẻ dữ liệu** (`print/tags.tsx`). Ảnh: `truoc/the-1536.png`, `sau/in-the-390.png`. Mỗi nhóm thẻ (Công ty, Chứng từ, Dòng, Phần thêm) có ô biểu tượng riêng; dấu chép xanh lá; ở 390 bảng ba cột bị cắt phải cuộn ngang nên đổi thành danh sách thẻ: thẻ, tên thường, ví dụ, bấm là chép.

**Nhật ký** (`print/log.tsx`). Ảnh: `sau/in-nhat-ky-1536.png`. Sáu nút lọc dạng nút bấm đổi thành một ô chọn (nhiều hơn bốn lựa chọn); cột việc đã làm có biểu tượng và màu theo nghĩa (tải lên xanh dương, sửa vàng, xoá đỏ, mặc định tím, in xanh lá); rỗng có biểu tượng.

**Đầu thư, Điều khoản, Tiêu đề in** (`catalogs/list-page.tsx`, danh mục dùng chung). Lỗi tìm thấy ở 390: thẻ in chữ thô "true". Sửa: ô có/không hiện tên trường khi có ("Là mẫu mặc định"), không hiện gì khi không. Ảnh: `truoc/daudthu-1536.png`, `sau/in-dau-thu-390.png`.

## Đối chiếu quy tắc

| Quy tắc | Kết quả |
| --- | --- |
| Không đoạn giải thích, không dòng phụ dưới ô | Đạt. Không thêm chữ mô tả; trạng thái rỗng chỉ một dòng. |
| Không dấu "·" | Đạt. Thẻ Mức sử dụng ở 390 dùng dấu phẩy. Đã quét `usage*.tsx`, `tags.tsx`, `log.tsx`. |
| Không nút viên thuốc | Đạt. "Chi phí / Token" đổi từ viên thuốc sang phân đoạn vuông; ô chọn bộ lọc của Nhật ký thay cho sáu nút. |
| Nhãn trạng thái không chấm, màu tươi | Giữ nguyên `StatusBadge` `dot={false}`; mỗi trạng thái runner một màu (Trực tuyến xanh lá, Mất kết nối vàng, Cần nâng cấp cam, Đã thu hồi đỏ). |
| Bảng có vạch cột mảnh | Bảng mới dùng `border-table-column-line`; DataTable giữ vạch riêng của nó. |
| Ô bảng căn giữa chiều cao (record-layout 30) | Đạt, không thêm `align-top`. Chữ ô 13px, đầu cột 12px, đệm 10px (quy tắc 22). |
| Không viền một phía, không lồng viền quá hai lớp | Đạt. Chỉ viền khung bảng và vạch cột giữa các ô (đường chia cột, không phải viền thẻ). Biểu đồ nằm trong một khung. |
| Chữ không gãy giữa từ, không tràn | Đạt. Ảnh ở 1536, 1280 (sidebar mở và đóng) và 390; `scrollWidth - innerWidth` bằng 0 ở mọi màn. Ở 390 tìm thấy và sửa: ba cột bảng thẻ dữ liệu bị cắt, "14,20 US $" gãy dòng. |
| Màu chỉ qua token | Đạt. `fill-chart-1`, `bg-chart-1`, `IconTile` tone, `text-tone-*-foreground`. Đã xem ở chế độ tối (`sau/ai-usage-1536-toi.png`, `sau/ai-noichay-1536-toi.png`). |
| Tablet và điện thoại kiểm bằng chạm | Chụp ở 390 với `hasTouch` và `isMobile`. Nút phân đoạn, ô chọn cao tối thiểu 44px theo quy tắc chạm sẵn có. Chưa chụp 768 và 1024. |
| Chữ qua locale vi-VN, en-US, zh-CN | Đạt: khoá mới `aiDesk.usage.viewBy`, `byDay`, `kpi.*`, `columns.share`. |

## Việc người dùng làm ở đây

Không bám vào cái đang có: mỗi màn bắt đầu từ việc người ta đến để làm, rồi mới xét từng phần đang có (giữ, dời, bỏ).

**Mẫu in.** Việc: 1) xem chứng từ in ra trông thế nào, 2) thay bằng mẫu Word/Excel của công ty, 3) chọn mẫu mặc định, 4) tìm một loại chứng từ. Họ phải NHÌN thấy bản in, không phải đọc tên. Mẫu: PandaDoc, Jotform, Canva (lưới ảnh trang đầu). Làm: lưới thẻ, mỗi thẻ là trang đầu của mẫu đang dùng (máy chủ dựng một lần cho mỗi bản, `GET print/templates/:id/thumbnail`, dữ liệu mẫu, LibreOffice rồi `pdftoppm`, lưu đĩa, xếp hàng từng việc một, ảnh chỉ tải khi thẻ gần màn hình). Giữ: ô tìm, lọc "Tất cả/Mẫu riêng/Mẫu chuẩn", nhóm Chứng từ/Báo cáo có icon màu, "n mẫu", icon Word xanh/Excel xanh lá, "Tải mẫu mới", bấm thẻ mở ngăn. Dời: kiểu bảng thành nút "Danh sách" (nhớ lựa chọn trong trình duyệt). Bỏ: cột "Số mẫu" (thành chữ "2 mẫu" cạnh tên), cột "Đang dùng" khi không ai có mẫu riêng.

**Ngăn mẫu.** Việc: xem bản in thật, thử in, tải về, thay tệp, đặt mặc định, xoá. Xem trước nằm đầu ngăn; nút và danh sách "Các mẫu của loại này" ngay dưới. Sửa hai lỗi gặp khi bấm thật: tải lên xong ngăn hỏi "Bỏ các thay đổi?" (nay form báo lưu xong thì rời không hỏi) và xoá xong gọi lại mẫu đã xoá làm 404 (nay làm mới mọi thứ trừ mẫu vừa xoá).

**Tải mẫu mới.** Việc: chọn loại, chọn tệp, đặt tên, tải lên; xong thấy ngay bản in của mẫu mới. Giữ ba ô, tên tự điền từ tên tệp; sau khi lưu mở thẳng ngăn của mẫu mới.

**Thẻ dữ liệu.** Việc: tìm thẻ để dán vào mẫu Word, chép. Giữ chọn loại, nhóm thẻ có icon màu, nút chép trên từng thẻ; điện thoại dùng danh sách thẻ bấm là chép.

**Nhật ký.** Việc: ai đã tải, đổi, xoá mẫu hoặc in gì, lúc nào. Một ô chọn loại việc thay sáu nút lọc; icon màu theo việc.

**Đầu thư, Điều khoản, Tiêu đề in.** Việc: thêm một mục, sửa, ngừng dùng. Giữ trang danh mục chung của hệ thống (cùng một kiểu với các danh mục khác); sửa thẻ điện thoại không in chữ "true".

**AI Tổng quan.** Việc: bật/tắt agent, chọn agent mặc định, thấy ai đang hết hạn mức. Cảnh báo đầu trang, ba ô số, bảng agent có công tắc; thêm agent ở nút cạnh tiêu đề.

**Nơi chạy.** Việc: runner nào đang trực tuyến, thu hồi/xoá một runner, thêm dịch vụ mô hình. Bảng runner có trạng thái màu; cột "Mô hình" của dịch vụ liệt kê tên mô hình thay cho số.

**Skill.** Việc: xem skill nào có, nhập hoặc tạo mới. Giữ bảng, thêm icon theo loại.

**Mức sử dụng.** Việc: tốn bao nhiêu trong khoảng thời gian, ai/agent/mô hình nào tốn nhất, đặt giá. Một hàng lọc; bốn ô số; biểu đồ theo ngày trục ngày đủ khoảng; bảng "Xem theo" có cột tỷ trọng; "Bảng giá" ở hàng lọc.
