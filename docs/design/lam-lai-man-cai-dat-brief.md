# Làm lại UI/UX các màn cài đặt: luật chung cho ba phiên (2026-12-12)

Chủ ra lệnh làm lại UI/UX 20 màn sau khi dọn cài đặt ([cai-dat-gon.md](cai-dat-gon.md)). Ba phiên, mỗi phiên một cụm. Mỗi phiên làm hai bước: **thiết kế rồi dừng chờ duyệt**, sau đó mới dựng.

## Bước 1: thiết kế (không sửa mã)

1. Mở từng màn của cụm trên dev ở 1440 và 390, **làm thật các việc chính** (thêm, sửa, tìm, xem chi tiết), ghi lại chỗ khó, chậm, thừa, khó hiểu, chữ sai nghĩa.
2. Xem mẫu: ít nhất 5 mẫu từ phần mềm tốt (Linear, Stripe, Vercel, GitHub, Notion, Odoo, Zoho, MISA…) cho đúng loại màn đó, cộng ERPNext ở http://127.0.0.1:8090 (đăng nhập bằng biến môi trường, xem `/root/.claude/projects/-root-jobs-erp2/memory/frappe-reference-app.md`; không in mật khẩu). Chụp ảnh mẫu vào `storage/ui-workflow/<thư mục của phiên>/mau/`.
3. Viết `docs/design/<tên>.md`: với từng màn, hiện trạng (ảnh), vấn đề, thiết kế mới (bố cục, luồng bấm từng bước, chữ trên màn, trạng thái trống/lỗi/đang tải, máy tính bảng và điện thoại), những gì giữ nguyên. Vẽ khung bằng HTML tĩnh nếu cần, để trong `storage/ui-workflow/<thư mục>/`.
4. Báo lại và DỪNG. Người điều phối duyệt rồi nhắn "dựng".

## Luật thiết kế đã chốt (bắt buộc)

- Tiếng Việt thường ngày của phần mềm nghiệp vụ; giữ tiếng Anh các từ: agent, runner, Skill, API key, token, prompt, plugin, model, webhook, Redis, queue, worker. Thuật ngữ khó thì kèm nghĩa ngắn.
- Không ký tự "·" để ngăn thông tin. Thẻ không có viền một bên. Không nút hình viên thuốc.
- Bảng có đường kẻ dọc mảnh giữa các cột; giữ cài đặt cột, kéo rộng cột, lọc, xuất Excel đang có.
- Mỗi trạng thái một màu tươi riêng (bảng màu ở `docs/design/table.md` mục 4).
- Xem chi tiết một bản ghi mở ngăn kéo bên phải; dòng của bảng có thông tin phụ theo `.agents/rules/line-details.md`.
- Máy tính bảng và điện thoại là hạng nhất: kiểm 1440, 1024, 768, 390 có chạm.
- Mỗi thao tác dưới 100 ms; không nhấp nháy khi đổi tab, gõ, rê chuột.
- Không bỏ tính năng nào đang có. Không thêm nút, luồng mà phần mềm không làm thật.
- Chỉ dùng token màu, shadcn/ui có sẵn (`.agents/rules/components.md`).

## Bước 2: dựng (sau khi được duyệt)

Theo AGENTS.md và rules. Lệnh nặng dưới `flock /tmp/erp2-heavy.lock`, lần lượt, vitest `--maxWorkers=2`, eslint chỉ file đã sửa. Không pkill, không db reset, không đụng staging, không push. Commit bằng index tạm (`export GIT_INDEX_FILE=$(mktemp -u); git read-tree HEAD; git add <file của mình>; git commit`), chỉ file của mình, cuối thông điệp "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>". Không git reset/checkout/stash. Ba phiên dùng chung checkout và dev (http://127.0.0.1:13100/main, đăng nhập POST /api/auth/sign-in/username bằng /root/.config/erp2-e2e.env, không in ra); đừng tắt dev của phiên khác; file locale chung chỉ commit dòng của mình.
