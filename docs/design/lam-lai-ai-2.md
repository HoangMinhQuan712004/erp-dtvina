# Làm lại khu AI lần hai: thiết kế (2026-12-12, chờ chủ duyệt, chưa sửa dòng mã nào)

Luật chung: [lam-lai-man-cai-dat-brief.md](lam-lai-man-cai-dat-brief.md). Lần làm trước (chủ không ưng): [lam-lai-ai.md](lam-lai-ai.md). Ảnh hiện trạng: `storage/ui-workflow/ai-chu-che/1.png` đến `5.png`. Bản phác: `storage/ui-workflow/lam-lai-ai-2/` (`trang-dau`, `trang-dau-chua-xong`, `noi-chay`, mỗi cái có `-1440.png` và `-390.png`; nguồn `*.html` và `khung.css`, dữ liệu là minh hoạ).

## 0. Kết luận

Làm khu AI thành bốn trang của chính ứng dụng, thay trang của plugin bằng `routeComponentOverrides` và đọc dữ liệu qua API công bố của plugin (đã đối chiếu `/api/swagger` trên dev, đủ cho mọi thứ trong danh sách giữ lại). Bốn tab: **Tổng quan** (câu trả lời "dùng được không, ai dùng, tốn bao nhiêu" cộng danh sách agent), **Nơi chạy** (Runner và Dịch vụ mô hình, hai bảng trên một trang), **Skill**, **Mức sử dụng** (một trang, bảng giá mở bằng ngăn kéo). Khung bốn bước "Bắt đầu" biến thành một danh sách "Việc còn lại" chỉ hiện khi còn việc, và chỉ nằm trong trang Tổng quan.

Lần trước kết luận "trang plugin không import được nên chỉ bọc". Kết luận đó đúng nhưng bỏ sót đường thứ hai, và cụm kỹ thuật vừa làm ([lam-lai-ky-thuat.md](lam-lai-ky-thuat.md), `technical-screens.md`) đã chứng minh nó chạy: viết lại trang trong ứng dụng, đọc API HTTP của plugin, gắn vào đúng route bằng `routeComponentOverrides`. Cái giá là mỗi trang viết lại phải theo dõi hình dạng JSON của endpoint (có test hợp đồng), được nêu ở mục 8.

## 1. Hiện trạng: lỗi tìm thấy trên ảnh

Bảy lỗi chủ nêu đều đúng. Soát thêm:

1. Khung bốn bước lặp ở đầu cả năm tab, nút lúc có lúc không (tab Agent bước 2 không nút). Bước 1 đã "Xong" vẫn chiếm một dòng.
2. Tiêu đề lặp ba lần: tab "Agent", tiêu đề lớn "Agent" kèm mô tả, tiêu đề nhỏ "Agent từ runner".
3. Tab Agent: dòng đỏ/xám "Chưa có agent..." nằm dưới bảng đã có hai agent (chữ cố định của plugin); tên "Claude · Opus 5.5" có "·"; cột "Thế mạnh" cắt giữa chữ; "Chỉnh sửa" chiếm cả một cột; nút "Thêm agent" ở tiêu đề nhỏ còn ô chọn agent mặc định ở thẻ riêng, hai việc quản trị agent nằm cách nhau.
4. Tab Runner: "Trực tuyến 0/1" không nói 0/1 là gì (thực ra là số việc đang làm trên số việc tối đa); "77%" đứng một mình (là phần hạn mức đã dùng của Claude Code, không nhãn); chip hình viên thuốc, hai chip Claude Code và Codex khác màu mà không nói vì sao; "linux · x64"; một dòng bảng giữa trang trống.
5. Dịch vụ mô hình và Skill: ô trống viền đứt kiểu plugin, chữ căn giữa; "SKILL.md" và "Agent trực tuyến" là chữ của lập trình viên.
6. Mức sử dụng: tab Mức sử dụng | Giá nằm trong tab; ghi chú lơ lửng trên tiêu đề; "Tất cả: Nhóm" (nhóm theo dự án, ERP này không có); ngày "13 thg 11, 2026 – 12 thg 12"; trục dọc biểu đồ "0,03 US$" hai lần (làm tròn hai tick khác nhau thành cùng một số) và "0,0085"; cột "Chi phí dự kiến" bị cắt mép phải; cột tiền toàn "—" không giải thích.
7. Năm trang là của plugin, mỗi trang tự vẽ tiêu đề và khung riêng, ứng dụng chỉ bọc thêm dải tab, khung bốn bước và CSS, nên không giống trang Công ty hay Tình trạng hệ thống (chủ chấp nhận hai trang này).
8. Điểm chung của hai trang chủ chấp nhận, để làm chuẩn: đầu trang là ô biểu tượng, tiêu đề cỡ 20px, một dòng mô tả, nút hành động chính bên phải; dưới đó tab (Công ty) hoặc một dải kết luận có màu (Tình trạng hệ thống); thân là thẻ bo góc, mỗi thẻ có tiêu đề và mô tả một dòng, dòng chia bằng đường kẻ mảnh; một việc có một nút.
9. Nguyên nhân gốc: lần trước chỉ sửa phần bọc quanh, nên mỗi lỗi nằm trong ruột trang plugin (chữ, bố cục, bộ lọc, biểu đồ) đều không sửa được.

## 2. Mẫu tham khảo (năm sản phẩm thật)

Giao diện quản trị của các sản phẩm này nằm sau đăng nhập, mà tôi không được đăng nhập dịch vụ nào, nên không chụp màn hình được. Dưới đây là mẫu hình đọc từ trang trợ giúp chính thức; chỗ nào chỉ là tôi suy ra thì ghi rõ.

1. **Intercom Fin**: thanh điều hướng đi theo vòng đời Train, Test, Deploy, Analyze, Settings, và một lời nhắc thiết lập ở đáy sidebar, bật "Set Fin live" khi đã thử. Lấy: hướng dẫn thiết lập chỉ là một lời nhắc đến khi xong, không phải khung chiếm đầu trang; nút "đưa vào dùng" là một việc rõ ràng ([Intercom: Fin từ thiết lập đến triển khai](https://www.intercom.com/help/en/articles/10742658-navigating-fin-from-setup-to-deploy)).
2. **Linear**: agent là một thành viên của workspace; admin quản trong Settings, AI và Agents; có công tắc "Enable Linear Agent" và mục "Installed Agents" để xem agent nào được cài, quyền ai chỉnh hướng dẫn riêng. Lấy: agent là một dòng có tên, trạng thái và người dùng được, bật tắt ngay trên dòng; quyền gắn vào vai trò ([Linear: Agents](https://linear.app/docs/agents-in-linear)).
3. **Vercel AI Gateway**: trang đầu có số dư và chi tiêu gần đây, rồi biểu đồ và "Spend by model", xem theo phạm vi team, project hoặc API key. Lấy: câu hỏi tiền trả lời ngay ở đầu trang, theo một chiều người đọc chọn (mô hình, key) ([Vercel: Usage](https://vercel.com/docs/ai-gateway/observability-and-spend/usage)).
4. **Zendesk Admin Center, AI agents**: một mục AI trong sidebar, danh sách agent với Tạo, Nhân bản, Xoá; quyền truy cập agent cho từng người; bảng Insights tách riêng; bản dùng thử có trình thiết lập từng bước. Lấy: danh sách agent là trung tâm của trang; quyền "ai được dùng agent nào" là một cột; thiết lập từng bước chỉ có ở lần đầu ([Zendesk: Getting started with AI agents](https://support.zendesk.com/hc/en-us/articles/8724978128282-Getting-started-with-AI-agents)).
5. **Notion AI settings**: các tab Overview, Controls, Credits, Usage, Connectors, Insights; hạn mức credit đặt cho thành viên, nhóm và agent; tab Usage cho mỗi thành viên một dòng chi tiêu. Lấy: "ai đã dùng bao nhiêu" là một dòng mỗi người; mức tiêu và quyền tách khỏi danh sách agent; giữ số tab ít và mỗi tab một việc ([Notion: AI settings overview](https://www.notion.com/help/notion-ai-settings-overview)).

Điều chung rút ra: (1) đầu trang là câu trả lời, hướng dẫn thiết lập chỉ hiện khi cần; (2) danh sách agent là một bảng có công tắc trên dòng; (3) chi phí xem theo người trước; (4) cấu hình kỹ thuật (nơi chạy, khoá) tách khỏi danh sách agent; (5) không có tab trong tab.

## 3. Cơ chế (không sửa `node_modules`)

| Trang mới   | Route của plugin được thay                           | Quyền trang (giữ nguyên) | API đọc/ghi                                                                                                                                                                                                                                                                                                                               |
| ----------- | ---------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tổng quan   | `@nocobase/app-plugin-agents:agents`                 | `agents.agents` đọc      | `GET /api/aiAssistant/setup` (của ứng dụng, đã có), `GET/PATCH /api/agents`, `/api/agents/{id}`, `GET/PATCH /api/agents/chatSettings`, `GET /api/agents/chatRoles`, `GET /api/agents/availableModels`, `POST /api/agents/runnerAgents`, `GET /api/agents/{id}/history`, `GET /api/agents/runners`, `GET /api/agents/usage?groupBy=person` |
| Nơi chạy    | `...:runtimes` (và `...:models` chỉ để chuyển hướng) | `agents.runners` đọc     | `/api/agents/runners` (GET, PATCH, DELETE, `/{id}/revoke`, `/{id}/runs`, `/{id}/workspaces`, `/{id}/quota/clear`), `/api/agents/services` (GET, POST, PATCH, DELETE), `POST /api/agents/checkConnection`, `/discoverModels`, `/checkModel`, `GET /api/agents/modelProviders`                                                              |
| Skill       | `...:skills` (chỉ danh sách)                         | `agents.skills` đọc      | `GET /api/agents/skills`, `GET /api/agents/skillAttachments/...`                                                                                                                                                                                                                                                                          |
| Mức sử dụng | `...:usage`                                          | `agents.prices` đọc      | `GET /api/agents/usage`, `/usage/groups`, `/usage/models`, `GET/PUT /api/agents/prices`, `GET /api/agents/agentNames`, `/users`                                                                                                                                                                                                           |

Sự thật về plugin phải tôn trọng (đọc từ `dist/client/routes.js` và `package.json`):

- Plugin luôn tự đăng ký đủ năm route, bất kể option, nên không xoá được route nào, chỉ thay component. Id route và quyền trang không đổi, nên không phải migrate quyền đã gán.
- Route con của plugin vẫn còn nguyên khi thay route cha: `runtimes/connect` (hộp thoại Thêm runner), `skills/new` và `skills/:skillId` (trang soạn Skill dạng "child-page"). Thiết kế dùng lại chúng (nút Thêm runner, Skill mới, bấm một Skill mở các route đó). Rủi ro duy nhất: route con hiển thị đúng khi cha bị thay hay không. Việc đầu tiên của bước dựng là thử một ngày (spike) trên dev; nếu không hiện thì viết lại hộp thoại Thêm runner trên `installCommand`, `INSTALL_SYSTEMS`, `guessSystem` (đều có trong `@nocobase/app-plugin-agents/client/kit`) và `POST /api/agents/runners/registrationTokens`. Soạn Skill không viết lại: giữ của plugin trong mọi trường hợp.
- Ứng dụng đã có chỗ cắm: `client/route-overrides.ts` (4 override kỹ thuật) nối ở `client/runtime.ts`; thêm 4 mục cùng kiểu, mỗi mục một trang lazy.
- Quyền "Dùng trợ lý AI" và cổng chat không đổi (`agents.md`).
- Dữ liệu của trang Tổng quan dùng lại `GET /api/aiAssistant/setup` (`connected`, `agentReady`, `assistantGranted`, đã có test `ai-setup.test.ts`). Không thêm route server nào.

Bỏ đi khi dựng: `client/components/ai-setup-band.tsx`, phần AI của `page-strip-extras.tsx` và dấu `data-page-strip='ai'` cùng khối CSS cuối `client/styles.css` nhắm vào bảng plugin, ghi chú usage cố định, các chuỗi `agents-vi-design.ts` chỉ phục vụ trang bị thay (giữ chuỗi của hộp thoại Thêm runner và khung trò chuyện). Giữ nguyên: bộ chọn agent và CSS của nó, thẻ báo cáo trong chat, `report-questions`.

## 4. Khung chung của khu AI

**Đầu trang** (một component `AiDeskFrame`, cả bốn trang dùng, nên chuyển tab đầu trang không nhảy): ô biểu tượng ✦, tiêu đề "Trợ lý AI", một dòng mô tả "Trợ lý nhân viên hỏi bằng nút ✦ trên đầu trang. Tại đây bạn nối nơi chạy, chọn agent và xem ai dùng bao nhiêu.", bên phải nút "Mở trợ lý ✦" (cho người có quyền chat, như `agent-header-action.tsx`). Dưới là dải tab bốn mục (`PAGE_TABS.ai`, bỏ `models`, đổi tên `agents` thành "Tổng quan", `runtimes` thành "Nơi chạy"; Mức sử dụng mở thẳng `?groupBy=person` như hiện nay). Breadcrumb: Cài đặt hệ thống › AI › tên tab; tên "Tổng quan" đặt bằng `overrides['@nocobase/app-plugin-agents']['agents.title']`; tìm trong palette vẫn ra bằng từ "Agent" (từ khoá của `settings-search-model.ts`).

**Không có**: khung bốn bước ở đầu mọi tab, tiêu đề lặp, tab lồng tab, mục gập, "xem thêm", ô trống viền đứt căn giữa.

**Dải kết luận** (Tổng quan và Nơi chạy): một dải màu, ô biểu tượng, một dòng kết luận, một dòng giải thích; cùng kiểu với Tình trạng hệ thống. Ba mức màu, mỗi trạng thái một màu tươi riêng, chỉ dùng token `--status-*` có sẵn: dùng được (`completed`, xanh lá), chưa dùng được (`returned`, cam), gián đoạn (`cancelled`, đỏ), cần xem (`review`, vàng).

**Nhãn trạng thái** (hình chữ nhật bo `--radius-control`, không viên thuốc, không chấm, luôn có chữ): Trực tuyến `completed`; Ngoại tuyến `review`; Cần nâng cấp `returned`; Đã thu hồi `cancelled`; Agent Đang bật `completed`; Đã tắt `paused`; Dịch vụ Bật `completed`, Tắt `paused`. Không thêm token mới.

**Bảng**: dùng `Table` của shadcn có sẵn, vạch dọc mảnh `--table-column-line` giữa các cột (một lớp viết trong `#components`, không CSS nhắm vào plugin nữa), tiêu đề cột dính khi bảng dài, số căn phải. Các bảng này vài dòng đến vài chục dòng, tải trọn một lần, nên không dùng `DataTable` có phân trang máy chủ; bảng plugin cũ không có cài đặt cột, kéo rộng cột hay xuất Excel nên không mất gì. Nếu chủ muốn kéo rộng cột và đổi cột hiện, có thể gắn `DataTable` sau (ghi ở mục 9).

**Dòng bảng và phụ**: tên ở dòng trên, chi tiết kỹ thuật (mã model, hệ điều hành) ở dòng dưới chữ nhỏ (đúng `line-details.md`: dòng phụ, không dải dưới bảng). Dưới 1024 các cột phụ chuyển vào dòng phụ, ở 390 mỗi dòng thành một thẻ ([record-layout.md](../../.agents/rules/record-layout.md), bảng ở điện thoại vẫn là danh sách thẻ).

**Xem chi tiết một bản ghi**: ngăn kéo bên phải (640px, toàn màn ở 390), nút Lưu và Huỷ ghim đáy, Esc đóng, hỏi trước khi bỏ thay đổi chưa lưu. Ngăn kéo là của một bản ghi nên có tab của bản ghi (Thiết lập, Việc được làm, Lượt chạy, Nhật ký theo `components.md` mục Nhật ký); đây không phải tab lồng trong tab của trang. Nếu chủ vẫn không muốn tab trong ngăn kéo, xếp các phần thành một cột cuộn (một câu hỏi ở mục 9).

**Chữ**: vi-VN, en-US, zh-CN, khoá mới `aiDesk.*` trong một tệp locale riêng `client/locales/ai-desk.ts`. Giữ tiếng Anh: agent, runner, Skill, API key, token, prompt, model, plugin; "dịch vụ mô hình" theo tên chủ đang dùng. Thuật ngữ khó có nghĩa ngắn ngay chỗ dùng (ví dụ "Hạn mức: phần gói thuê bao còn dùng được"). Không dùng "·"; ngày dạng 13/11/2026; số có dấu phân cách Việt.

**Trạng thái chung**: đang tải = khung xương đúng hình bảng và dải (không nhảy bố cục); lỗi = một dòng đỏ trong thân trang với nút "Tải lại" và mã lỗi của API; không đủ quyền đọc một phần (403 của một API) = ẩn riêng phần đó, các phần khác vẫn hiện, không báo lỗi cả trang; làm tạm không có mạng = giữ dữ liệu cũ, hiện dòng "Không cập nhật được, đang hiện bản lúc hh:mm".

**Hiệu năng**: mỗi trang tải song song 2 đến 4 yêu cầu, `staleTime` 30 giây, đổi tab dùng lại bộ nhớ đệm nên đổi tab dưới 100 ms; bật/tắt agent và đổi agent mặc định cập nhật ngay trên màn (lạc quan) rồi xác nhận, lỗi thì trả lại và báo; không `setInterval` ngắn, làm mới runner mỗi 15 giây chỉ khi tab đang mở và trang hiện (đúng `performance.md`).

## 5. Tổng quan (`/settings/agents`)

**Mục đích**: trả lời "trợ lý AI có dùng được không, ai đang dùng, tốn bao nhiêu", rồi cho quản agent.

**Bố cục 1440** (xem `trang-dau-1440.png`): đầu trang chung; dải kết luận; ba ô số liệu; mục "Agent" với ô chọn agent mặc định, nút Thêm agent và bảng agent.

Dải kết luận tính từ `GET /api/aiAssistant/setup`, danh sách agent và runner:

- Xanh lá "Trợ lý đang dùng được": đủ ba điều (nơi chạy sẵn sàng, có agent bật và mặc định, có người được cấp quyền). Dòng dưới: "2 agent đang bật trên 1 runner trực tuyến. Nhân viên mở ✦ sẽ nói chuyện với Claude Sonnet 5.5."
- Cam "Trợ lý chưa dùng được": còn việc. Hiện ngay dưới dải một danh sách **chỉ gồm các việc chưa xong** (không có việc đã xong, không có khung bốn bước): mỗi việc một dòng, số, tên, một câu, một nút (xem `trang-dau-chua-xong-1440.png`). Ba việc có thể xuất hiện: (1) "Nối nơi chạy" nút "Thêm runner" hoặc "Thêm dịch vụ" sang tab Nơi chạy; (2) "Bật một agent và đặt agent mặc định" nút "Chọn agent" (cuộn tới và mở ngăn kéo agent đầu tiên chưa bật); (3) "Cho người dùng quyền Dùng trợ lý AI" nút "Mở Vai trò" (liên kết thật). Việc "Thử hỏi một câu" bỏ khỏi danh sách: đã có nút "Mở trợ lý ✦" ở đầu trang, và một việc tuỳ chọn không nên chặn dải xanh.
- Đỏ "Trợ lý đang gián đoạn": đã có agent bật nhưng không runner nào trực tuyến và không dịch vụ mô hình bật. Dòng dưới nói runner nào ngoại tuyến từ lúc nào; nút "Xem runner".
- Vàng "Cần xem": tất cả chạy được nhưng một công cụ đã hết hạn mức (đọc từ `quotaUsage` của runner), nói hết đến mấy giờ. Chỉ hiện khi plugin báo hết hạn mức thật.
- Hướng dẫn cài chỉ ở đây và chỉ khi còn việc. Các tab khác không nhắc lại; trang Nơi chạy có câu hỏi riêng của nó (mục 6).

Ba ô số liệu (chỉ hiện khi dải xanh hoặc vàng; khi chưa dùng được thì thay bằng danh sách việc, vì số liệu không còn nghĩa):

- "Ai đang dùng (30 ngày)": số người đã chạy ít nhất một lượt, kèm ba người đầu theo số lượt. Nút "Xem từng người" sang Mức sử dụng.
- "Tốn bao nhiêu (30 ngày)": tổng chi phí, tổng token. Khi chi phí rỗng vì mọi lượt chạy bằng gói thuê bao thì ghi "Gói thuê bao, không tính tiền theo token" thay vì "—". Nút "Xem mức sử dụng".
- "Việc đang chạy": số việc đang làm trên tổng số chỗ của các runner trực tuyến. Nút "Xem runner".
- Người không có quyền `agents.prices` không thấy hai ô đầu (chỉ ô thứ ba, hoặc không ô nào); không báo lỗi.

Mục **Agent**: dòng đầu có tên mục kèm một câu "Nhân viên chọn một agent khi trò chuyện. Bấm một dòng để sửa.", bên phải "Agent mặc định của nhóm" (ô chọn, lưu ngay khi đổi, báo "Đã đặt agent mặc định") và nút "Thêm agent". Bảng có cột: Agent (tên, dòng phụ mã model dạng chữ đơn cách, không "·"), Việc giỏi (hai dòng, đủ chữ trong ngăn kéo), Ai được trò chuyện ("Mọi người có quyền Dùng trợ lý AI" hoặc tên các vai trò), Chạy ở đâu (tên runner, dòng phụ "Runner cá nhân, trực tuyến"), Suy luận (Thấp, Vừa, Cao hoặc "Mặc định của công cụ"), Bật (công tắc). Không có cột "Chỉnh sửa": bấm cả dòng mở ngăn kéo (cùng mẫu chuẩn của ứng dụng), có mũi tên nhỏ hiện khi rê chuột.

**Luồng**

1. _Bật hoặc tắt một agent_: bấm công tắc trên dòng. Nếu chưa có "Việc giỏi" thì không bật được (máy chủ từ chối): mở ngăn kéo, trỏ vào ô "Việc giỏi", dòng báo "Cần mô tả việc agent làm tốt để bật". Có thì bật ngay, nhãn đổi, báo "Đã bật Claude Sonnet 5.5".
2. _Đặt agent mặc định_: chọn trong ô. Ô chỉ liệt kê agent đang bật và mở cho mọi người (đúng luật của plugin); không có agent nào hợp lệ thì ô khoá kèm câu "Bật một agent mở cho mọi người trước".
3. _Thêm agent_: nút "Thêm agent" mở ngăn kéo "Chọn mô hình để tạo agent", liệt kê các cặp công cụ và mô hình từ `availableModels` (nhóm theo công cụ, mỗi nhóm một tiêu đề, không gập), mỗi mô hình một ô chọn, ghi runner nào báo có; nút "Thêm (n)" tạo bằng `POST /agents/runnerAgents`. Xong ngăn kéo đóng, dòng mới hiện, nếu thiếu "Việc giỏi" thì mở ngăn kéo của nó. Không có runner nào báo mô hình: ngăn kéo nói "Chưa runner nào báo mô hình. Nối runner ở tab Nơi chạy" kèm nút.
4. _Sửa agent_ (ngăn kéo, tab "Thiết lập"): Việc giỏi (ô nhiều dòng), Mức suy luận (chọn trong `efforts` của agent), Ai được trò chuyện (hai lựa chọn: "Mọi người có quyền Dùng trợ lý AI" hoặc "Chỉ một số vai trò" kèm ô chọn nhiều vai trò từ `chatRoles`; chọn vai trò mà không chọn gì thì chặn lưu), công tắc Bật, và một dòng nhắc có liên kết "Cấp quyền Dùng trợ lý AI cho vai trò" vì cổng thật là quyền đó (`agents.md`). Lưu gửi `PATCH /agents/{id}` kèm `expectedRevision`; trùng phiên bản (người khác vừa sửa) báo 409 bằng câu "Agent này vừa được người khác sửa. Tải lại." với nút tải lại.
5. _Tab "Việc được làm"_: các hành động nghiệp vụ agent được giao, nhóm theo mục, chỉ đọc (như plugin hiện có), kèm ô chọn một người để xem người đó làm được gì qua agent (`GET /agents/{id}/reach`). Tab "Lượt chạy": 20 lượt gần nhất (trạng thái, người, thời lượng). Tab "Nhật ký": `GET /agents/{id}/history`, ai sửa gì lúc nào. Skill mặc định của nhóm hiện ở tab "Việc được làm" dưới tiêu đề riêng "Skill mặc định" (chỉ đọc, có liên kết sang trang Skill để đổi).
6. _Người chỉ có quyền đọc_: công tắc, ô agent mặc định, Thêm agent, Lưu đều ẩn; ngăn kéo chỉ đọc.

**Máy tính bảng và điện thoại**: 1024: bỏ cột Suy luận (chuyển vào dòng phụ dưới tên agent: "Mã model, suy luận Vừa"), ba ô số liệu giữ ba cột. 768: ba ô xuống hai hàng không, mỗi ô một hàng ngang hẹp; bảng bỏ thêm cột Việc giỏi (xuống dòng phụ, hai dòng). 390: dải kết luận và ba ô xếp dọc; mỗi agent là một thẻ (tên, mã model, công tắc bên phải, việc giỏi, "Chạy ở ..."), bấm thẻ mở ngăn kéo toàn màn; ô agent mặc định và nút Thêm agent xếp dọc, nút to đủ chạm 44px. Ngăn kéo toàn màn, nút Lưu ghim đáy.

**Trống**: chưa có agent nào, chưa có nơi chạy: thân trang hiện dải cam và danh sách việc (việc 1 và 2), bảng agent thay bằng một dòng chữ trái "Chưa có agent. Agent hiện ra sau khi một runner báo công cụ và mô hình." (không ô viền đứt căn giữa). Có nơi chạy nhưng chưa agent: nút Thêm agent nổi bật (màu chính). **Đang tải**: dải và ba ô thành khung xương, bảng ba dòng khung xương. **Lỗi**: dòng đỏ "Không tải được danh sách agent" với nút Tải lại; riêng lỗi đọc usage chỉ ẩn ô số liệu.

## 6. Nơi chạy (`/settings/runtimes`; `/settings/models` chuyển hướng về đây)

**Mục đích**: trả lời "trợ lý chạy bằng cái gì" và nối thêm. Hai nguồn trên một trang, mỗi nguồn một bảng; bấm một dòng mở ngăn kéo. Gộp vì cả hai chỉ có vài dòng và cùng một câu hỏi, giúp bỏ một tab (`trang-dau` và `noi-chay-1440.png`).

**Bố cục 1440**: dải kết luận ("Có nơi để trợ lý chạy: 1 runner trực tuyến, 0 dịch vụ mô hình. Chỉ cần một trong hai." hoặc cam "Chưa có nơi chạy nào" hoặc đỏ "Không runner nào trực tuyến"); mục **Runner** (mô tả một câu: "Một máy riêng đã đăng nhập Claude Code hoặc Codex bằng gói thuê bao. Không cần API key.", nút "Thêm runner"); bảng; mục **Dịch vụ mô hình** ("Gọi thẳng một nhà cung cấp bằng API key, trả tiền theo token.", nút "Thêm dịch vụ"); bảng. Mỗi nguồn nói một lần, không hai đoạn cảnh báo.

Bảng Runner: Tên (dòng phụ "Linux, x64"), Trạng thái (nhãn), Công cụ và hạn mức đã dùng (mỗi công cụ một dòng "Claude Code, đã dùng 77% hạn mức" kèm thanh ngang nhỏ có nhãn; công cụ chưa có số liệu ghi "chưa có số liệu"), Đang làm ("0 trên 1 việc"), Dùng cho ("Cá nhân" kèm tên chủ, hoặc "Cả nhóm"), Phiên bản ("Mới nhất" hoặc "Có bản 1.4.2" khi chờ cập nhật), Lần cuối thấy ("12 giây trước"), và nút ba chấm. Giải quyết "0/1", "77%" và "linux · x64" của hiện trạng.

Bảng Dịch vụ mô hình: Dịch vụ (tên, dòng phụ nhà cung cấp), Địa chỉ gọi, API key ("Đã lưu" hoặc "Chưa có", không bao giờ hiện khoá), Mô hình ("3 mô hình" kèm tên mô hình trò chuyện mặc định), Trạng thái (Bật, Tắt), ba chấm.

**Luồng Runner**

1. _Thêm runner_: nút mở hộp thoại của plugin (`/settings/runtimes/connect`, giữ nguyên chức năng: phạm vi cá nhân hoặc cả nhóm, công cụ, số lượt chạy cùng lúc, hệ điều hành, lệnh cài một dòng, mã đăng ký sống 10 phút). Chữ đã rút ở lần trước (`agents-vi.ts`). Sau khi nối, dòng hiện trong bảng trong 15 giây (làm mới khi hộp thoại đóng). Việc phải làm trên máy đó ghi thành ba dòng ngay dưới lệnh: chạy lệnh, đăng nhập công cụ, chờ nhãn Trực tuyến (theo `docs/guides/runner-vi.md`).
2. _Xem chi tiết runner_: bấm dòng mở ngăn kéo, có các tab của bản ghi: "Tổng quan" (tên sửa được, số lượt chạy cùng lúc tối đa, phạm vi cá nhân hoặc cả nhóm có xác nhận, chủ, máy, hệ điều hành, phiên bản), "Công cụ" (từng công cụ: bật tắt, "dò lại", số chỗ riêng của công cụ, hạn mức: phần đã dùng, thời điểm đặt lại, ngưỡng dừng, nút "Xoá dấu hết hạn mức" có xác nhận, chính sách chạy và việc nền cho phép), "Thư mục làm việc" (dung lượng, số thư mục, chẩn đoán), "Lượt chạy" (lượt gần đây, phân trang).
3. _Thu hồi hoặc xoá_: trong menu ba chấm; hộp xác nhận nói hậu quả ("Runner này sẽ không nhận việc nữa. Agent chỉ có trên runner này sẽ hết dùng được."). Người không đủ quyền không thấy mục.

**Luồng Dịch vụ mô hình**

1. _Thêm dịch vụ_: ngăn kéo "Thêm dịch vụ mô hình": Loại nhà cung cấp (danh sách từ `modelProviders`), Tên (điền sẵn tên nhà cung cấp), Địa chỉ gọi (điền sẵn mặc định của nhà cung cấp), API key (ô ghi một chiều, ghi "Khoá được mã hoá và không hiện lại"), nút "Thử kết nối" ("Thử gọi nhà cung cấp bằng API key này"), "Lấy danh sách mô hình" (liệt kê, chọn dùng cho trò chuyện, nhúng văn bản, xếp hạng lại kết quả, số chiều vector khi nhúng), ô nhập ID mô hình tay, công tắc Bật. Lưu rồi hiện dòng mới. Không bao giờ tạo hay dán API key thật trong lúc kiểm.
2. _Sửa_: cùng ngăn kéo, khoá luôn ghi một chiều (để trống nghĩa là giữ nguyên). _Thử_: nút "Thử mô hình" cạnh mỗi mô hình (`POST /agents/checkModel`) báo trả lời được hay lỗi gì. _Bật, tắt, xoá_: trong ba chấm, xoá có xác nhận.
3. Chọn "mô hình trò chuyện mặc định": trong ngăn kéo, mục "Mô hình" có nhãn "Dùng để trả lời trò chuyện".

**Điện thoại và máy tính bảng**: 1024 bỏ cột Phiên bản và Địa chỉ gọi (xuống dòng phụ); 768 mỗi bảng còn Tên, Trạng thái, Hành động, phần khác ở dòng phụ; 390 mỗi runner và dịch vụ là một thẻ (xem `noi-chay-390.png`), bấm thẻ mở ngăn kéo toàn màn; hai nút Thêm xếp bên tiêu đề mục, đủ chạm.

**Trống**: hai bảng trống thì mỗi bảng một dòng chữ trái "Chưa có runner" / "Chưa có dịch vụ mô hình. Không bắt buộc khi đã có runner." (không hộp đứt nét). **Đang tải**: khung xương hai bảng. **Lỗi**: mỗi bảng tự báo lỗi riêng, bảng kia vẫn hiện.

Chuyển `/settings/models` về `/settings/runtimes` bằng một component nhỏ thay route `models` (người đang giữ liên kết cũ không gặp trang trống). Người chỉ có quyền `agents.services` mà không có `agents.runners` sẽ không vào được tab này; mặc định chỉ quản trị không hạn chế có hai quyền, nên chấp nhận và ghi trong `agents.md`; nếu cần, cấp cả hai cho vai trò.

## 7. Skill và Mức sử dụng

### 7.1 Skill (`/settings/skills`)

**Mục đích**: nhập hoặc tạo Skill, xem phiên bản. Đây là việc ít dùng, nên trang gọn.

**Bố cục**: đầu trang chung; mục "Skill" với mô tả đúng một lần "Skill là tập hướng dẫn viết sẵn để agent làm đúng một việc lặp lại, ví dụ cách rà hoá đơn mua quá hạn. Chưa cần thì bỏ qua." Nút "Nhập Skill" và "Skill mới" bên phải. Bảng: Tên (dòng phụ là mô tả một dòng), Phiên bản, Số tệp, Cập nhật, "Mặc định của nhóm" (Có, Không). Bấm một dòng mở trang soạn của plugin (`/settings/skills/:id`, giữ nguyên: sửa tệp, các phiên bản, khôi phục, xuất). "Nhập Skill" mở hộp nhập của plugin (`skills/import`) hoặc, nếu không dùng được từ ngoài trang, gọi `POST /agents/skills/uploads` và `/skills/import` qua ngăn kéo có ô chọn tệp .zip. Bỏ chữ "SKILL.md" khỏi mọi dòng nói với người thường (còn trong trang soạn).

**Điện thoại**: bảng thành thẻ, trang soạn của plugin là trang riêng đã đủ dùng ở 390 (kiểm khi dựng, hiện chưa chụp được). **Trống**: một câu và hai nút, không hộp đứt nét. **Tải, lỗi**: như mục 4.

### 7.2 Mức sử dụng (`/settings/usage`)

**Mục đích**: trả lời "ai đã dùng bao nhiêu, tốn bao nhiêu" trên một trang, không tab trong tab.

**Bố cục 1440**: đầu trang chung; một hàng điều khiển: khoảng ngày (nút chọn nhanh Hôm nay, 7 ngày, 30 ngày, Tháng này, Tuỳ chọn; ngày hiện 13/11/2026 đến 12/12/2026), "Agent" (ô chọn, mặc định Tất cả agent), "Người" (mặc định Tất cả mọi người), "Xem theo" (Người, Agent, Ngày, Mô hình, Công cụ, Loại; thêm Nhóm và Chủ đề chỉ khi API báo có nhóm hay chủ đề, vì ERP này không đăng ký), nút "Bảng giá" và nút làm mới; biểu đồ cột theo ngày với hai nút chọn "Chi phí" hoặc "Token"; bảng.

- **Biểu đồ**: dùng `echarts` đã có trong `package.json`, màu cột là token có sẵn. Sửa lỗi hiện tại: tính vạch chia kiểu "số đẹp" rồi định dạng với đủ chữ số thập phân để không bao giờ hai vạch cùng nhãn (không còn 0,03 US$ hai lần hay 0,0085); trục ngang ghi 13/11, cách đủ thưa ở 390; rê chuột hoặc chạm một cột hiện bảng nhỏ ngày, token, chi phí.
- **Bảng** (theo "Xem theo", mặc định Người): Người, Lượt chạy, Thời lượng, Token vào, Token ra, Token đọc từ cache, Token ghi vào cache, Chi phí dự kiến, hàng Tổng cộng ở cuối, vạch dọc mảnh, cột đầu dính trái khi cuộn. Ô chi phí không có số thì ghi chữ thay vì "—": "Gói thuê bao" khi công cụ nằm trong `subscriptions` của bảng giá, "Chưa có giá" kèm liên kết mở Bảng giá khi mô hình nằm trong `unpricedModels`. Một dòng giải thích dưới bảng chỉ xuất hiện khi có ít nhất một ô như vậy: "Runner đăng nhập gói thuê bao Claude hoặc ChatGPT không tính tiền theo token nên không có chi phí."
- **Bấm một dòng** (khi xem theo Người) mở ngăn kéo "Người này dùng agent nào", gọi lại API với `userId` và nhóm theo Agent; không có luồng nào khác.
- **Bảng giá**: nút "Bảng giá" mở ngăn kéo (không tab): bảng giá theo công cụ, dịch vụ, mô hình (giá mỗi triệu token vào, ra, đọc cache, ghi cache, tiền tệ, ghi chú), danh sách "mô hình đã chạy mà chưa có giá" (`seen`) bấm là thêm dòng giá cho nó, danh sách công cụ chạy gói thuê bao (`subscriptions`, có công tắc), Lưu gửi `PUT /agents/prices` (thay trọn bảng, nên Lưu có hộp xác nhận nói "thay toàn bộ bảng giá"). Chỉ người có `agents.prices` quản lý thấy ô sửa.
- Phần "Dùng mô hình ngoài lượt chạy" (`/usage/models`, tiêu đề cũ "Dùng khác") hiện thành một mục thứ hai dưới bảng chính khi có dữ liệu (cuộc gọi tìm kiếm, nhúng...), không gập.

**Máy tính bảng**: 1024 gộp hai cột token cache vào ngăn kéo của dòng, dòng phụ dưới tên người ghi "6 lượt, 12 phút"; 768 bảng còn Người, Token (vào cộng ra, dòng phụ tách), Chi phí; hàng điều khiển xuống hai hàng. **Điện thoại 390**: hàng điều khiển thành một hàng cuộn ngang gồm các ô lọc, hoặc xếp hai cột; biểu đồ cao 160px; bảng thành thẻ (tên người, token, chi phí lớn, các phần khác chạm mở ngăn kéo toàn màn); không còn cột nằm ngoài khung.

**Trống**: khoảng ngày không có lượt chạy: biểu đồ thành một dòng chữ "Chưa có lượt chạy nào trong khoảng này" và nút "Mở rộng ra 90 ngày"; chưa từng chạy: câu "Chưa ai dùng trợ lý" kèm liên kết về Tổng quan. **Đang tải**: khung xương biểu đồ và ba dòng. **Lỗi**: dòng đỏ có nút Tải lại, các điều khiển vẫn dùng được.

## 8. Khung trò chuyện ✦ và trang `/chat`

Giữ nguyên (ngoài phạm vi viết lại, không đòi hỏi plugin): nút ✦ đã ẩn với người không có quyền; khung phải; bộ chọn agent đã sửa; bốn câu hỏi mẫu và thẻ báo cáo "Đã đọc: ..." (47 công cụ) đã làm; trang `/chat`; Agent cá nhân ở Cá nhân. Chỉ đổi hai điểm nhỏ trong ứng dụng: dòng "Thiết lập trợ lý" ở khung trống dẫn về `/settings/agents` (Tổng quan mới); nút "Mở trợ lý ✦" ở đầu khu AI mở cùng khung đó. Các điều chỉ sửa được ở plugin xem mục 10.

## 9. Danh sách giữ lại (keep-list) và cách làm từng cái

"Ứng dụng" = viết trong ứng dụng, không đụng plugin. "Plugin" = vẫn là màn của plugin, ứng dụng chỉ dẫn tới.

| Chức năng hiện có                                                                                                                                                            | Màn mới                                                          | Cách                                                                                         | Ai làm                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------- |
| Thêm runner và lệnh nối runner (phạm vi, công cụ, lượt chạy cùng lúc, hệ điều hành, mã 10 phút)                                                                              | Nơi chạy, nút Thêm runner                                        | Hộp thoại `runtimes/connect` của plugin; dự phòng: viết lại trên kit và `registrationTokens` | Plugin (dự phòng: ứng dụng) |
| Xem chi tiết runner (thông tin, công cụ, hạn mức, thư mục làm việc, lượt chạy)                                                                                               | Ngăn kéo runner                                                  | `GET /agents/runners/{id}`, `/runs`, `/workspaces`                                           | Ứng dụng                    |
| Sửa runner: tên, số chỗ, chỗ riêng từng công cụ, bật tắt và dò lại công cụ, ngưỡng hạn mức, xoá dấu hết hạn mức, chia sẻ cá nhân và nhóm, việc nền                           | Ngăn kéo runner, tab Công cụ                                     | `PATCH /agents/runners/{id}`, `POST .../quota/clear`                                         | Ứng dụng                    |
| Thu hồi, xoá runner                                                                                                                                                          | Menu ba chấm                                                     | `POST .../revoke`, `DELETE`                                                                  | Ứng dụng                    |
| Thêm agent từ mô hình runner báo                                                                                                                                             | Tổng quan, ngăn kéo "Chọn mô hình"                               | `GET /agents/availableModels`, `POST /agents/runnerAgents`                                   | Ứng dụng                    |
| Sửa agent: việc giỏi, mức suy luận, ai được trò chuyện theo vai trò                                                                                                          | Ngăn kéo agent, tab Thiết lập                                    | `PATCH /agents/{id}` kèm `expectedRevision`                                                  | Ứng dụng                    |
| Bật, tắt agent                                                                                                                                                               | Công tắc trên dòng                                               | `PATCH /agents/{id}`                                                                         | Ứng dụng                    |
| Agent mặc định của nhóm                                                                                                                                                      | Ô trên mục Agent                                                 | `GET/PATCH /agents/chatSettings`                                                             | Ứng dụng                    |
| Ai được trò chuyện với agent                                                                                                                                                 | Cột và ngăn kéo; cổng thật là quyền Dùng trợ lý AI (`agents.md`) | `chatRoles`                                                                                  | Ứng dụng                    |
| Hành động nghiệp vụ của agent, xem người này làm được gì, Skill mặc định, lượt chạy gần đây                                                                                  | Ngăn kéo agent, các tab                                          | `/agents/actions`, `/agents/{id}/reach`, `skillAttachments`, `/agents/runs`                  | Ứng dụng                    |
| Lịch sử sửa agent                                                                                                                                                            | Ngăn kéo agent, tab Nhật ký (mới, API có sẵn)                    | `GET /agents/{id}/history`                                                                   | Ứng dụng                    |
| Dịch vụ mô hình: thêm, sửa, bật, tắt, xoá, thử kết nối, lấy danh sách mô hình, thử mô hình, loại mô hình và số chiều                                                         | Nơi chạy, mục Dịch vụ mô hình                                    | `/agents/services`, `checkConnection`, `discoverModels`, `checkModel`, `modelProviders`      | Ứng dụng                    |
| Skill: danh sách                                                                                                                                                             | Skill                                                            | `GET /agents/skills`                                                                         | Ứng dụng                    |
| Skill: nhập, tạo mới, soạn tệp, phiên bản, khôi phục, xuất, gắn mặc định cho nhóm                                                                                            | Trang soạn của plugin                                            | Route con `skills/new`, `skills/:skillId`, hộp nhập                                          | Plugin                      |
| Mức sử dụng: lọc ngày, agent, người; gom nhóm (agent, người, ngày, mô hình, công cụ, loại; nhóm và chủ đề khi có); biểu đồ chi phí và token; bảng tổng; dùng ngoài lượt chạy | Mức sử dụng                                                      | `GET /agents/usage`, `/usage/groups`, `/usage/models`                                        | Ứng dụng                    |
| Bảng giá và công cụ gói thuê bao                                                                                                                                             | Ngăn kéo "Bảng giá"                                              | `GET/PUT /agents/prices`                                                                     | Ứng dụng                    |
| Khung trò chuyện ✦, bộ chọn agent, câu hỏi mẫu, thẻ báo cáo, trang `/chat`, Agent cá nhân                                                                                    | Không đổi                                                        | Plugin và `client/agents/*`                                                                  | Plugin và ứng dụng đã có    |
| Quyền từng trang (`agents.agents`, `.services`, `.runners`, `.skills`, `.prices`), cổng chat, quyền Dùng trợ lý AI                                                           | Không đổi                                                        | Id route và `access-provider.ts` giữ                                                         | Ứng dụng                    |
| Danh sách việc còn lại thay cho khung bốn bước                                                                                                                               | Tổng quan                                                        | `aiAssistant/setup`                                                                          | Ứng dụng                    |

Bỏ có chủ đích, chờ chủ duyệt: khung bốn bước (thay bằng danh sách việc còn lại), bước "Thử hỏi một câu", bộ lọc "Nhóm" cố định (thành lựa chọn chỉ hiện khi có nhóm), tab con "Giá" (thành ngăn kéo), tab riêng "Dịch vụ mô hình" (thành mục của Nơi chạy), cột chữ "Chỉnh sửa" (cả dòng bấm được). Không có tính năng nào bị mất.

## 10. Chỉ sửa được bằng cách vá plugin (ghi nhận, không làm)

- Chữ cố định và màu của khung trò chuyện: dòng đỏ "chưa có agent", tên "Online agent" mã cứng ở máy chủ, câu lỗi lặp ba lần khi gọi mô hình hỏng, chip hình viên thuốc của danh sách cuộc trò chuyện, danh sách chọn agent là popup che ô nhập.
- Trang soạn Skill ba cột và các hộp thoại của nó; hộp thoại Thêm runner (20 ô công cụ, kích thước, bố cục) khi giữ bản của plugin.
- Trang Agent cá nhân (ba mục cho người không có runner).
- Năm route của plugin không thể xoá khỏi menu và danh sách quyền (chỉ thay component); `models` chỉ chuyển hướng được.
- Tên trang trong breadcrumb và trong ma trận quyền lấy từ chuỗi của plugin (`agents.title`, `models.title`...), chỉ đổi được bằng khối `overrides` lời dịch, và chuỗi đó dùng chung cho cả nơi khác nên phải kiểm lại khi dựng.
- Hình dạng JSON của endpoint plugin có thể đổi khi nâng bản: chống bằng test hợp đồng ở mục 11, không chống được bằng thiết kế.

## 11. Bước dựng (sau khi duyệt) và những gì phải kiểm

Thứ tự, mỗi bước chạy được và có kiểm tra riêng:

1. Spike một ngày: thay `agents` bằng một trang tối giản, kiểm route con `runtimes/connect`, `skills/new`, `skills/:skillId` còn mở được và phân quyền không đổi; chốt dùng hộp thoại plugin hay viết lại.
2. `AiDeskFrame`, `PAGE_TABS.ai` bốn tab, locale `aiDesk.*` ba ngôn ngữ, bỏ khung bốn bước và CSS bảng plugin.
3. Tổng quan (dải, danh sách việc, ba ô, bảng agent, ngăn kéo agent).
4. Nơi chạy (hai bảng, ngăn kéo runner, ngăn kéo dịch vụ, chuyển hướng `models`).
5. Mức sử dụng (bộ lọc, biểu đồ, bảng, ngăn kéo bảng giá).
6. Skill (danh sách).

Kiểm: test hợp đồng `tests/client/agents-contracts.test.ts` (và server nếu cần) đọc các endpoint ở mục 3 và so với swagger như `technical-contracts`; test trang theo `page-harness` cho dải kết luận (ba mức màu), danh sách việc chỉ hiện việc chưa xong, bật agent thiếu mô tả, lưu agent trùng phiên bản (409), người chỉ có quyền đọc không thấy công tắc; `page-permission-titles.test.ts`; `app-locale-coverage.test.ts` (đủ vi, en, zh); `agents-vi-words.test.ts`; test `ai-setup.test.ts` giữ. Duyệt trên trình duyệt ở 1440, 1024, 768, 390 có chạm, chạy lần lượt từng lệnh dưới `flock /tmp/erp2-heavy.lock`; thử dữ liệu bằng dịch vụ mô hình giả cục bộ (`127.0.0.1:9`, khoá giả) rồi xoá, và runner thử không đăng nhập theo `agents.md`, không bao giờ dùng khoá hay tài khoản thật. Sau khi nâng plugin: chạy test hợp đồng, so id route trong `route-overrides.ts`, mở bốn tab ở 1440 và 390. Cập nhật `.agents/rules/agents.md` (thay mục "The AI screens redone"), `technical-screens.md` (thêm bốn trang), và chỉ mục AGENTS.md nếu thêm file rule.

Ước lượng: spike một ngày; bước 2 đến 6 mỗi bước vài giờ đến một ngày. Rủi ro lớn nhất là hộp thoại và route con khi thay trang cha (đã có đường dự phòng) và việc phải theo dõi JSON của plugin sau mỗi lần nâng bản.

## 12. Câu hỏi cho chủ (mỗi câu đã có mặc định, không chặn việc duyệt)

1. Tab trong ngăn kéo của một agent hay runner (Thiết lập, Việc được làm, Lượt chạy, Nhật ký): giữ theo luật bản ghi, hay xếp thành một cột cuộn? Mặc định: giữ tab.
2. Có muốn bảng agent, runner có cài đặt cột và kéo rộng cột như bảng nghiệp vụ không (cần `DataTable`)? Mặc định: không, vì bảng cũ của plugin không có và chỉ vài dòng.
3. Gộp Runner và Dịch vụ mô hình vào tab "Nơi chạy" có ổn không? Mặc định: gộp. Nếu muốn tách lại, mỗi tab vẫn dùng đúng các bảng và ngăn kéo ở trên, chỉ đổi dải tab.

## 13. Luật giao diện đã đối chiếu

Không gập, không tab lồng tab (ngăn kéo của một bản ghi dùng tab bản ghi, ở câu hỏi 1); bảng có vạch dọc mảnh; không "·" (dùng dấu phẩy, xuống dòng, cột riêng); thẻ không viền một bên; nút và nhãn hình chữ nhật bo, không viên thuốc; mỗi trạng thái một màu tươi riêng bằng token `--status-*` đã có (không màu mới); mọi chữ qua khoá dịch vi, en, zh; lệnh bật, tắt, đổi agent mặc định, đổi tab dưới 100 ms (lạc quan, bộ nhớ đệm); điện thoại và máy tính bảng ở 1440, 1024, 768, 390 như từng màn đã mô tả.

## 13. Ghi chú sau khi dựng (2026-12-12)

Làm theo mục 1 đến 12 với các điều chỉnh sau, theo lời chủ về năm module cài đặt (docs/design/lam-lai-5-module.md):

- (Phần "không câu mô tả, không dòng phụ dưới ô" đã bị chủ bỏ 2026-12-12, xem nguyên tắc 15 trong [vong-3-day-dan.md](vong-3-day-dan.md).) Không còn khối đầu trang lớn. Dải tab chung và breadcrumb gọi tên trang; nút chính nằm bên phải thanh công cụ của nội dung.
- Chọn mô hình trò chuyện mặc định: không làm. Plugin có `PUT agents/defaultModels/chat` nhưng thiết kế không cần; trang chỉ có "Mặc định" là agent của nhóm.
- Biểu đồ ngày là SVG tự vẽ theo bề rộng khung (không dùng echarts).
- Thu hồi và xoá runner nằm trong ngăn kéo runner (không có menu ba chấm).
- Biểu tượng và màu (nguyên tắc 8): `client/pages/settings/ai/looks.ts`, mỗi công cụ, loại máy, loại dịch vụ một biểu tượng và một tông riêng; trạng thái là chip sáng hình chữ nhật.
- Bảng không có cài đặt cột riêng (`tableId` null) nhưng vẫn có đường kẻ dọc mảnh của DataTable.
