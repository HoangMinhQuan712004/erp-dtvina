# Assign To (giao việc trên chứng từ), theo Frappe

Nguồn: `frappe/desk/form/assign_to.py`, `frappe/desk/doctype/todo/{todo.json,todo.py}`,
`frappe/public/js/frappe/form/sidebar/assign_to.js`. Lệnh của chủ app (2026-12-01): bám Frappe, không thêm gì Frappe không có.

## Cái gì

Một chứng từ (hay bản ghi danh mục) có thể được **giao tay** cho một hay nhiều người. Mỗi lần giao là một ToDo (bảng `todos`):
`status` (Open, Closed, Cancelled), `priority` (High, Medium, Low, mặc định Medium), `date` ("Complete By", mặc định hôm nay),
`description` (ghi chú; trống thì "Assignment for <loại> <số>"), `referenceType`, `referenceName`, `allocatedTo`, `assignedBy`.
Không làm: `color`, `role`, `sender`, `assignment_rule` (không có Assignment Rule), `assign_to_user_group` (không có User Group).

Khác với phần "Phân việc" của quy trình (`workItems`, `.agents/rules/assignment.md`): đó là việc sinh từ bước `work`, có đơn vị,
hàng chờ, chia việc. ToDo là giao tay, không đi qua quy trình. Hai hệ không đụng nhau; chỉ chung hộp thư và quyền mở chứng từ.

## Luật theo `assign_to.py`

- **Giao** (`add`): người giao phải xem được chứng từ (`frappe.read_doc`). Người được giao phải là người dùng còn bật
  (`validate_assignees`, chỉ khi gọi từ API). Đã có ToDo Open của người đó trên chứng từ thì không tạo thêm, báo "Already in the following Users ToDo list".
- **Quyền của người được giao**: Frappe thấy họ không đọc được chứng từ thì CHIA SẺ (`add_docshare`) rồi báo "Shared with…". Ở đây
  tương đương là cột `viewerUsers` của chứng từ (cách phân việc đã dùng, `data-scope.md` "Luật tự động"): người có ToDo mở được mở
  chứng từ, không cần vai nào. Cột này dựng lại từ việc phân và ToDo mở sau mỗi thay đổi (`server/assignment/viewers.ts`).
  Danh mục không có cột đó, nên người chưa xem được bản ghi danh mục thì không giao được ("không có quyền xem", thay cho chia sẻ).
  Không gán quyền mới cho ai, không sửa vai.
- **Thông báo** (`notify_assignment`): giao thì người được giao nhận "<người giao> assigned a new task <loại> <số> to you" kèm ghi chú;
  đóng hay huỷ thì nhận "Your assignment on <loại> <số> has been removed by <người làm>". Không báo khi người giao chính là
  người được giao, hay người được giao đã bị tắt. Kênh: hộp thư và đẩy (như nhắc tên), qua hộp thư gửi (`noticeOutbox`).
- **Đóng** (`close`): chỉ chính người được giao (`Only the assignee can complete this to-do.`), Status Closed.
- **Bỏ giao** (`remove`): người xem được chứng từ, Status Cancelled. Trên giao diện nút X chỉ hiện cho chính người được giao hay người sửa được chứng từ (`assign_to.js`: `assignment === user || perm.write`).
- **Chứng từ huỷ hay xoá**: huỷ chứng từ không đụng tới ToDo (Frappe chỉ gọi `clear` và `close_all_assignments` ở Task, Issue và Assignment Rule, không có ở chứng từ kế toán). Xoá chứng từ thì xoá các ToDo của nó (`delete_references`, `frappe/model/delete_doc.py`).
- **Ghi vết**: ToDo mới ghi một dòng vào Nhật ký của chứng từ ("A assigned B: mô tả", `comment_type` Assigned); đổi trạng thái ghi
  "Assignment of B removed by A" / "A removed their assignment." (Assignment Completed). Ở đây là dòng audit `record.assign`, `record.assignClose`, `record.assignCancel`.
- **Ai thấy ToDo** (`todo.py` `has_permission`): người được giao, người giao, hay người tạo; người giữ quyền ToDo (System Manager) thấy hết. Ở đây: ba người đó; bỏ vế "thấy hết" vì không có vai tương ứng và luật cấm gán quyền mới.

## Màn hình

- **Chứng từ**: khối "Được giao" ở cột bên của trang bản ghi (như thanh bên "Assigned To"): tối đa 3 người, "Xem tất cả" mở hộp đủ danh sách;
  nút "+" mở hộp "Thêm vào việc cần làm" (Giao cho tôi, người nhận nhiều, ngày hoàn thành, mức ưu tiên, ghi chú, nút Thêm); mỗi người có nút Xong (chỉ chính họ) và nút Huỷ giao.
  Dữ liệu đi theo gói trang của bản ghi (`assignments`), không gọi riêng.
- **Việc của tôi** (ToDo list): trang `/todos` ở thanh bên, danh sách phân trang ToDo của người đăng nhập, lọc theo trạng thái (mặc định Open), cột mô tả, loại và số chứng từ (liên kết), ưu tiên, hạn, người giao; bấm dòng mở chứng từ; nút Xong. Không có "ToDo tự do" (`new_todo`) vì chủ app yêu cầu đúng Assign To.
- Thông báo mở chứng từ `/records/<loại>/<id>`.

## API (`server/routes/todo.ts`, mọi đường cần đăng nhập)

- `GET /api/documents/:type/records/:id/assignments` → ToDo Open của chứng từ (`get`).
- `POST …/assignments` `{ assignTo: [id], description?, date?, priority? }` + `Idempotency-Key` → `{ assignments, alreadyAssigned }`.
- `POST …/assignments/:userId/close`, `DELETE …/assignments/:userId` → danh sách mới.
- `GET /api/todos?status=&limit=&cursor=` → ToDo của tôi (nhận, giao, hoặc tôi tạo).
- `GET …/assignOptions?search=` → người có thể được giao (người còn bật, đã xem được hay chia sẻ được).

## Bảng

`todos` (migration `202612010300_todos`): `id`, `status`, `priority`, `dueDate`, `description`, `referenceType`, `referenceName`,
`allocatedTo`, `assignedBy`, `createdAt`, `updatedAt`; chỉ mục (`referenceType`, `referenceName`, `status`) và (`allocatedTo`, `status`, `dueDate`).

## Dùng bởi

- Lặp tự động (`assignee`, `generate_separate_documents_for_each_assignee`): bản lặp mới được giao qua `TodoService.assign`.
- Bảo trì tài sản: mỗi nhiệm vụ giao cho thành viên đội qua `TodoService.assign` (`assign_to.add`) và bỏ giao qua `remove`.
