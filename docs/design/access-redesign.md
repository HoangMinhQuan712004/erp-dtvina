# Làm lại Người dùng, Vai trò, Tổ chức

Trạng thái: chủ dự án đồng ý ngày 2026-11-23 ("làm đi"), đang làm. Tài liệu này thay các phần giao diện tương ứng ở
[permissions.md](permissions.md) (mục 4, 8), [organization.md](organization.md) (mục Giao diện) và
[assignment.md](assignment.md) (mục Giao diện, phần Tổ chức và Quy trình). Chỗ nào hai bên khác nhau thì theo tài liệu
này; khi làm xong, các tài liệu kia được sửa cho khớp.

## Vì sao làm lại

Mô hình quyền đang ổn: vai trò theo công việc, ba phạm vi có tính chuỗi, nhóm thông tin mặc định ẩn, quyền cộng dồn
theo vai trò. Cái rối là giao diện:

- gán vai trò cho người ở sáu chỗ, gán vai trò cho đơn vị ở hai chỗ, mỗi chỗ một kiểu lưu;
- hai trang "Người dùng" (Cài đặt và Phân quyền) mở cùng một hồ sơ;
- thành viên sửa được ở bốn nơi, còn trưởng và phó chỉ đặt được trong form đơn vị;
- ba cách đếm "người giữ" vai trò; "Chức vụ" và "Chức danh" lẫn nhau; "Module" và "loại chứng từ" là một thứ;
- vai trò toàn quyền bị khoá gán mà câu báo như thể người xem thiếu quyền;
- nguồn "mặc định cho mọi người" có hiệu lực mà không hiện ở đâu;
- lịch sử quyền ở ba chỗ với ba tên.

## Nguyên tắc

1. **Mỗi quan hệ có một chỗ chính.** Quan hệ hai phía (người và vai trò, người và đơn vị) sửa được từ cả hai phía,
   nhưng hai phía dùng **chung một component**, cùng câu chữ, cùng cách lưu. Mọi chỗ khác chỉ hiện và dẫn link tới chỗ
   chính.
2. **Gán thì lưu ngay**, có toast Hoàn tác. Chỉ ma trận quyền của vai trò giữ kiểu nháp rồi bấm Lưu, vì một lần sửa
   chạm nhiều ô.
3. **Đếm người, không đếm lượt gán.** Mọi con số "người giữ" là số người thật sự nhận vai trò, mỗi người một lần, qua
   bất kỳ nguồn nào. "Lượt gán" chỉ hiện trong chi tiết Người nhận.
4. **Một tên cho một thứ**, theo bảng Từ ngữ ở cuối.

## Mô hình: giữ nguyên, thêm hai điểm

### 1. Gán vai trò tại đơn vị

Lỗ hổng hiện nay: phạm vi "Cùng đơn vị" tính theo mọi đơn vị người đó thuộc. Người là kế toán ở Phòng A và kiêm nhân
viên ở Phòng B thì có quyền kế toán trên cả chứng từ của Phòng B.

- Khi gán vai trò **trực tiếp cho một người**, có thể ghi thêm **tại đơn vị**: một hoặc nhiều đơn vị. Để trống là như
  hiện nay.
- Ghi "tại Phòng A" thì phạm vi Cùng đơn vị của **vai trò đó, với người đó** chỉ gồm Phòng A và các đơn vị con đang
  hiệu lực, cùng chuỗi của các chứng từ đó. Không cần người đó là thành viên Phòng A; ô chọn gợi ý trước các đơn vị
  người đó thuộc, làm trưởng hay phó.
- Chỉ phạm vi Cùng đơn vị bị thu hẹp. Thao tác, phạm vi Tất cả, phạm vi Cá nhân, nhóm thông tin và các luật tự động
  không đổi. Vai trò không có dòng nào ở phạm vi Cùng đơn vị thì ghi đơn vị cũng không có tác dụng; giao diện nói rõ
  điều đó ngay ở chỗ chọn.
- Cộng nhiều nguồn: người nhận cùng vai trò thêm từ một nguồn không giới hạn (gán trực tiếp không ghi đơn vị, qua đơn
  vị, là trưởng, là phó, mặc định cho mọi người) thì không giới hạn. Hai lần gán trực tiếp ghi đơn vị khác nhau thì cộng
  các đơn vị.
- Mọi đơn vị đã ghi đều hết hiệu lực (tắt, hoặc cấp trên bị tắt) thì vai trò đó không cho người đó chứng từ nào ở phạm vi
  Cùng đơn vị. Không bao giờ quay về "mọi đơn vị".
- Đơn vị đang được ghi trong một lần gán thì tính là đã dùng: thêm vào lý do không xoá được `HAS_ROLE_ASSIGNMENTS`.
- Chỉ gán trực tiếp mới ghi đơn vị. Gán qua đơn vị, trưởng, phó đã tự có đơn vị của chúng.
- Hiện ở: Người nhận của vai trò, tab Quyền của hồ sơ người dùng (vai trò kèm nhãn "tại Phòng A"), Quyền thực tế, Kiểm
  tra một chứng từ (lý do ghi "Cùng đơn vị, tại Phòng A").
- Ghi vào nhật ký đổi quyền dạng trước và sau. Xuất và nhập Excel phân quyền mang thêm cột đơn vị khi gán trực tiếp.

Đã kiểm khi viết tài liệu này: resolver của record access trong `@nocobase/authorization` chỉ nhận `principal`,
`collection` và `params` (`dist/core/record-access.d.ts`), không biết vai trò nào cấp quyền. Hướng khả thi: dòng phạm vi
Cùng đơn vị mang `params` là mã vai trò (app tự đặt khi lưu ma trận, quản trị không thấy), giới hạn đơn vị lưu ở một bảng
của app, resolver đọc giới hạn của người đó cho đúng vai trò đó. Session làm phần server kiểm lại, chọn cách, chạy thử với
dữ liệu lớn và ghi quyết định vào [build-decisions.md](build-decisions.md). Nếu không làm được mà không sửa plugin thì
dừng và báo, không tự sửa plugin.

### 2. Nguồn "mặc định cho mọi người" hiện rõ

- Người nhận của vai trò có một mục **Mọi người đã đăng nhập**, ghi rõ đang bật hay tắt, kèm số người nhận.
- Chỉ người giữ vai trò toàn quyền hệ thống đổi được. Người khác thấy câu "Chỉ quản trị hệ thống đổi được", không phải
  câu báo thiếu quyền.
- Theo AGENTS.md: không tự bật cho vai trò nào; test `authorization-assignment-safety` giữ nguyên.

## Bố cục mới

Cài đặt hệ thống, nhóm "Tài khoản và quyền", còn ba module:

| Module         | Trả lời                            | Gồm                                                                       |
| -------------- | ---------------------------------- | ------------------------------------------------------------------------- |
| **Người dùng** | ai có tài khoản, người này có gì   | danh sách, lời mời, hồ sơ mỗi người                                       |
| **Vai trò**    | vai trò này làm được gì, ai nhận   | danh sách vai trò (Quyền, Người nhận, Lịch sử quyền), Lịch sử quyền chung |
| **Tổ chức**    | đơn vị nào, ai ở đâu, ở vị trí nào | cây, sơ đồ, bảng; mỗi đơn vị: Tổng quan, Thành viên, Nhận việc            |

- "Phân quyền" đổi tên hiển thị thành **Vai trò**. Giữ nguyên route id và đường dẫn `/settings/permissions` (đổi id phải
  chuyển quyền trang đã lưu).
- Bỏ tab Người dùng của Phân quyền. Đường dẫn cũ `settings/permissions/users/:userId` chuyển sang
  `settings/users/:userId?userTab=access`; giữ route id cũ để quyền trang đã lưu vẫn đúng.

### Chỗ sửa của từng quan hệ

| Quan hệ                                               | Sửa ở (dùng chung một component)      | Lối tắt mở đúng component đó                                              | Chỉ hiện, có link                         |
| ----------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------- |
| Người và vai trò (gán trực tiếp)                      | Hồ sơ › Quyền; Vai trò › Người nhận   | danh sách Người dùng: Gán vai trò, Gỡ vai trò; dialog Mời                 | Tổ chức                                   |
| Người và đơn vị (thành viên, đơn vị chính, chức danh) | Tổ chức › Thành viên; Hồ sơ › Đơn vị  | danh sách Người dùng: Gán vào đơn vị; form tạo người (một ô Đơn vị chính) |                                           |
| Trưởng, phó, người điều phối                          | Tổ chức › Thành viên (menu từng dòng) |                                                                           | Hồ sơ › Đơn vị; Tổ chức › Nhận việc       |
| Vai trò và đơn vị, mọi trưởng, mọi phó, mọi người     | Vai trò › Người nhận                  |                                                                           | Tổ chức › Tổng quan của đơn vị            |
| Quyền của vai trò                                     | Vai trò › Quyền                       |                                                                           | Hồ sơ › Quyền thực tế                     |
| Cách nhận việc của đơn vị                             | Tổ chức › Nhận việc                   |                                                                           | Quy trình › Phân việc, ở từng bước        |
| Bước sinh việc, nơi nhận, hạn                         | Quy trình › Phân việc                 |                                                                           | Tổ chức › Nhận việc (các bước gửi về đây) |

Bỏ: ô chọn vai trò trong form tạo người dùng (tạo xong mở hồ sơ ở tab Quyền); tab Vai trò của đơn vị trong Tổ chức (và
quyền lạ "Người dùng: gán vai trò" để mở nó); ô Trưởng, Phó trong form đơn vị.

## Từng màn hình

### Người dùng

- **Danh sách** giữ như hiện nay (cột, lọc, thao tác hàng loạt, lời mời). Gán vai trò, Gỡ vai trò hàng loạt dùng
  component gán vai trò chung, có ô "tại đơn vị".
- **Form tạo người**: họ tên, tên đăng nhập, email, mật khẩu, Đơn vị chính, Chức danh. Không có vai trò. Tạo xong mở hồ
  sơ ở tab Quyền.
- **Hồ sơ**, các tab theo thứ tự:
  1. **Tài khoản**: như hiện nay.
  2. **Quyền** (mở mặc định khi đến từ Vai trò hoặc từ link "xem quyền"): khối Vai trò đang có (gán trực tiếp sửa được
     tại chỗ, kèm "tại đơn vị"; vai trò nhận qua đơn vị, trưởng, phó, mọi người hiện kèm nguồn và link, không sửa ở
     đây), rồi Quyền thực tế, rồi Kiểm tra một chứng từ.
  3. **Đơn vị**: thành viên, đơn vị chính, chức danh, sửa bằng component chung với Tổ chức › Thành viên. Vị trí trưởng,
     phó, điều phối hiện dạng nhãn kèm link "Sửa ở Tổ chức" tới đúng đơn vị.
  4. **Phiên và đăng nhập**: như hiện nay.
  5. **Lịch sử**: như hiện nay; phần thay đổi quyền dùng bảng Lịch sử quyền chung.

### Vai trò

- Tab của trang: **Vai trò**, **Lịch sử quyền**. Tab So sánh đã bỏ theo lệnh chủ dự án ngày 2026-11-23.
- **Danh sách vai trò** bên trái: tên, màu, số người nhận (đếm người). Bộ lọc "Số người nhận" lọc theo đúng số đó.
- **Đầu vai trò**: tên, mô tả, mã, số người nhận, menu Sửa thông tin, Nhân bản, Xoá. Vai trò toàn quyền có nhãn
  "Toàn quyền hệ thống" và một câu: bỏ qua mọi kiểm tra quyền, chỉ quản trị hệ thống gán được.
- **Tab Quyền** (ma trận):
  - cột đầu ghi **Loại chứng từ** ở bảng chứng từ, **Danh mục** ở bảng danh mục; ô tìm ghi "Tìm loại";
  - cột **Nhóm thông tin** (thay "Được xem thêm") có ở cả hai cách xem Gọn và Từng thao tác;
  - chưa có Xem thì chip nhóm hiện mờ, rê vào thấy "Cần quyền Xem", không biến mất;
  - giữ nháp, thanh lưu, báo xung đột như hiện nay;
  - chưa có loại chứng từ nào thì một trạng thái trống nói rõ "Chưa có loại chứng từ; quyền theo loại sẽ hiện ở đây khi
    có", và mục Quản trị vẫn dùng được.
- **Tab Người nhận**, lưu ngay, có Hoàn tác:
  - **Người**: thêm, gỡ; mỗi người có ô "tại đơn vị" (mặc định trống là mọi đơn vị);
  - **Đơn vị**: thêm, gỡ (mọi thành viên của đơn vị và đơn vị con);
  - **Theo vị trí**: hai công tắc Mọi trưởng đơn vị, Mọi phó đơn vị;
  - **Mọi người đã đăng nhập**: xem mục 2 của Mô hình;
  - bảng **Ai thực sự nhận**: Người, Cách nhận (Trực tiếp, Trực tiếp tại Phòng A, Qua đơn vị Phòng 1, Là trưởng Phòng 2,
    Là phó Phòng 2, Mọi người), mỗi người một dòng dù nhận nhiều đường; số dòng là số người nhận.
  - Vai trò toàn quyền: chỉ người giữ toàn quyền hệ thống thấy nút thêm; người khác thấy câu giải thích, không phải câu
    thiếu quyền.
- **Tab Lịch sử quyền**: bảng Lịch sử quyền chung, lọc sẵn theo vai trò.

### Tổ chức

- **Form đơn vị**: Tên, Mã, Trực thuộc, Màu. Không có Trưởng, Phó.
- **Tab Tổng quan**: thông tin đơn vị; trưởng, phó, người điều phối (chỉ hiện); **Vai trò nhận qua đơn vị này** (chỉ hiện,
  mỗi vai trò link tới Vai trò › Người nhận); tóm tắt cách nhận việc.
- **Tab Thành viên** là chỗ duy nhất trả lời "ai ở đây, ở vị trí nào":
  - bảng: Người, **Vị trí** (Trưởng, Phó, Điều phối, Thành viên; một người có thể nhiều nhãn), Chức danh, Đơn vị chính;
  - trưởng, phó, người điều phối không là thành viên vẫn có dòng, nhãn ghi rõ "không là thành viên";
  - menu từng dòng: Đặt làm trưởng (thay trưởng cũ, hỏi lại), Thêm làm phó, Thêm làm người điều phối, Bỏ vị trí, Đặt làm
    đơn vị chính, Đổi chức danh, Bỏ khỏi đơn vị;
  - giữ luật cũ: trưởng không đồng thời là phó (`HEAD_IS_DEPUTY`); người điều phối mặc định là trưởng và phó, nhãn Điều
    phối chỉ gắn cho người được thêm;
  - công tắc "Gồm cả các đơn vị bên dưới" giữ như hiện nay.
- **Tab Nhận việc**: cách nhận và các tuỳ chọn của nó như hiện nay. Danh sách người điều phối chỉ hiện (trưởng, phó và
  người được thêm), sửa ở Thành viên. Thêm mục **Các bước gửi việc về đây**: loại nguồn, loại đích, link tới bước trong
  Quy trình.
- Bỏ tab Vai trò.

### Quy trình › Phân việc

Ở mỗi bước có nơi nhận cố định, hiện cách nhận của đơn vị đó (ví dụ "Phòng 1 nhận theo Điều phối") kèm link tới tab Nhận
việc. Nơi nhận theo trường hoặc theo đơn vị của chứng từ thì ghi "tuỳ đơn vị của từng chứng từ".

### Lịch sử quyền

Một component bảng duy nhất, tên "Lịch sử quyền" ở mọi nơi: tab chung của trang Vai trò, tab của từng vai trò (lọc theo
vai trò), phần thay đổi quyền trong Lịch sử của hồ sơ (lọc theo người).

### Quyền theo trang

Không làm lại thành lớp quyền riêng. Trang nghiệp vụ sau này mở được khi người đó có Xem trên ít nhất một loại chứng từ
của phân hệ. Code cũ không gắn route được xoá: `roles.tsx`, `role-form.tsx`, `permission-workspace.ts`,
`permissions-model.ts`, `permission-filters.tsx`, `page-permissions.ts`, `permission-management-page.tsx` (kiểm không
còn ai import, kể cả test).

## Từ ngữ

| Dùng                    | Không dùng                        | Nghĩa                                               |
| ----------------------- | --------------------------------- | --------------------------------------------------- |
| Vị trí                  | Chức vụ                           | Trưởng, Phó, Điều phối, Thành viên trong một đơn vị |
| Chức danh               |                                   | chữ tự do theo từng đơn vị, chỉ để hiện             |
| Loại chứng từ, Danh mục | Module                            | dòng của ma trận quyền                              |
| Nhóm thông tin          | Được xem thêm                     | nhóm trường nhạy cảm, mức Ẩn, Xem, Xem và sửa       |
| Người nhận              | Người được gán, người giữ         | người thật sự có vai trò, qua bất kỳ nguồn nào      |
| Cách nhận               | Nguồn                             | đường người đó nhận vai trò                         |
| Tắt, Bật lại            | Khoá, bị khoá                     | trạng thái tài khoản                                |
| Lịch sử quyền           | Nhật ký đổi quyền, Thay đổi quyền | mọi thay đổi làm đổi quyền của ai đó                |
| Vai trò (tên module)    | Phân quyền, Quản lý quyền         | trang `/settings/permissions`                       |

Danh sách người dùng ở Cài đặt và ở chỗ khác vẫn hiện Vị trí suy ra từ tổ chức (Trưởng, Phó, Nhân viên khi không giữ vị
trí nào): chữ "Nhân viên" giữ, cột đổi tên thành Vị trí.

## Không đổi

Ba phạm vi và luật chuỗi, nhóm thông tin, thao tác chuẩn, quyền quản trị, luật tự động, bốn cách nhận việc, Hộp thư và
hàng chờ, API của plugin Users và Authorization, xoá hay tắt tài khoản và đơn vị, mã cố định.

## Kiểm khi làm

- Test server cho gán tại đơn vị: một người hai đơn vị chỉ thấy chứng từ của đơn vị đã ghi; cộng với nguồn không giới
  hạn; đơn vị bị tắt; Quyền thực tế và Kiểm tra một chứng từ ghi đúng lý do; lịch sử quyền; xoá đơn vị bị chặn; số câu
  SQL mỗi request không tăng theo số vai trò.
- Test client cho từng màn hình đổi; kiểm 1440, 1024, 768, 390 có chạm.
- `tests/server/authorization-assignment-safety.test.ts`, `tests/client/page-permission-titles.test.ts`, test link của
  AGENTS.md.
- Sửa cho khớp: [permissions.md](permissions.md), [organization.md](organization.md), [data-scope.md](data-scope.md),
  [assignment.md](assignment.md), `.agents/rules/users-permissions.md`, `.agents/rules/organization.md`,
  `.agents/rules/assignment.md`, chuỗi trong `client/locales`.
