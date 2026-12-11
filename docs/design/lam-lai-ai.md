# Làm lại UI/UX cụm AI: thiết kế bước 1 (2026-12-12)

Luật chung: [lam-lai-man-cai-dat-brief.md](lam-lai-man-cai-dat-brief.md). Ảnh hiện trạng và mẫu: `storage/ui-workflow/lam-lai-ai/` (tên `hien-trang-<rộng>-<màn>.png`, mẫu ở `mau/`). Khung vẽ tĩnh: `storage/ui-workflow/lam-lai-ai/khung.html`. Chưa sửa dòng mã nào.

## 0. Kết luận ngắn

Cả cụm là của plugin `@nocobase/app-plugin-agents`. Trang của plugin **không import được từ ứng dụng** (gói chỉ xuất `client`, `client/chat`, `client/kit`, `client/profile`, `client/runs`, `client/config`, `client/routes`; các trang `pages/*` không xuất). Vì vậy "thay cả trang" nghĩa là **viết lại trang từ đầu** trên các hook trong `client/kit`, và không đưa ra thay thế nào ở đây: mỗi trang viết lại là một bản copy phải gộp tay sau mỗi lần nâng plugin.

Thiết kế dưới đây chỉ dùng năm đường không phải viết lại trang:

1. **Lời dịch** (`overrides['@nocobase/app-plugin-agents']` trong `client/locales/agents-vi.ts`): sửa chữ sai nghĩa, rút gọn đoạn dài. Giá nâng cấp: thấp, đã có test `agents-vi-words.test.ts` và quy trình trong `agents.md`.
2. **Khung của ứng dụng quanh trang plugin**: dải tab AI (`PAGE_TABS` trong `client/lib/page-tabs.ts`) là của ứng dụng, nên thứ tự tab, tên tab, đường dẫn kèm tham số, và một **dải "Bắt đầu"** đặt dưới dải tab đều làm được mà không động plugin. Giá: không có, trừ phần dải "Bắt đầu" gọi API của plugin (xem mục 1).
3. **CSS** ở cuối `client/styles.css` nhắm vào `data-slot` của shadcn (`table`, `dialog`…): đường kẻ dọc cho bảng, cỡ hộp thoại. Giá: trung bình-thấp, như phần chọn agent đã làm: mỗi lần nâng plugin mở lại màn ở 1440 và 390.
4. **Slot và bộ vẽ công cụ** của khung trò chuyện: `slots.emptyState`, `toolRenderers`. Giá: thấp, là API công bố của plugin.
5. **Option** `agents({...})`: không cần đổi gì.

Những điều **chỉ sửa được bằng thay trang** (ghi thẳng, không đề xuất làm): bộ lọc "Tất cả: Nhóm" của Mức sử dụng (nhóm theo dự án, ứng dụng này không có dự án), bố cục hộp thoại Thêm dịch vụ mô hình, danh sách 20 công cụ lập trình trong hộp thoại Thêm runner, ba mục của trang Agent cá nhân dành cho người không có runner, thanh lọc dạng viên thuốc ở danh sách cuộc trò chuyện, dòng đỏ "Chưa có agent…" của khung trò chuyện (màu do plugin quyết).

## 1. Luồng chính và chỗ vấp hiện nay

Người dùng thật là chủ công ty, không phải lập trình viên. Bốn việc, và hiện trạng đã làm thử trên dev (1440 và 390, tài khoản quản trị; dev chưa có runner, dịch vụ mô hình hay agent nào, đúng như người mới):

| Việc                       | Hiện nay phải làm                                                                                                                                                                        | Vấp                                                                                                                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nối runner lần đầu         | Cài đặt hệ thống › AI. Mở vào tab Agent (trống), phải đoán sang tab Runner, bấm Thêm runner                                                                                              | Tab đầu là Agent nhưng việc đầu tiên là Runner; hộp thoại Thêm runner dài hai đoạn cảnh báo trùng nhau, 20 ô công cụ, ở 1440×900 nút "Tạo lệnh cài đặt" bị cắt mép dưới; sau khi chạy lệnh trên máy kia còn phải đăng nhập Claude/Codex ở đó, màn không nói |
| Bật agent cho ai dùng      | Hai nơi riêng nhau: (a) tab Agent, cột "Ai có thể trò chuyện" (theo vai trò); (b) Vai trò › Quyền › Trợ lý AI › "Dùng trợ lý AI". Cổng thật là (b); nhân viên thiếu (b) thì (a) vô nghĩa | Người dùng không biết có (b). Chưa đặt "Agent mặc định của nhóm" thì mỗi nhân viên phải tự chọn agent ở mỗi cuộc trò chuyện                                                                                                                                 |
| Xem ai dùng bao nhiêu tiền | Tab Mức sử dụng, mặc định "Nhóm bởi Agent"                                                                                                                                               | Câu hỏi là "ai", màn trả lời "agent nào". Cột cuối "Chi phí dự kiến" ở 390 nằm ngoài khung. Runner chạy bằng gói thuê bao Claude/ChatGPT không có giá nên cột này luôn "—", không có chữ giải thích                                                         |
| Hỏi một câu, đọc trả lời   | ✦ trên đầu trang mở khung bên phải (1440) hoặc phủ cả màn (390)                                                                                                                          | Khung trống nói "Agent có thể giúp gì cho bạn?" mà không gợi ý hỏi gì; kết quả của công cụ báo cáo hiện thẻ công cụ thô; chưa thấy được câu trả lời thật vì không có model (xem mục 7)                                                                      |

## 2. Thiết kế chung cho cả cụm

### 2.1 Thứ tự và tên tab

Dải tab (ứng dụng sở hữu, `PAGE_TABS.ai`) hiện là `Agent, Mô hình, Runner, Skill, Mức sử dụng`. Đổi thành `Agent, Runner, Mô hình, Skill, Mức sử dụng`: Runner đứng trước Mô hình vì đường chính của chủ là runner đăng nhập gói thuê bao; đường mô hình là API key tính tiền theo token. Agent vẫn là tab đầu, nên đường dẫn `/settings/agents` và quyền trang giữ nguyên. Tên tab "Mô hình" đổi thành **"Dịch vụ mô hình"** (đúng tên trang). Cơ chế: `PAGE_TABS` và khoá `pageTabs.ai.*` trong locale ứng dụng. Giá nâng cấp: không.

Chỉ tab "Mức sử dụng" đổi đích: trỏ tới `/settings/usage?groupBy=person` (tham số `groupBy` của plugin, giá trị `person`, đọc từ `USAGE_GROUP_BYS`). Cần thêm `search` tuỳ chọn cho một mục của `PAGE_TABS` (mã ứng dụng, nhỏ). Người đổi lại nhóm thì URL đổi như cũ.

### 2.2 Dải "Bắt đầu" (mới, của ứng dụng)

Đặt dưới dải tab, trên tiêu đề trang, **chỉ hiện cho người có quyền quản lý AI** và **chỉ khi còn bước chưa xong**; xong hết thì biến mất (không thu gọn, không "n mục" gập). Bốn bước, mỗi bước đã tick hay chưa là số liệu thật:

1. **Nối runner** (hoặc, ở tab Dịch vụ mô hình, thêm một dịch vụ): xong khi có ít nhất một runner online hoặc một dịch vụ mô hình bật. Nút "Thêm runner" mở đúng hộp thoại của plugin.
2. **Bật agent và đặt agent mặc định của nhóm**: xong khi có agent đang bật và "Agent mặc định của nhóm" khác "Không có" (hoặc có dịch vụ mô hình với model trò chuyện mặc định, vì khi đó agent là `online`).
3. **Cho người dùng quyền "Dùng trợ lý AI"**: xong khi có ít nhất một vai trò giữ quyền `erp.assistant` · `use` và có người mang vai trò đó. Nút mở Vai trò › Quyền (liên kết thật).
4. **Thử hỏi một câu**: nút mở khung ✦; tick khi tài khoản này từng có một cuộc trò chuyện.

Mỗi bước một dòng: số, tên việc, một câu mô tả, trạng thái (chữ "Xong" hoặc "Chưa" với màu trạng thái tươi riêng, không chấm), một nút. Điện thoại: bốn dòng xếp dọc, nút cạnh dưới.

Cơ chế và giá: đây là mã ứng dụng, không đụng plugin. Bước 1, 2 đọc các điểm cuối công bố của plugin (`/api/agents/runners`, `/api/agents/agents`, `/api/agents/models/services`…, tên đúng lấy từ `/api/swagger`) qua `useAgentsApi` của `client/kit`; bước 4 đọc danh sách cuộc trò chuyện. Bước 3 cần **một route đọc mới của ứng dụng** (`GET /api/aiAssistant/setup`, quyền `agents.agents` đọc, trả số vai trò và số người giữ `erp.assistant`), vì giờ không có API sẵn đếm điều này; kèm test 200/401/403. Giá khi nâng plugin: thấp, một test đọc các điểm cuối đó và so với swagger.

Không đưa dải này lên nếu chủ không duyệt route đọc mới: khi đó bỏ tick bước 3, chỉ để nút (một bước không tự biết xong là nửa vời, nên tôi khuyên làm đủ).

### 2.3 Bảng, hộp thoại, chữ

- **Đường kẻ dọc mảnh giữa các cột** cho bảng của plugin: CSS nhắm `[data-slot='table'] th + th, td + td { border-inline-start: 1px solid var(--color-table-column-line) }`, thu hẹp phạm vi bằng một thuộc tính `data-page-strip="ai"` mà khung ứng dụng đặt lên vùng nội dung của dải AI. Token `--color-table-column-line` đã có. Không đụng cài đặt cột: các bảng của plugin không có cài đặt cột, kéo rộng, xuất Excel nên không mất gì (bảng của plugin Agent, Runner, Mức sử dụng).
- **Chữ**: ba lớp lời dịch hiện có (`agents-vi-plugin.ts` sinh tự động, `plugins-vi.ts`, `agents-vi.ts` viết tay thắng). Mọi sửa dưới đây nằm ở `agents-vi.ts`. Bảng chữ mới ở mục 3 đến 8.
- **Màu trạng thái**: các nhãn "Khả dụng, Cần thiết lập, Phiên bản quá cũ, Phát hiện thất bại" và "online/offline" của plugin dùng token riêng của plugin. Bước dựng so lại với bảng màu `table.md` mục 4; nếu lệch, CSS ép bằng token `--status-*` theo `data-tone` giống phần agent picker. Chưa chắc làm được hết, ghi trong biên bản bước dựng.
- Không có "·" trong chữ mới; thẻ không viền một bên; không nút hình viên thuốc (xem hạn chế ở mục 7 cho chip lọc của danh sách trò chuyện).

## 3. Tab Agent (`/settings/agents`)

**Hiện trạng** (ảnh `hien-trang-1440-agents.png`, `-390-agents.png`): tiêu đề "Agent" lặp tên tab; mô tả nói "Agent điều phối giao từng bước…" (khái niệm không dùng trong ứng dụng này); khối "Agent từ runner" với nút "Thêm agent" và nhóm "Đã bật / Đã tắt"; thẻ "Agent mặc định của nhóm"; **bảng chỉ có hàng tiêu đề, không có dòng nào**, bên dưới là một đoạn dài giải thích (`howToAdd`), không có hộp trống có nút như tab Mô hình. Nút "Thêm agent" mở hộp thoại tên "Các mô hình khả dụng" (khác tên nút), nội dung "Không có Agent ở đây", nút "Thêm 0" cạnh "Đóng" hai lần.

**Chưa nhìn được**: bảng có dòng và ngăn chi tiết một agent (dev chưa có agent, không được nối runner thật). Đọc từ mã plugin: cột Agent, Thế mạnh, Ai có thể trò chuyện, Chạy ở đâu, Mức suy luận, Trạng thái; bấm dòng mở hộp thoại sửa với các tab chi tiết. Bước dựng kiểm các màn này bằng agent thật từ runner thử theo công thức của `agents.md` ("Test without an AI account").

**Thiết kế mới**

- Dải "Bắt đầu" (2.2) ở trên khi chưa xong.
- Chữ: tiêu đề giữ "Agent"; mô tả đổi thành "Agent là người trợ lý AI nhân viên chọn khi trò chuyện. Mỗi agent chạy bằng một công cụ lập trình (Claude Code, Codex) trên một runner." `emptyDescription` thành "Nối runner ở tab Runner, đăng nhập Claude Code hoặc Codex trên máy đó, rồi bấm Thêm agent." Hộp thoại đổi tên thành "Chọn mô hình để tạo agent"; nút "Thêm 0" thành "Thêm (0)" bị lẻ, để plugin tự đếm, chỉ sửa chữ.
- Cột "Ai có thể trò chuyện" giá trị "Mọi thành viên" đổi thành "Mọi người có quyền Dùng trợ lý AI", vì cổng thật là quyền đó (`chat-access.ts`). Cột không đổi chức năng.
- Chữ giải thích thẻ "Agent mặc định của nhóm": "Nhân viên mở trợ lý sẽ nói chuyện với agent này, không phải chọn." (bỏ câu dài về quyền).
- Bảng có đường kẻ dọc (2.3). Dòng không có thông tin phụ nào để áp `line-details.md` (đã đủ cột).

**Cơ chế và giá**: chữ = lời dịch (thấp); dải = ứng dụng (không); đường kẻ = CSS (trung bình-thấp). Phần bảng trống chỉ có hàng tiêu đề **không sửa được nếu không ẩn bảng bằng `:has()`**: không làm, vì `emptyTitle` đã có trong locale nhưng trang không dùng nó khi chưa có runner (ghi nhận, không vá).

## 4. Tab Runner (`/settings/runtimes`)

**Hiện trạng** (`hien-trang-1440-runners.png`, `-dlg-them-runner.png`): hộp trống đúng cách ("Chưa có runner nào được kết nối", nút Thêm runner). Hộp thoại "Thêm runner": đoạn cảnh báo 4 dòng ở đầu và một đoạn cảnh báo thứ hai gần như giống hệt sau lựa chọn "Dùng cho ai"; 20 ô công cụ (chỉ Claude Code và Codex được chọn sẵn và đang dùng); "Số lượt chạy cùng lúc tối đa" mặc định 3; mục gập "Nâng cao: giới hạn theo từng công cụ lập trình"; ở 1440×900 hộp cao hơn khung nhìn và nút Hủy / Tạo lệnh cài đặt bị cắt mép (ảnh); ở 390 hộp phủ cả màn.

**Chưa nhìn được**: bước sau khi bấm "Tạo lệnh cài đặt" (hiện lệnh, chờ runner nối), bảng runner có dòng (cột Tên, Trạng thái, Công cụ, Chia sẻ, Phiên bản, Lần cuối thấy), ngăn chi tiết. Lý do: tạo lệnh sinh mã đăng ký (sống 10 phút) và việc nối cần cài một runner thật; để bước dựng làm theo công thức không đăng nhập của `agents.md` nếu được duyệt.

**Thiết kế mới** (đã chốt cho phần chữ `connect.*` mà `agents-vi.ts` đã sở hữu):

- Đoạn mở đầu rút còn một câu: "Chạy lệnh dưới đây trên một máy riêng hoặc máy ảo đã cài Claude Code hoặc Codex. Runner có toàn quyền của người dùng chạy nó, nên đừng chạy trên máy làm việc chính." Xoá đoạn cảnh báo thứ hai (cùng ý). Hộp thấp đi khoảng 150px nên nút nằm trong khung ở 1440×900.
- "Công cụ lập trình": giữ nguyên 20 ô (không bỏ tính năng, không có cách ẩn mà không vá), thêm một câu dưới tiêu đề "Thường chọn Claude Code và Codex." và để hai ô đó tick sẵn như hiện nay.
- "Số lượt chạy cùng lúc tối đa" mặc định do plugin (3) giữ; đổi mô tả "Số việc runner làm cùng lúc. Một máy yếu nên để 1." (`agents.md` ghi runner VPS để 1).
- Sau lệnh: chữ trong hộp hiện lệnh (khi nhìn được ở bước dựng) thêm ba dòng việc phải làm trên máy đó: chạy lệnh, đăng nhập công cụ (theo `docs/guides/runner-vi.md` bước 3), chờ runner hiện "online" ở bảng. Chỉ chữ, đúng với hướng dẫn đã có, không thêm tính năng.
- Chỗ bảng runner có dòng: đường kẻ dọc; mỗi dòng đã có tên + máy + công cụ nên không thêm dải phụ.
- Điện thoại: hộp thoại phủ màn như hiện nay, nút "Tạo lệnh cài đặt" ghim đáy (plugin đã làm ở hộp thoại Thêm dịch vụ; kiểm lại).

**Cơ chế và giá**: chữ = lời dịch (thấp). Kích thước hộp = chỉ nhờ rút chữ; không dùng CSS chạm hộp thoại.

## 5. Tab Dịch vụ mô hình (`/settings/models`)

**Hiện trạng** (`-models.png`, `-dlg-them-dich-vu.png`, `-dlg-nha-cung-cap.png`): trống đúng cách, nút "Thêm dịch vụ". Hộp thoại: "Loại nhà cung cấp" (OpenAI, Anthropic, Google Gemini, DeepSeek, Alibaba Qwen, Moonshot Kimi, Ollama, Cohere, OpenAI-compatible), Tên, URL cơ sở, API key (ô ghi một chiều), "Kiểm tra kết nối", khối "Mô hình" với nút "Tìm nạp mô hình" và ô nhập ID tay, công tắc Đã bật.

**Vấn đề (chữ sai nghĩa)**: "Kiểm tra mô hình để kiểm tra kết nối." (vô nghĩa, là gợi ý cạnh nút "Kiểm tra kết nối"); "Tìm nạp" (lạ tai) cho "lấy danh sách"; "sắp xếp lại mô hình theo thứ tự kết quả tìm kiếm" (sai: là mô hình xếp hạng lại kết quả); "vectơ có kích thước" (là số chiều của vector); đoạn giải thích khối Mô hình 5 dòng trước khi có việc nào làm. Nhà cung cấp cho một công ty Việt: ô "Tên" để trống không gợi ý.

**Thiết kế mới (chữ)**: hint cạnh nút = "Thử gọi nhà cung cấp bằng API key này." ; "Tìm nạp mô hình" → "Lấy danh sách mô hình"; đoạn Mô hình = "Chọn mỗi mô hình dùng để làm gì: trả lời trò chuyện, hoặc phục vụ tìm kiếm (nhúng văn bản, xếp hạng lại kết quả). Chỉ cần chọn mô hình trò chuyện nếu bạn chỉ muốn trợ lý trả lời."; "ID mô hình" giữ. Giữ nguyên toàn bộ trường và thứ tự.

**Không sửa được**: bố cục hộp thoại (cả hai cột nằm một cột), không điền sẵn tên. Màn sau khi có dịch vụ (danh sách dịch vụ, chọn "mô hình trò chuyện mặc định") chưa nhìn được vì không được tạo API key; bước dựng xem bằng một dịch vụ giả cục bộ (OpenAI-compatible tới `127.0.0.1`, khoá giả) nếu chủ cho phép, xoá ngay sau đó. Nếu không duyệt thì chữ của màn đó chỉ sửa theo mã.

**Giá**: chữ thuần lời dịch (thấp).

## 6. Tab Skill (`/settings/skills`)

**Hiện trạng** (`-skills.png`, `-dlg-skill-moi.png`): trống đúng cách, nút "Nhập" và "Skill mới". "Skill mới" là một **trang** ba cột: Tệp, SKILL.md (soạn), xem trước, nút Hủy / Tạo; mẫu `new-skill` đã có chữ Việt; chú thích dưới nói tên trong front matter là tên thư mục, đổi nó là đổi tên Skill. Mô tả của trang: "Đính kèm các giá trị mặc định của nhóm trên toàn cầu hoặc vào một dự án hoặc thư mục làm việc" (không hiểu được; ứng dụng không có "dự án").

**Thiết kế mới**: chỉ chữ. Mô tả: "Skill là một tập hướng dẫn viết sẵn để agent làm đúng một việc lặp lại, ví dụ cách rà hoá đơn mua quá hạn. Chưa cần thì bỏ qua." Nút "Nhập" kèm tooltip? Không có cơ chế; đổi chữ thành "Nhập Skill" nếu đúng nghĩa (kiểm ở bước dựng: nhập từ tệp .zip hay thư mục). Tab giữ vị trí gần cuối, không ẩn. Bố cục ba cột giữ nguyên; ở 390 xếp dọc (kiểm ở bước dựng, chưa chụp).

**Giá**: lời dịch (thấp).

## 7. Tab Mức sử dụng (`/settings/usage`)

**Hiện trạng** (`-usage.png`, `-usage-gia.png`, `hien-trang-390-usage.png`): khoảng ngày 30 ngày, ba bộ lọc ("Tất cả: Nhóm", "Tất cả Agent", "Mọi người"), "Nhóm bởi Agent", bảng 7 cột (Agent, Lượt chạy, Thời lượng, Đầu vào, Đầu ra, Đọc từ bộ nhớ đệm, Ghi vào bộ nhớ đệm, Chi phí dự kiến), hàng "Tổng cộng". Tab con "Giá" liệt kê 20 công cụ dạng gập (mỗi cái mở ra bảng giá model). Ở 390: bộ lọc xếp thành 4 hàng, bảng tràn ngang và cột tiền nằm ngoài.

**Vấn đề với việc "ai dùng bao nhiêu tiền"**: mặc định gộp theo agent; "Nhóm" vô nghĩa ở đây; "Đầu vào / Đầu ra / bộ nhớ đệm" là chữ dịch máy của token và cache; chi phí "—" không giải thích (runner gói thuê bao không có giá theo token, nên không có tiền để tính; chỉ đường dịch vụ mô hình có giá khi đã nhập ở tab Giá).

**Thiết kế mới**

- Tab dẫn tới `?groupBy=person`: mở ra là "Ai đã dùng bao nhiêu" (cột đầu là người).
- Chữ cột: "Lượt chạy", "Thời lượng", "Token vào", "Token ra", "Token đọc từ cache", "Token ghi vào cache", "Chi phí dự kiến". Tiêu đề "Mức sử dụng AI" giữ; mô tả "Mỗi người, mỗi agent đã dùng bao nhiêu token và chi phí dự kiến theo bảng giá ở tab Giá." Thêm dòng chú dưới bảng khi cột chi phí toàn "—": "Runner đăng nhập gói thuê bao Claude hoặc ChatGPT không tính tiền theo token nên không có chi phí ở đây. Chi phí chỉ hiện cho dịch vụ mô hình có nhập giá ở tab Giá." Chú thích này là chữ cố định trong locale (`usage.costHint`) nếu plugin có khoá; nếu không có khoá thì đặt trong dải ngay dưới dải tab ở trang này (ứng dụng sở hữu), ẩn khi có dòng nào có chi phí.
- "Nhóm" (bộ lọc): không ẩn được; giữ.
- 390: bộ lọc cho tràn ngang thành hàng cuộn (CSS trên `data-page-strip="ai"`), bảng cuộn ngang trong khung; cột đầu (người) dính trái. Cột chi phí vẫn nằm xa; chấp nhận.
- Đường kẻ dọc (2.3); các nút lọc ngày/ chọn đã có sẵn nên giữ; xuất Excel không có trong plugin và không thêm (không bịa nút).

**Thay trang?** Một trang Mức sử dụng tự viết, đặt cột tiền trước và gộp theo người, sẽ tốt hơn hẳn nhưng phải viết lại biểu đồ, bảng, lọc, tab Giá trên `useAgentsApi`. Tôi **không** đề xuất.

## 8. Khung trò chuyện: nút ✦, khung bên, trang `/chat`

**Hiện trạng** (`-chat-panel.png`, `-chat-trang.png`, `hien-trang-390-chat-panel.png`, `-390-chat-trang.png`): ✦ (biểu tượng robot) trên đầu trang, đã ẩn với người không có quyền. Khung phải 420px ở 1440 (ngăn kéo/toàn màn ở 390), đầu khung: Cuộc trò chuyện mới, sửa, lịch sử, mở ra trang riêng, đóng. Giữa khung biểu tượng robot, câu "Agent có thể giúp gì cho bạn?" và dòng gợi ý chung chung. Đáy: dòng **đỏ** "Chưa có agent hay mô hình nào để trò chuyện. Quản trị viên thêm dịch vụ mô hình…" kèm liên kết "Mở cài đặt Agent", ô nhập, "Chọn agent". Trang `/chat`: cột trái danh sách (tìm, chip Tất cả / Cần tôi 0 / Đang tiến hành 0, Đã lưu trữ), phải cuộc trò chuyện; ở 390 chỉ một cột.

**Chưa nhìn được và không thể tự kiểm**: một cuộc trò chuyện có câu trả lời (cần model hoặc runner đã đăng nhập tài khoản AI, đều cấm ở đợt này), thẻ công cụ báo cáo, bộ chọn agent có dữ liệu (đã có ảnh cũ ở `storage/ui-workflow/agent-panel-ux/`), lịch sử. Mọi thiết kế đọc câu trả lời dưới đây kiểm được chỉ bằng ví dụ giả (test với dữ liệu mẫu) cho đến khi có model thật.

**Thiết kế mới**

1. **Khung trống có gợi ý** (`agents.slots.emptyState`, nhận `{ agentId, insertText }`): ba hoặc bốn câu hỏi mẫu **lấy từ danh sách báo cáo AI đọc được** (`AI_REPORTS` trong `server/ai-reports/catalog.ts`, tên tiếng Việt ở `catalog-words.ts`), ví dụ "Hoá đơn mua nào đang quá hạn trả?", "Doanh thu và chi phí tháng này?". Chỉ hiện cho người giữ quyền xem báo cáo kế toán (`accounting.reports` · view), vì không có quyền đó mọi câu trả lời bị từ chối. Bấm một câu chỉ **điền vào ô nhập** (`insertText`), người dùng bấm gửi; không tự gửi. Câu hỏi mẫu lấy từ một hàm đọc catalog trên server hoặc một danh sách tĩnh có test đối chiếu catalog (chốt khi dựng; ưu tiên danh sách tĩnh có test để không thêm route).
2. **Câu đỏ "Chưa có agent hay mô hình nào"**: đổi chữ cho đúng cả hai người đọc: "Trợ lý chưa được thiết lập. Hãy báo quản trị viên, hoặc nếu bạn là quản trị viên: Cài đặt hệ thống › AI." Bỏ lặp dài; liên kết "Mở cài đặt Agent" đổi thành "Thiết lập trợ lý". Màu đỏ là của plugin, **không sửa**: chấp nhận (chỉ người đang thử trợ lý lúc chưa thiết lập mới thấy, vì ✦ ẩn với người không có quyền).
3. **Chọn agent**: khi đã đặt agent mặc định của nhóm (bước 2 của dải "Bắt đầu"), ô hiện đúng tên agent thay vì "Chọn agent". Phần bộ chọn đã sửa (`agents.md`, mục "Agent picker") giữ nguyên.
4. **Đọc kết quả báo cáo**: mỗi công cụ `accounting_*` (27 mục) đăng ký một thẻ bằng `agents.toolRenderers.add({ name, component })` (danh sách tên sinh từ catalog): thẻ gập đóng sẵn, một dòng "Đã đọc: tên báo cáo, kỳ, N dòng" và khi `truncated` hiện một câu "Chỉ lấy 200 dòng đầu, hãy hỏi lại với kỳ ngắn hơn hoặc lọc thêm" lấy từ trường `hint` của kết quả; mở ra mới thấy JSON gốc. Thẻ này thay thẻ thô, không thay lời đáp của agent. Chỉ kiểm được bằng test với kết quả mẫu.
5. **Từ ngữ**: chip "Cần tôi" → "Chờ tôi xử lý" (là agent đang chờ người xác nhận); trang `/chat` tiêu đề "Cuộc trò chuyện của tôi" giữ. Chữ "Agent" ở "Chọn agent", "Tin nhắn cho Agent" giữ chữ agent thường theo luật.
6. **Điện thoại**: khung chiếm cả màn như nay; hàng "Gợi ý" (mục 1) cuộn dọc trong vùng giữa, không đẩy ô nhập; ô nhập và nút gửi giữ trong khung nhìn khi bàn phím mở (plugin có `use-keyboard-fit`).

**Không sửa được nếu không vá hoặc thay trang** (đã ghi ở `agents.md`): menu chọn agent là popover che đỉnh ô nhập; mô tả agent bị cắt hai dòng; lỗi 403 hiện câu chung "Kết nối bị gián đoạn"; chip lọc của danh sách trò chuyện dạng viên thuốc (luật cấm; CSS nhắm theo lớp `rounded-full` quá lỏng nên không làm). Ghi lại để chủ biết.

**Cơ chế và giá**: slot `emptyState` và `toolRenderers` là API công bố (giá thấp; kiểm khi nâng: tên tool, kiểu `AIToolRendererProps`); chữ = lời dịch (thấp).

## 9. Cài đặt cá nhân › Agent (`/me/agent`)

**Hiện trạng** (`-personal.png`): bốn thẻ: Agent mặc định của tôi (chọn agent, "Mặc định hệ thống"), "Mức độ suy luận" (cần cho kỹ thuật viên, không cho nhân viên bán hàng), "Runner tôi đã thêm" (chữ "môi trường" thay cho runner; nhân viên thường không có quyền thêm runner nên thẻ này luôn trống kèm câu bảo liên hệ quản trị viên), "Mức sử dụng của tôi" (lượt chạy, token, chi phí dự kiến 30 ngày).

**Thiết kế mới**: chỉ chữ, vì ẩn thẻ cần thay trang `agentPreferences` (viết lại: `DefaultAgentPreference` có xuất, ba thẻ còn lại phải dựng lại từ `useAgentsApi`, **không đề xuất**). Sửa: "Runner tôi đã thêm": "Runner là máy chạy agent. Nhân viên thường không cần thẻ này." (một câu rõ ràng thay vì để thẻ trống làm người ta lo); "môi trường" → "runner"; "Mức suy luận" thêm câu "Mức cao trả lời kỹ hơn nhưng chậm và tốn token hơn; để mặc định nếu không chắc." "Mức sử dụng của tôi": thêm "token" ghi đúng chữ, chi phí "—" có chú thích giống mục 7. Bốn thẻ cùng kiểu thẻ, không đường viền một bên (đúng sẵn).

**Giá**: lời dịch (thấp). Nếu chủ muốn ẩn hai thẻ cho nhân viên thường, đó là quyết định riêng (thay trang), nói ở mục 11.

## 10. Trạng thái trống, lỗi, đang tải (cả cụm)

| Màn                    | Trống                                                       | Lỗi                                                                                  | Đang tải                                          |
| ---------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Agent                  | bảng chỉ tiêu đề + câu hướng dẫn (chữ mới)                  | `agents.loadFailed` "Không thể tải các Agent" của plugin, có thử lại                 | khung xương của plugin (`AgListSkeleton`)         |
| Mô hình, Runner, Skill | hộp trống + nút của plugin (giữ)                            | như trên                                                                             | như trên                                          |
| Mức sử dụng            | "Không có hoạt động nào trong giai đoạn này." + chú chi phí | như trên                                                                             | như trên                                          |
| Dải "Bắt đầu"          | không hiện khi xong                                         | hiện một dòng "Không đọc được trạng thái, thử lại" với nút Thử lại; không chặn trang | không hiện (không nhấp nháy; hiện khi có dữ liệu) |
| Khung trò chuyện       | gợi ý (mục 8.1)                                             | câu đỏ của plugin (mục 8.2)                                                          | của plugin                                        |

Đổi tab, mở hộp thoại dưới 100 ms: các màn là trang của plugin đã tải một lần (`withPlugin` nạp lười; lần mở đầu của `/settings/agents` đo được ~9,4 s trên dev lạnh lúc nạp trang, sau đó đổi tab 1,4 đến 2,5 s kể cả 1,2 s chờ trong script, chưa phải số đo thật của một lần bấm). **Phải đo lại ở bước dựng** bằng thời gian từ bấm đến vẽ xong; nếu trên 100 ms, nạp trước mã của năm tab khi mở một tab đầu (ứng dụng dùng `componentLoader` của route, có thể gọi tải trước ở dải tab).

## 11. Giữ nguyên

Đường dẫn và tên route của năm tab và `/me/agent`, `/chat`; quyền `agents.*` và `erp.assistant`; cổng `chat-access.ts`; hộp "Thêm runner" với ô "Dùng cho ai" Cá nhân/Dùng chung, 20 công cụ và số lượt chạy; form Thêm dịch vụ mô hình và các trường; bộ chọn agent đã sửa; ô nhập, đính kèm, phím Enter; khung bên và ✦ đã gắn quyền; bố cục ba cột của Skill mới; toàn bộ tab Giá của Mức sử dụng. Không thêm nút, luồng nào mà phần mềm không làm thật (dải "Bắt đầu" chỉ đưa người đến những chỗ có thật và đọc số liệu thật).

## 12. Cần chủ quyết trước khi dựng

1. **Duyệt route đọc mới `GET /api/aiAssistant/setup`** cho bước 3 của dải "Bắt đầu" (không có thì bỏ tick bước 3, chỉ giữ nút). Khuyến nghị: duyệt.
2. **Ẩn hai thẻ cá nhân cho nhân viên thường** (Runner tôi đã thêm, Mức suy luận) cần viết lại trang `/me/agent`. Khuyến nghị: không, chỉ sửa chữ.
3. **Cho phép bước dựng tạo thử một dịch vụ mô hình giả** (OpenAI-compatible trỏ `127.0.0.1`, khoá giả, xoá ngay sau đó) và/hoặc một runner không đăng nhập (công thức `agents.md`) để nhìn được các màn sau khi có dữ liệu? Không dùng khoá hay tài khoản thật. Khuyến nghị: cho, nếu không các màn đó chỉ sửa theo đọc mã.
4. Thứ tự tab mới `Agent, Runner, Mô hình, Skill, Mức sử dụng` và đích `?groupBy=person` của tab Mức sử dụng (mục 2.1).

## 13. Thứ tự dựng đề nghị (bước 2, sau khi duyệt)

1. Lời dịch: mục 3 đến 9 (một lượt trong `agents-vi.ts`, kèm test từ ngữ có sẵn).
2. Dải tab: thứ tự, tên, `?groupBy=person`, thuộc tính `data-page-strip`; CSS đường kẻ dọc và cuộn bộ lọc ở 390.
3. Dải "Bắt đầu" và route đọc (nếu duyệt), test 200/401/403.
4. Slot gợi ý và thẻ công cụ báo cáo, test với dữ liệu mẫu.
5. Mở lại cả cụm ở 1440, 1024, 768, 390; sau mỗi lần nâng plugin chạy lại danh sách kiểm trong `agents.md`.

## 14. Mẫu tham khảo

Chụp ở `storage/ui-workflow/lam-lai-ai/mau/`. Giới hạn trung thực: không đăng nhập sản phẩm nào của bên thứ ba, nên các ảnh là **trang tài liệu công khai có ảnh màn hình sản phẩm**, không phải chính màn cài đặt. ERPNext cục bộ không có mô-đun AI, chỉ dùng làm mẫu cho cách xếp quyền.

| Mẫu                                                                          | Điều lấy                                                                                               | Dùng ở                                                            |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| GitHub Copilot, quản lý chính sách tổ chức (`github-copilot-chinh-sach.png`) | Bật/tắt tính năng và mô hình theo từng dòng một cạnh chính sách; các bước đánh số đi từ trên xuống     | Dải "Bắt đầu" một dòng một việc, nút ở đuôi dòng                  |
| GitHub Copilot, theo dõi lượt dùng (`github-copilot-muc-dung.png`)           | "Nhóm theo" mô hình và khoảng thời gian, biểu đồ cột chồng trên bảng, tải CSV                          | Mức sử dụng gộp theo người, giữ biểu đồ trên bảng                 |
| Vercel AI Gateway, BYOK (`vercel-ai-gateway-byok.png`)                       | Khoá nhà cung cấp tự mang, công tắc có đoạn giải thích hệ quả và hộp xác nhận nêu rõ phí trước khi tắt | Thêm dịch vụ mô hình: chữ nêu hệ quả, một công tắc                |
| Vercel AI Gateway, Observability and Spend (`vercel-ai-gateway-usage.png`)   | Đầu trang là số dư và chi tiêu gần đây; chi tiêu gộp được theo người dùng, mô hình, nhà cung cấp       | Mức sử dụng gộp theo người; chú thích chi phí "—"                 |
| Linear, Agent platform (`linear-agents.png`)                                 | Agent hiện như đồng đội trong thuộc tính của việc, giao bằng chọn tên                                  | Chọn agent mặc định của nhóm; khung trò chuyện không bắt chọn lại |
| ERPNext, Role Permissions Manager (`erpnext-role-permission.png`)            | Trang quyền có khối "Quick Help" giải thích từng loại quyền ngay trên màn                              | Chữ giải thích quyền "Dùng trợ lý AI" ở bước 3                    |
| ERPNext, Integrations (`erpnext-integrations.png`)                           | Trang tích hợp xếp theo nhóm có tên, không dải thanh gập                                               | Chỉ để đối chiếu: ứng dụng này đã có dải tab chung                |

Chưa lấy được Odoo (trả 403) và Notion (404); ảnh Stripe (`stripe-usage.png`) chụp được nhưng chỉ là trang giới thiệu, không dùng. Mẫu Linear và Vercel chủ yếu cho bố cục và chữ. Nếu chủ muốn mẫu từ chính sản phẩm đã đăng nhập, cần chủ cấp tài khoản xem.
