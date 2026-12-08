# Cài runner để trợ lý AI chạy bằng Claude Code hoặc Codex

Hướng dẫn cho chủ dự án. Mục đích: nối một máy riêng với ứng dụng để trợ lý AI (nút ✦ ở đầu trang) trả lời bằng Claude Code hoặc Codex, đăng nhập bằng tài khoản của chính bạn, không cần API key.

## Runner là gì và nó nguy hiểm ở đâu

Runner là một chương trình nhỏ (`nocobase-runner`) chạy trên máy của bạn. Nó nhận việc từ ứng dụng rồi gọi Claude Code hoặc Codex ngay trên máy đó. Hai điều cần nhớ:

- Agent chạy với toàn quyền của người dùng đang chạy runner. Nó đọc, sửa, xoá được mọi tệp người đó đụng tới, kể cả khoá SSH, mật khẩu đã lưu, cookie trình duyệt, và nó ra được mạng. Runner không phải hộp cát.
- Vì vậy chỉ cài runner trên một máy riêng hoặc máy ảo dùng cho việc này. Không cài trên máy làm việc chính của bạn, không cài trên máy chủ đang chạy ứng dụng (staging, production). Trên máy đó chỉ để những thứ bạn chấp nhận cho agent thấy.

## Về tài khoản Claude / ChatGPT

Gói Claude hoặc ChatGPT là tài khoản cá nhân. Cho nhiều người cùng dùng một tài khoản qua runner có thể trái điều khoản dịch vụ của nhà cung cấp, và sẽ nhanh chạm giới hạn lượt dùng. Nên để mỗi người dùng tài khoản của mình, trên runner cá nhân của mình (xem "Cá nhân hay dùng chung" bên dưới). Ai quyết định chia sẻ thì tự chịu trách nhiệm về điều khoản đó.

## Yêu cầu máy

- Máy riêng hoặc máy ảo (Linux, macOS, hoặc Windows có WSL Ubuntu), luôn bật khi cần dùng, ra được internet và tới được địa chỉ ứng dụng.
- Node.js 24 trở lên. Kiểm tra bằng `node --version`. Chưa có thì cài trước; lệnh cài sẽ dừng và chỉ cách cài nếu thiếu.
- Claude Code và/hoặc Codex đã cài theo cách chính thức của chúng (không dùng gói snap), và một tài khoản dùng được chúng.
- Người thực hiện: quản trị viên (vào được Cài đặt › AI › Runner).

## Các bước

### 1. Lấy lệnh cài

1. Vào **Cài đặt › AI › Runner**, bấm **Thêm runner**.
2. Chọn phạm vi:
   - **Cá nhân** (mặc định): runner chỉ chạy việc do chính người cài bắt đầu. Dùng cái này trừ khi có lý do khác.
   - **Dùng chung**: runner chạy việc của mọi người được dùng agent, kèm biến và bí mật của họ. Cần quyền quản lý runner.
3. Chọn công cụ lập trình (Claude Code và Codex được chọn sẵn) và số lượt chạy cùng lúc tối đa.
4. Bấm **Tạo lệnh cài đặt**. Chọn hệ điều hành của máy runner: macOS, Linux hoặc Windows (WSL). Mã trong lệnh dùng được một lần và hết hạn sau 10 phút; hết hạn thì tạo lại.

### 2. Chạy lệnh trên máy runner

- **macOS, Linux**: mở terminal, dán và chạy lệnh một dòng (dạng `curl … | sh -s -- --runner --server <địa chỉ ứng dụng> --token <mã>`). Lệnh tải runner và công cụ dòng lệnh `erp2` từ chính ứng dụng, đăng ký runner, rồi cài dịch vụ chạy nền (launchd trên macOS, systemd người dùng trên Linux).
- **Windows**: mở PowerShell, chạy `wsl --install`, khởi động lại Windows, mở Ubuntu, rồi làm như Linux. Cài Node.js và các công cụ lập trình bên trong Ubuntu. Nếu WSL không ra được internet, bật chế độ mạng phản chiếu (mirrored networking).
- Hoặc bấm **Nhờ agent cài giúp**, sao chép lời nhắc và đưa cho một agent đang chạy trên máy runner. Lời nhắc chứa mã đăng ký: chỉ đưa cho đúng agent đó.

Hộp thoại tự báo "đã kết nối" khi runner lên.

### 3. Đăng nhập công cụ lập trình trên máy runner

Trên chính máy runner, bằng đúng người dùng đã chạy lệnh cài:

- Claude Code: gõ `claude`, làm theo hướng dẫn đăng nhập bằng tài khoản Claude của bạn.
- Codex: gõ `codex`, đăng nhập bằng tài khoản ChatGPT của bạn.

Sau vài chục giây trang Runner hiện runner là **Trực tuyến** và công cụ là **Sẵn sàng**. Công cụ báo "chưa cài" hoặc "cần đăng nhập" nghĩa là bước này chưa xong; nếu vừa cài công cụ xong mà vẫn không thấy, chạy lại `nocobase-runner service install` từ terminal mà `which claude` hoặc `which codex` có kết quả, rồi khởi động lại dịch vụ.

### 4. Agent tự xuất hiện

Khi runner báo các mô hình đang có, các mô hình được gợi ý tự được thêm và bật ở **Cài đặt › AI › Agent**. Ở đó có thể tắt agent không cần, hoặc thêm mô hình khác từ danh sách mô hình khả dụng (cần mô tả "giỏi việc gì" mới bật được).

### 5. Cho người dùng chat

Mở khung ✦ (nút ở đầu trang), chọn agent của runner ở ô chọn agent, rồi chat.

Chỉ người có quyền **Dùng trợ lý AI** (Vai trò › Quyền › Trợ lý AI) mới thấy nút ✦ và gửi được tin; người khác bị từ chối ở máy chủ. Cấp quyền cho từng vai trò rồi gán vai trò cho đúng người, không cấp cho tất cả thành viên. Quyền này áp cho cả agent runner lẫn agent mô hình của ứng dụng, và cả các thao tác chạy lại một lượt chạy. Lưu ý: mặc định mọi người có quyền ấy đều chat được với mọi agent (plugin không cho đặt giá trị mặc định khác); trang Agent cho giới hạn từng agent theo vai trò.

Runner cá nhân chỉ nhận lượt chat của đúng người đã cài nó. Người khác chọn agent chạy trên runner đó sẽ thấy việc chờ mãi vì không có runner phù hợp. Muốn cả nhóm dùng một runner thì phải đổi nó sang dùng chung, và khi đó đọc kỹ mục tài khoản ở trên.

## Kiểm tra trạng thái

- Trang **Cài đặt › AI › Runner**: trạng thái Trực tuyến/Ngoại tuyến, công cụ Sẵn sàng/Cần đăng nhập, số lượt đang chạy, hạn mức. Bấm "Phát hiện lại" nếu vừa đăng nhập công cụ.
- Trên máy runner: `nocobase-runner status` cho biết kết nối và công cụ tìm thấy; `nocobase-runner logs -f` xem nhật ký.
- Runner ngoại tuyến sau khoảng 2,5 phút không có tín hiệu. Kiểm tra dịch vụ còn chạy và máy còn ra được địa chỉ ứng dụng.

## Cập nhật

Ứng dụng phục vụ đúng phiên bản runner đã đóng cùng bản triển khai. Runner cài bằng lệnh một dòng tự cập nhật giữa các lượt chạy; làm ngay bằng `nocobase-runner update`.

## Gỡ cài và thu hồi

1. Trên trang Runner, bấm **Thu hồi** ở runner đó. Từ lúc này nó không nhận thêm việc và khoá của nó mất hiệu lực. Muốn bỏ hẳn khỏi danh sách, bấm **Xoá** sau khi đã thu hồi.
2. Trên máy runner: `nocobase-runner service uninstall` (gỡ dịch vụ nền), rồi xoá thư mục cài (`~/.local/share/nocobase-runner`, và `~/.local/share/erp2` nếu không dùng công cụ dòng lệnh nữa) cùng các liên kết trong `~/.local/bin`.
3. Đăng xuất Claude Code/Codex khỏi máy đó, hoặc huỷ phiên đăng nhập ở trang tài khoản của nhà cung cấp. Nếu máy bị mất hoặc lộ, thu hồi runner trước, rồi đổi mật khẩu tài khoản Claude/ChatGPT.

## Những điều chưa thể tự kiểm trong dự án

Phần cài đặt và nối runner đã kiểm trên máy phát triển mà không cần tài khoản AI. Việc đăng nhập thật Claude Code/Codex, agent trả lời thật trong khung ✦, hạn mức và hành vi trên macOS, Windows chỉ kiểm được khi có tài khoản và máy tương ứng; hãy thử một câu hỏi đơn giản sau khi cài và báo lại nếu có lỗi.

## Runner trên VPS (container `erp-runner`)

Một runner cá nhân của tài khoản Super Admin chạy thường trực trên VPS của dự án, trong container Docker cách ly. Đây là cách chủ dự án dùng ngay mà không cần máy riêng.

**Nó là gì.** Container `erp-runner` (dự án compose `erp-runner`, tệp `deploy/runner/compose.yml`, image dựng từ `deploy/runner/Dockerfile`: Node 24, Claude Code, Codex, git). Chạy bằng người dùng `node` (không phải root), tự khởi động lại (`restart: unless-stopped`), giới hạn 1,5 GB RAM, 1,5 CPU, 512 tiến trình, mỗi lần chạy một việc. Nó chỉ có một volume tên `erp-runner_home` (thư mục home): đăng nhập Claude/Codex, cấu hình runner `~/.nocobase-runner` và thư mục làm việc nằm ở đó. Không gắn thư mục nào của máy chủ, không có Docker socket, mạng riêng, không nối vào mạng của `erp-staging`; nó gọi ứng dụng qua địa chỉ công khai `https://erpc.superbai.io/main`. Đăng nhập nằm trong volume nên giữ nguyên qua mỗi lần khởi động lại.

**Đăng nhập Claude Code** (làm một lần, trên VPS):

```
docker exec -it erp-runner claude
```

Trong màn hình đầu tiên chọn đăng nhập bằng tài khoản Claude (gói Pro/Max). Claude Code in ra một đường dẫn: mở nó trên trình duyệt của bạn, đăng nhập, chép mã trả về dán lại vào terminal. Xong thì thoát bằng `/exit`.

**Đăng nhập Codex** (làm một lần):

```
docker exec -it erp-runner codex login --device-auth
```

Lệnh in một đường dẫn và một mã thiết bị: mở đường dẫn trên trình duyệt, nhập mã, đăng nhập bằng tài khoản ChatGPT. Nếu bản Codex không có `--device-auth`, chạy `docker exec -it erp-runner codex` và chọn "Sign in with ChatGPT".

Sau đó vào **Cài đặt › AI › Runner**, bấm "Phát hiện lại" ở runner `erp-vps`: công cụ chuyển từ "cần đăng nhập" sang "sẵn sàng" và agent tương ứng hiện ở trang Agent.

**Kiểm tra trạng thái**: trang Runner (Trực tuyến/Ngoại tuyến, công cụ); trên VPS `docker ps --filter name=erp-runner`, `docker exec erp-runner nocobase-runner status`.

**Xem log**: `docker logs -f --tail 100 erp-runner` (hoặc `docker exec erp-runner nocobase-runner logs -f`).

**Khởi động lại**: `docker compose -p erp-runner -f deploy/runner/compose.yml restart` (đăng nhập và đăng ký còn nguyên).

**Cập nhật công cụ**: đổi phiên bản `CLAUDE_CODE_VERSION`, `CODEX_VERSION` trong `deploy/runner/Dockerfile`, rồi `docker compose -p erp-runner -f deploy/runner/compose.yml --env-file /srv/erp/runner/.env up -d --build` (volume giữ nguyên).

**Gỡ hẳn**: (1) trang Runner, bấm Thu hồi rồi Xoá runner; (2) `docker compose -p erp-runner -f deploy/runner/compose.yml down -v` (`-v` xoá volume, tức mất luôn đăng nhập Claude/Codex); (3) `docker rmi superbai/erp-runner:1`; (4) đăng xuất phiên ở trang tài khoản Claude/ChatGPT; (5) xoá `/srv/erp/runner/`.

**Đăng ký lại** (khi đã thu hồi hoặc mất volume): lấy mã mới (nút "Thêm runner" trên trang Runner, hoặc `docker exec erp-staging-app-1 node dist/cli/index.js agents runner-token --trust ownerOnly --owner <id người dùng> --tools claude,codex`), đặt `RUNNER_TOKEN=` trong `/srv/erp/runner/.env` rồi `up -d`; xoá dòng đó sau khi runner lên. Không dán mã vào chat hay vào git.

**Lưu ý**: agent trong container đọc/sửa được mọi thứ trong volume (kể cả phiên đăng nhập Claude/Codex) và ra được internet. Vì container không thấy cơ sở dữ liệu hay tệp của ứng dụng, rủi ro lớn nhất là lộ phiên đăng nhập AI và việc agent dùng hạn mức tài khoản của bạn. Runner này là cá nhân: chỉ lượt chat của Super Admin chạy trên nó. Kiểm cách ly bất cứ lúc nào bằng `deploy/runner/check-isolation.sh`.
