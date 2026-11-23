# Thiết kế tổ chức: đơn vị, trưởng, phó, thành viên

Trạng thái: đã làm (giai đoạn 5, 2026-11-21), giao diện làm lại sau rà soát UX cùng ngày; chỗ đi khác tài liệu này ở
[build-decisions.md](build-decisions.md) giai đoạn 5 và "Làm lại Tổ chức". Các quyết định chốt ngày 2026-11-20.

Module tổ chức cho biết mỗi người thuộc đơn vị nào và ai là trưởng, phó của từng đơn vị. Bốn nơi dùng nó:

- [Bộ duyệt](approval.md): tìm người duyệt theo tổ chức, và đặt điều kiện theo đơn vị.
- Phân quyền: gán vai trò theo đơn vị, theo trưởng và theo phó.
- Phạm vi dữ liệu "Cùng đơn vị".
- [Phân việc](assignment.md): mỗi đơn vị chọn cách nhận việc và người điều phối.

Module dựng theo công thức tổ chức trong tài liệu của app
(`.agents/skills/nocobase-app-development/references/organization.md`). Khác với công thức đó, ở đây mỗi đơn vị có thêm
danh sách phó.

## Chưa làm chi nhánh, nhưng để ngỏ

Hiện app không có gì liên quan đến chi nhánh: không có bảng, không có trường, giao diện không hiện. Thiết kế chỉ giữ để
sau này thêm được:

- Cây đơn vị cho phép nhiều gốc.
- Điều kiện duyệt, nguồn người duyệt, phạm vi dữ liệu và mã thay thế trong số chứng từ đều là danh sách đăng ký mở.
- Các loại chứng từ khai báo qua một chỗ chung.
- Thông tin công ty nằm ở một chỗ trong cài đặt.

Khi cần chi nhánh, một migration thêm cột và gán toàn bộ dữ liệu cũ vào chi nhánh đầu tiên.

## Cây đơn vị theo quan hệ trực thuộc

Chỉ có một khái niệm là **đơn vị**. Đơn vị nào trực thuộc đơn vị nào thì tạo thành cây. Không phân loại khối, phòng hay
nhóm: tên đơn vị tự nói lên nó là gì.

```text
Phòng 1            trưởng: An      phó: Ánh
 └─ Phòng 2        trưởng: Bình    phó: Bảo, Bích
     ├─ Phòng 3    trưởng: Cường
     └─ Phòng 4    trưởng: Chi     phó: Công, Cẩm
         └─ Phòng 5   trưởng: Dũng      thành viên: Đạt, Đông
```

- Mỗi đơn vị gồm:
  - mã: cố định, không đổi sau khi tạo, vì quyền đã gán lưu theo mã;
  - tên;
  - đơn vị trực thuộc (cấp trên);
  - **trưởng**: tối đa một người;
  - **phó**: không giới hạn số người;
  - thứ tự hiển thị;
  - đang hoạt động hay đã tắt.
- Trưởng và phó không bắt buộc là thành viên của đơn vị. Ví dụ phó giám đốc kiêm trưởng phòng Kỹ thuật.
- Cây có bao nhiêu cấp cũng được, và được phép nhiều gốc. Không cho chọn đơn vị trực thuộc tạo thành vòng lặp.
- **Không xoá, chỉ tắt.** Một đơn vị chỉ còn hiệu lực khi nó và mọi cấp trên của nó đều đang hoạt động. Tắt Phòng 2 thì
  Phòng 3, 4 và 5 hết hiệu lực theo, nhưng dữ liệu của chúng không bị sửa.

## Thành viên

- Một người có thể thuộc nhiều đơn vị (kiêm nhiệm), trong đó có đúng một **đơn vị chính**.
- Trưởng hoặc phó của một đơn vị được coi là thuộc đơn vị đó khi tính phạm vi dữ liệu, dù không có dòng thành viên.
- Người chưa thuộc đơn vị nào vẫn dùng app bình thường. Họ chỉ không có quyền theo đơn vị và không có cấp trên.

## Cấp trên

Cấp trên tính từ một **đơn vị gốc**:

- Trong luồng duyệt, đơn vị gốc là **đơn vị ghi trên chứng từ** (xem "Chứng từ ghi đơn vị").
- Khi đẩy việc duyệt quá hạn lên cấp trên của người duyệt, đơn vị gốc là **đơn vị chính của người duyệt**.

Từ đơn vị gốc:

- **Bậc 1** là đơn vị gốc. Nếu người đang được tính (người gửi, hoặc người duyệt khi đẩy lên) là trưởng của chính đơn vị
  này thì bậc 1 là đơn vị trực thuộc bên trên.
- **Bậc N** là đi lên thêm N − 1 đơn vị theo quan hệ trực thuộc.
- Đơn vị ở bậc cần tìm chưa có trưởng thì đi tiếp lên trên. Lên tới gốc mà vẫn không có ai thì nhóm duyệt xử lý theo
  cấu hình "Không tìm được người duyệt" của nhóm ([approval.md](approval.md#nhóm-trong-cấp)).
- Đơn vị ở bậc cần tìm không có phó thì **không** đi lên tìm phó ở trên: nguồn phó cho kết quả rỗng, và nhóm xử lý theo
  cấu hình "Không tìm được người duyệt" của nhóm.

Ví dụ Đạt lập chứng từ ghi Phòng 5: bậc 1 là Phòng 5 (Dũng), bậc 2 là Phòng 4 (Chi), bậc 3 là Phòng 2 (Bình), bậc 4
là Phòng 1 (An). Còn nếu chính Dũng gửi chứng từ ghi Phòng 5, bậc 1 là Phòng 4.

## Nguồn người duyệt cho bộ duyệt

| Nguồn                               | Cách tìm                                                                     | Đạt (Phòng 5) gửi                 |
| ----------------------------------- | ---------------------------------------------------------------------------- | --------------------------------- |
| Trưởng bậc N                        | trưởng của đơn vị ở bậc N                                                    | N = 1: Dũng; N = 2: Chi           |
| Phó bậc N                           | mọi phó của đơn vị ở bậc N                                                   | N = 2: Công, Cẩm                  |
| Chuỗi trưởng đi lên                 | lần lượt trưởng bậc 1, 2, 3… Dừng sau N bậc, hoặc dừng ở một đơn vị chỉ định | dừng ở Phòng 2: Dũng → Chi → Bình |
| Trưởng hoặc phó của đơn vị chỉ định | trưởng hoặc phó của một đơn vị cố định, ví dụ phó Phòng 2                    | Bảo, Bích                         |

- **Chuỗi trưởng đi lên** đứng một mình trong một nhóm duyệt, và nhóm đó luôn quyết theo kiểu Lần lượt: mỗi trưởng
  duyệt xong mới tới trưởng kế tiếp. Người ở sâu
  trong cây đi qua nhiều bước hơn người ở nông. Ví dụ đặt "dừng ở Phòng 2": người ở Phòng 5 đi qua Phòng 5, 4, 2; người ở Phòng 3
  chỉ đi qua Phòng 3, 2.
- Cây không phân loại đơn vị, nên không có nguồn "trưởng phòng" theo nghĩa loại. Muốn tới đúng một tầng cố định thì dùng
  "dừng ở đơn vị chỉ định" hoặc "trưởng hoặc phó của đơn vị chỉ định".
- Người gửi luôn bị loại khỏi danh sách người duyệt.
- Đơn vị không có phó thì nguồn phó rỗng, xử lý theo cấu hình "Không tìm được người duyệt" của nhóm.

## Chứng từ ghi đơn vị

- Mọi chứng từ có trường **Đơn vị**. Danh mục thì không. Lúc tạo, trường này tự điền đơn vị chính của người tạo. Người tạo sửa được, nhưng
  chỉ trong số các đơn vị mình thuộc.
- Chứng từ lập từ một chứng từ khác không chép Đơn vị của nguồn. Ví dụ người Phòng 3 lập chứng từ B từ chứng từ A
  của Phòng 2 thì chứng từ B ghi Phòng 3. Xem [process.md](process.md#chuỗi-chứng-từ).
- Người tạo chuyển đơn vị thì chứng từ vẫn ở đơn vị cũ. Báo cáo theo đơn vị nhờ vậy ổn định.
- Báo cáo theo một đơn vị cộng cả các đơn vị trực thuộc bên dưới.
- Điều kiện duyệt "Đơn vị = …" có thêm lựa chọn "thuộc … hoặc cấp dưới", ví dụ "thuộc Phòng 2 hoặc cấp dưới".
- Bậc cấp trên khi duyệt tính từ đơn vị ghi trên chứng từ, không tính từ đơn vị chính của người gửi. Như vậy chứng từ
  ghi đơn vị nào thì đi theo cấp trên của đơn vị đó.

## Phân quyền theo tổ chức

Có ba loại đối tượng để gán vai trò, ngoài việc gán cho từng người:

| Gán cho       | Ai nhận                                             | Dùng cho                                             |
| ------------- | --------------------------------------------------- | ---------------------------------------------------- |
| Một đơn vị    | thành viên của đơn vị đó và của mọi đơn vị cấp dưới | quyền nền chung, ví dụ mở được các trang của phân hệ |
| Trưởng đơn vị | mọi người đang là trưởng của một đơn vị bất kỳ      | quyền quản lý                                        |
| Phó đơn vị    | mọi người đang là phó của một đơn vị bất kỳ         | quyền quản lý, thường hẹp hơn trưởng                 |

- Vai trò theo công việc vẫn gán cho từng người. Không gán cho cả đơn vị, vì như vậy mọi người
  trong đơn vị sẽ có quyền của công việc đó.
- Có thêm phạm vi dữ liệu "Cùng đơn vị", tính theo người được gán vai trò:
  - **"Cùng đơn vị"**: chứng từ ghi các đơn vị mà người được gán vai trò thuộc về, hoặc làm trưởng hay phó, cộng cả
    các đơn vị trực thuộc bên dưới, và chuỗi của các chứng từ đó ([data-scope.md](data-scope.md#ba-phạm-vi)).

  Ví dụ gán Vai trò 1 với phạm vi "Cùng đơn vị" cho Trưởng đơn vị. Khi đó Bình thấy chứng từ của Phòng 2, 3, 4 và 5,
  còn Dũng chỉ thấy chứng từ của Phòng 5.

- Bổ nhiệm, thôi chức hay chuyển đơn vị thì quyền đổi theo ngay từ lần thao tác kế tiếp, không phải sửa phần phân quyền.
- Việc duyệt một người đang giữ vẫn ở chỗ họ khi họ chuyển đơn vị, vì lần duyệt đã chụp lại người duyệt lúc gửi.

## Giao diện

Nằm ở Cài đặt hệ thống → Tổ chức.

- **Bên trái:** cây đơn vị, có ô tìm kiếm và lọc đơn vị đã tắt. Kéo một đơn vị thả vào đơn vị khác để đổi trực thuộc;
  trước khi đổi có hỏi xác nhận.
- **Form đơn vị:** Tên, Mã, Trực thuộc, Màu. Không có Trưởng, Phó: đặt ở tab Thành viên.
- **Bên phải:** đơn vị đang chọn, gồm ba tab (làm lại theo [access-redesign.md](access-redesign.md), 2026-11-23):
  - **Tổng quan:** thông tin đơn vị; trưởng, phó, người điều phối được thêm (chỉ hiện, kèm nút Sửa ở Thành viên);
    **Vai trò nhận qua đơn vị này** (chỉ hiện, mỗi vai trò link tới Vai trò › Người nhận, nơi gán vai trò cho đơn vị);
    tóm tắt cách nhận việc.
  - **Thành viên:** chỗ duy nhất trả lời "ai ở đây, ở vị trí nào". Bảng Người, **Vị trí** (Trưởng, Phó, Điều phối,
    Thành viên; một người có thể nhiều nhãn), Chức danh, Đơn vị chính. Trưởng, phó, người điều phối không là thành
    viên vẫn có dòng, ghi "không là thành viên". Menu từng dòng: Đặt làm trưởng (thay trưởng cũ thì hỏi lại), Thêm làm
    phó, Thêm làm người điều phối, Bỏ vị trí, Đặt làm đơn vị chính, Đổi chức danh, Bỏ khỏi đơn vị. Mỗi thay đổi lưu
    ngay, thông báo có Hoàn tác. Giữ luật trưởng không đồng thời là phó; nhãn Điều phối chỉ gắn cho người được thêm
    (trưởng và phó điều phối sẵn). Công tắc "Gồm cả các đơn vị bên dưới" giữ như cũ.
  - **Nhận việc:** cách nhận việc và các tuỳ chọn của nó ([assignment.md](assignment.md#bốn-cách-nhận-việc)); danh
    sách người điều phối chỉ hiện, sửa ở Thành viên; mục **Các bước gửi việc về đây**.
  - Không còn tab Vai trò của đơn vị.
- **Trong hồ sơ người dùng** ([permissions.md](permissions.md#8-người-dùng)): tab Đơn vị sửa thành viên, đơn vị chính,
  chức danh bằng cùng component với tab Thành viên (cần quyền "Tổ chức: sửa"); trưởng, phó hiện dạng nhãn kèm link
  "Sửa ở Tổ chức" tới đúng đơn vị.
- Mọi thay đổi về đơn vị, trưởng, phó, thành viên và đơn vị chính được ghi vào nhật ký ([audit.md](audit.md)).

## Dữ liệu (phác thảo)

- `orgUnits`: mã, tên, đơn vị trực thuộc, trưởng, thứ tự, đang hoạt động.
- `orgUnitDeputies`: đơn vị, người dùng. Không trùng cặp.
- `orgMemberships`: đơn vị, người dùng, đơn vị chính hay không, đang hiệu lực. Không trùng cặp (đơn vị, người dùng).
  Mỗi người tối đa một đơn vị chính.
- Trên mỗi chứng từ: trường đơn vị.
- Cách nhận việc của đơn vị và người điều phối: xem [assignment.md](assignment.md#dữ-liệu-phác-thảo).

## Đã chốt

- Đã làm (2026-11-21): dữ liệu, dịch vụ, ba loại đối tượng gán vai trò, API `/api/org/...`, trang Cài đặt hệ thống →
  Tổ chức (tab Thông tin, Thành viên, Vai trò của đơn vị) và mục "Đơn vị" trên ngăn sửa người dùng. Tab Nhận việc đã
  làm ở giai đoạn 10 (`client/pages/settings/organization/unit-intake.tsx`). Chỗ lệch và lý do ghi ở [build-decisions.md](build-decisions.md), giai đoạn 5.
- Đơn vị là một cây theo quan hệ trực thuộc, có trưởng và phó; không xoá, chỉ tắt (2026-11-20).
- Cấp trên trong luồng duyệt tính từ đơn vị ghi trên chứng từ; đẩy việc quá hạn tính từ đơn vị chính của người duyệt.
  Thiếu trưởng thì đi lên; thiếu phó thì không đi lên (2026-11-21).
- Chứng từ lập từ chứng từ khác không chép Đơn vị của nguồn (2026-11-20).
- "Chức vụ" hiện trên trang Người dùng suy ra từ đây: Trưởng, Phó, hoặc Nhân viên (2026-11-21).

## Để sau

- Chi nhánh (xem phần đầu).
- Chức vụ khác ngoài trưởng và phó, ví dụ thư ký, trợ lý.
- Nhập cây tổ chức từ Excel, hoặc đồng bộ từ hệ thống nhân sự.
- Lịch sử công tác: ai thuộc đơn vị nào, từ ngày nào đến ngày nào.
