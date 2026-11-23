# Thiết kế phạm vi dữ liệu

Trạng thái: đã làm phần server (giai đoạn 6, 2026-11-21), chưa có loại chứng từ thật nào dùng. Chủ dự án chốt hướng ngày 2026-11-20: **đơn giản, dễ dùng**. Quyết định lúc build và số đo hiệu năng ở `build-decisions.md` mục 6a–6e.

Tài liệu này trả lời: trong những loại chứng từ một người được làm, họ thấy những chứng từ nào và thấy những thông tin
nào trên đó.

Liên quan:

- [organization.md](organization.md): đơn vị, trưởng và phó.
- [approval.md](approval.md): người được giao duyệt.
- [assignment.md](assignment.md): người được giao việc và người điều phối.
- [record-page.md](record-page.md): trang chi tiết.
- [table.md](table.md): bảng.

## Quản trị cấu hình ba thứ trên một dòng

Trong trang Vai trò, mỗi loại chứng từ là một dòng. Quản trị chỉ quyết ba thứ:

```text
Vai trò: Vai trò 2
┌───────────────┬──────────────────────────────┬────────────────────────┬──────────────────┐
│ Chứng từ      │ Được làm gì                  │ Thấy những cái nào     │ Được xem thêm    │
├───────────────┼──────────────────────────────┼────────────────────────┼──────────────────┤
│ Loại A        │ ☑ Xem                        │ [Cá nhân ▾]            │ Nhóm N1: Ẩn      │
│ Loại B        │ ☑ Xem ☑ Tạo ☑ Sửa ☐ Huỷ      │ [Cùng đơn vị ▾]        │                  │
│ Loại D        │ ☐                            │                        │                  │
└───────────────┴──────────────────────────────┴────────────────────────┴──────────────────┘
```

Phác thảo để giải thích ba thứ cần đặt; giao diện đã chốt ở [roles-page-ui.md](roles-page-ui.md#6-ma-trận-quyền-tab-quyền).

1. **Được làm gì:** tích các thao tác Xem, Tạo, Sửa, Huỷ…
2. **Thấy những cái nào:** chọn **một** phạm vi, xem bảng dưới.
3. **Được xem thêm:** mỗi nhóm thông tin nhạy cảm đặt một trong ba mức Ẩn (mặc định), Xem, Xem và sửa.

## Ba phạm vi

Tên phạm vi tính theo **người được gán vai trò**. Không dùng chữ "tôi", vì người cấu hình vai trò không phải người dùng
vai trò đó.

| Phạm vi         | Người được gán vai trò thấy                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Tất cả**      | mọi chứng từ                                                                                                             |
| **Cùng đơn vị** | chứng từ ghi đơn vị họ thuộc, hoặc đơn vị họ làm trưởng hay phó, cộng các đơn vị trực thuộc bên dưới; và chuỗi của chúng |
| **Cá nhân**     | chứng từ chính họ tạo hoặc phụ trách; và chuỗi của chúng                                                                 |

Phạm vi áp cho mọi thao tác vai trò có trên những chứng từ đã có: Xem, Sửa, Huỷ… Tạo mới thì không cần phạm vi.

**Cùng đơn vị khi vai trò được gán tại đơn vị** (2026-11-23, [access-redesign.md](access-redesign.md), Mô hình 1). Gán
vai trò trực tiếp cho một người có thể ghi kèm vài đơn vị. Khi đó "Cùng đơn vị" của **vai trò đó, cho người đó** chỉ
còn các đơn vị đã ghi và các đơn vị trực thuộc đang có hiệu lực, không còn mọi đơn vị họ thuộc hay làm trưởng, phó. Đơn
vị đã ghi không cần là đơn vị họ thuộc. Vai trò khác của người đó và người khác giữ cùng vai trò không đổi.

- Người đó còn nhận vai trò qua nguồn không giới hạn (đơn vị họ thuộc được gán vai trò, mọi trưởng hay phó, mọi người
  đã đăng nhập) thì vai trò không còn bị giới hạn: các nguồn cộng lại, nguồn rộng nhất thắng.
- Mọi đơn vị đã ghi đều bị tắt thì vai trò đó cho **không chứng từ nào**, không quay về "mọi đơn vị".
- Chuỗi tính như cũ: chứng từ trên và dưới của chứng từ thuộc các đơn vị ấy.
- Quyền thực tế ghi "trực tiếp, tại Phòng A"; Kiểm tra một chứng từ ghi "Cùng đơn vị, tại Phòng A".

**Danh mục** (bản ghi dùng chung, không có trạng thái duyệt) không có đơn vị và không có chuỗi, nên chỉ có hai phạm vi: Tất cả, và
Cá nhân (danh mục chính họ tạo hoặc phụ trách). Trang Vai trò không hiện "Cùng đơn vị" ở dòng danh mục.

## Chuỗi của một chứng từ

Mỗi chứng từ ghi lại nó được tạo từ chứng từ nào. Lập trình viên khai báo liên kết này một lần cho mỗi loại chứng từ.
Nối các liên kết lại thì ra **chuỗi chứng từ**. Ví dụ trong tài liệu dùng tên chung: loại chứng từ A, B, C, D; vai trò
1, 2, 3; nhóm thông tin N1. Chưa quyết có những loại chứng từ, vai trò hay nhóm thông tin nào.

```text
A-001 (loại A) → B-12 (loại B) → C-07 (loại C) → D-20 (loại D)
```

**Chuỗi của một chứng từ** gồm:

- **phía trên**: những chứng từ nó được tạo ra từ đó, lần ngược lên tới gốc. Phía trên của D-20 là C-07, B-12 và A-001;
- **phía dưới**: những chứng từ được tạo tiếp từ nó, lần xuống tới cuối. Phía dưới của A-001 là B-12, C-07 và D-20.

Luật: một chứng từ thuộc phạm vi Cá nhân của một người thì **mọi chứng từ phía trên và phía dưới của nó cũng thuộc phạm
vi Cá nhân của người đó**. Cùng đơn vị cũng vậy.

Ví dụ:

- Lan (vai trò 1) tạo A-001. Vai trò 1 có loại B: Xem, phạm vi Cá nhân. Lan xem được B-12 người khác lập từ A-001.
- Mai (vai trò 3) tạo D-20 từ C-07. Vai trò 3 có loại B: Xem, phạm vi Cá nhân. Mai xem được B-12. Nếu vai trò 3 có thêm
  Sửa trên loại B thì B-12 nằm trong phạm vi Sửa của Mai, nhưng B-12 đã có chứng từ phía dưới nên không còn ở Nháp, và
  không sửa được.
- Vai trò không có quyền nào trên một loại chứng từ thì không mở được chứng từ loại đó, dù nó nằm trong chuỗi. Ngoại lệ
  duy nhất là các luật tự động cho người duyệt, người được giao việc và người điều phối
  ([Luật tự động](#luật-tự-động-không-cần-cài)): họ chỉ được xem, và chỉ đúng chứng từ đó.

Quyền được làm gì vẫn do các thao tác đã tích quyết định. Phạm vi chỉ quyết chứng từ nào được tính là "của mình". Làm
được thao tác hay không còn theo trạng thái của chứng từ: ví dụ chỉ sửa được ở Nháp hoặc Bị trả lại
([permissions.md](permissions.md#2-thao-tác-chuẩn)).

- **Chỉ đi thẳng lên hoặc thẳng xuống, không rẽ ngang.** Không đi lên rồi lại đi xuống nhánh khác. Ví dụ D-20 gom từ
  C-07 (thuộc chuỗi của A-001) và C-09 (thuộc chuỗi của A-002, của người khác). Nếu vai trò của Lan có Xem loại D thì
  Lan thấy D-20 vì nó nằm phía dưới A-001, nhưng không vì thế mà thấy C-09 hay A-002. Mai lập D-20 nên thấy cả hai nhánh
  phía trên.
- Chuỗi tự cập nhật. Tạo chứng từ mới từ B-12 thì nó tự vào chuỗi. Chứng từ Đã huỷ vẫn nằm trong chuỗi (để còn xem
  lại lịch sử); chứng từ bị Xoá thì ra khỏi chuỗi. Không ai phải cài gì.
- Bản nhân bản là chứng từ mới hoàn toàn, không nằm trong chuỗi của bản cũ.
- Chuỗi có giới hạn độ dài. Khi khai báo liên kết, hệ thống chặn liên kết vòng.
- Trang Vai trò không ghi giải thích trên từng dòng. Nút "Phạm vi là gì?" mở một ô giải thích ngắn kèm ví dụ.

## Nhóm thông tin nhạy cảm

- Với mỗi loại chứng từ và danh mục, lập trình viên gom các trường nhạy cảm thành nhóm. Ví dụ loại A có nhóm **N1**
  gồm vài trường số tiền và nhóm **N2** gồm vài trường liên hệ.
- Lập trình viên đánh dấu nhóm nào là **rủi ro cao** khi khai báo nhóm; trang Vai trò hiện dấu ⚠ cho nhóm đó.
- **Chưa quyết có những nhóm nào.** Tên nhóm ở mọi tài liệu (N1, N2…) chỉ là ví
  dụ để minh hoạ cơ chế. Nhóm thật của từng loại chứng từ quyết khi thiết kế loại đó.
- **Mặc định ẩn.** Vai trò không được tích nhóm nào thì không thấy nhóm đó, kể cả khi có phạm vi Tất cả.
- **Server bỏ các trường đó trước khi trả dữ liệu về.** Ẩn áp ở mọi nơi:
  - form và dòng hàng;
  - cột của bảng và hộp "Cấu hình cột";
  - phần "Tóm tắt" ở cột phải;
  - tìm kiếm và bộ lọc;
  - báo cáo và số tổng;
  - xuất Excel, API; bản in khi có phần in.
- Mỗi nhóm có ba mức cho từng vai trò: **Ẩn** (mặc định), **Xem**, **Xem và sửa**. Ví dụ muốn sửa một trường trong
  nhóm N1 thì nhóm N1 phải ở mức Xem và sửa. Trang Vai trò đặt mức này ngay trên nút của nhóm ([roles-page-ui.md](roles-page-ui.md#6-ma-trận-quyền-tab-quyền)).
- Nên thiết kế chứng từ sau chép sẵn những gì bộ phận sau cần. Ví dụ B chép sẵn từ A những trường người lập B cần,
  để họ ít phải mở A.

## Luật tự động (không cần cài)

- Người đang hoặc đã được giao duyệt một chứng từ luôn xem được chứng từ đó, và thấy **đủ mọi nhóm thông tin** trên
  chứng từ đó, để duyệt có đủ số liệu. Chỉ áp cho đúng chứng từ được giao, không mở rộng sang chứng từ khác cùng loại.
- Người đang được giao một việc lập tiếp ([assignment.md](assignment.md)) luôn xem được chứng từ nguồn của việc đó,
  kể cả khi vai trò không có Xem loại đó. Người điều phối xem được chứng từ nguồn của mọi việc chưa xong mà đơn vị mình
  đang giữ hoặc đã giao xuống người hay đơn vị trực thuộc. Luật này chỉ cho xem, chỉ đúng chứng từ nguồn của việc, không
  mở rộng sang chuỗi hay chứng từ khác cùng loại, và theo luật nhóm thông tin như thường. Sửa, Huỷ hay các thao tác khác
  vẫn theo vai trò và phạm vi.
- Người phụ trách một chứng từ đã được tính trong phạm vi Cá nhân, không phải một luật riêng.
- Chứng từ trong chuỗi mà người xem không được mở chỉ hiện loại kèm nhãn "Không có quyền xem", không có số, trạng thái
  hay liên kết. Server trả mục đó là `forbidden: true`, không id, số, trạng thái; Hoạt động cũng chỉ nhắc loại của
  chứng từ đó. Khác thiết kế (giai đoạn 11): bản đầu định hiện cả số ("A-001") kèm nhãn, nhưng số chứng từ cũng là
  thông tin của chứng từ đó nên không trả cho người không được xem.
- Dòng hàng, tệp đính kèm, bình luận và hoạt động theo quyền của chứng từ cha.
- Mọi kiểm tra do server làm, ở mọi nơi dữ liệu đi ra: danh sách, ô chọn liên kết, tìm kiếm, báo cáo, xuất Excel, API,
  và in hàng loạt khi có phần in. Không dựa vào việc giao diện ẩn hay hiện.

## Một người giữ nhiều vai trò

Ví dụ người làm cả việc của vai trò 1 và vai trò 2: gán cả hai vai trò, không cần tạo vai trò mới. Quyền được cộng lại:

- **Thao tác:** có tất cả thao tác của các vai trò.
- **Phạm vi:** tính riêng cho từng thao tác. Thao tác nào thì thấy chứng từ mà ít nhất một vai trò cho thấy với thao tác
  đó.
- **Nhóm thông tin:** một vai trò cho xem thì thấy, trên mọi chứng từ hay danh mục loại đó mà người này mở được.

Ví dụ Lan giữ cả vai trò 1 và vai trò 2. Lan tạo A-001 rồi tự tạo B-12 từ đó.

- A-001 thuộc phạm vi Cá nhân của Lan, nên Lan làm được các thao tác vai trò 1 cho phép và thấy nhóm N1. A-001 đã có B-12
  phía dưới nên không còn sửa được.
- B-12 thuộc phạm vi Cùng đơn vị của vai trò 2; Lan sửa được khi B-12 còn Nháp hoặc Bị trả lại.
- Lan lập B từ một A của người khác: A đó nằm trong chuỗi của B Lan lập, nên thuộc phạm vi Cá nhân của Lan. Vai trò 1
  cho Sửa loại A, nên Lan có quyền Sửa trên A đó khi trạng thái cho phép, và thấy nhóm N1.

Muốn người kiêm nhiệm không sửa hay không thấy nhóm N1 trên chứng từ của người khác thì tạo một vai trò riêng cho kiểu
kiêm nhiệm đó.

## Ví dụ: một chuỗi đi qua ba vai trò

| Vai trò   | Loại chứng từ | Thao tác      | Phạm vi     | Thấy nhóm N1 |
| --------- | ------------- | ------------- | ----------- | ------------ |
| Vai trò 1 | A             | Xem, Tạo, Sửa | Cá nhân     | Có           |
| Vai trò 1 | B             | Xem           | Cá nhân     |              |
| Vai trò 2 | A             | Xem           | Cá nhân     | Không        |
| Vai trò 2 | B             | Xem, Tạo, Sửa | Cùng đơn vị |              |
| Vai trò 3 | A             | Xem           | Cá nhân     | Không        |
| Vai trò 3 | B             | Xem           | Cá nhân     |              |
| Vai trò 3 | C, D          | Xem, Tạo, Sửa | Cùng đơn vị |              |

- **Lan (vai trò 1)** tạo A-001. Lan thấy A-001, sửa được khi nó còn Nháp hoặc Bị trả lại, và xem được B-12 lập từ nó.
- **Hùng (vai trò 2)** tạo B-12 từ A-001. A-001 nằm phía trên B-12 của Hùng, nên Hùng xem được A-001 mà không thấy nhóm
  N1. Hùng thấy mọi chứng từ loại B của đơn vị mình.
- **Mai (vai trò 3)** tạo C-07 từ B-12, rồi D-20 từ C-07. Mai xem được B-12 và A-001, không thấy nhóm N1. Nếu vai trò 3
  có thêm Sửa trên loại B thì B-12 nằm trong phạm vi Sửa của Mai, nhưng B-12 đã có chứng từ phía dưới nên không sửa
  được.

## Kiểm tra quyền thực tế

Trang chi tiết người dùng có mục **Quyền thực tế**. Với mỗi loại chứng từ, mục này cho biết:

- người dùng có thao tác nào, phạm vi nào, xem được nhóm thông tin nào;
- mỗi quyền đến từ đâu: vai trò gán trực tiếp (kèm đơn vị nếu gán tại đơn vị), vai trò của đơn vị, hay vai trò
  trưởng, phó.

App đã có sẵn API soi quyền; phần còn thiếu là giao diện.

## Không làm

- Ghép điều kiện HOẶC hay VÀ trong một phạm vi.
- Chọn nhiều phạm vi cho một thao tác.
- Chọn chiều đi của liên kết.
- Chia sẻ, kể cả do quản trị đặt. Plugin luật chia sẻ và plugin quyền mặc định được gỡ khỏi app
  ([platform.md](platform.md)). Plugin luật giới hạn để nguyên, chưa dùng, dành cho mục "Giới hạn theo giá trị" ở phần
  Để sau.

## Để sau

- Giới hạn theo giá trị của một trường, ví dụ chỉ làm với chứng từ có trường K bằng một giá trị
  nhất định.

## Phải kiểm khi làm

- **Đã kiểm (2026-11-21):** luật phạm vi của bộ phân quyền chỉ lọc trên cột của chính bảng, không đi qua liên kết, không
  có truy vấn con (`app-plugin-authorization/dist/server/database/scope.js`: "A Record Access scope must not traverse
  relations").
  - "Cùng đơn vị" làm được, vì lọc trên cột Đơn vị của chính chứng từ.
  - Phần chuỗi do app tự tính: app ghi lại liên kết chuỗi trong một bảng riêng, rồi tính danh sách chứng từ trong chuỗi
    của người xem. Phải chạy thử với dữ liệu lớn trước khi chốt cách lưu.
- **Đã kiểm (2026-11-21):** khi một người có nhiều vai trò khác nhau về nhóm thông tin, bộ phân quyền thu hẹp số chứng từ
  thấy được thay vì chỉ giấu cột (`authorizer.js`, hàm `resolveEffectiveScope`). Để đúng luật "nhóm thông tin cộng
  theo vai trò", app đọc hai lượt: lấy các chứng từ theo phạm vi, rồi lấy các nhóm thông tin cho đúng những chứng từ đó
  theo quyền của từng nhóm. Lọc hay sắp xếp theo một trường trong nhóm thì chỉ áp trên các chứng từ người đó xem được
  nhóm.

## Đã chốt

- Cấu hình đơn giản: ba thứ trên một dòng cho mỗi vai trò và loại chứng từ, ba phạm vi, nhóm thông tin mặc định ẩn.
- Danh mục chỉ có hai phạm vi Tất cả và Cá nhân (2026-11-21).
- Nhóm thông tin có ba mức Ẩn, Xem, Xem và sửa (2026-11-21).
- Người được giao duyệt thấy đủ mọi nhóm thông tin trên chứng từ được giao (2026-11-21).
- Bỏ phạm vi "Có liên quan" (2026-11-20). Thay bằng luật: Cá nhân và Cùng đơn vị tính cả chứng từ phía trên và phía
  dưới trong chuỗi, không rẽ ngang, và áp cho mọi thao tác vai trò có, kể cả Sửa.
- **Không có chia sẻ**, kể cả do quản trị đặt (2026-11-20, 2026-11-21). Plugin luật chia sẻ và plugin quyền mặc định
  được gỡ ([platform.md](platform.md#plugin-gỡ-ra)). Server tính "người này thấy chứng từ nào" bằng cách cộng các
  **nguồn quyền** (phạm vi của vai trò, người được giao duyệt, người được giao việc hay điều phối việc), và mục "Quyền thực tế" ghi nguồn của từng quyền.
- Vai trò gán trực tiếp có thể ghi kèm đơn vị; "Cùng đơn vị" của vai trò đó cho người đó chỉ còn các đơn vị ấy và đơn vị
  trực thuộc, trừ khi có nguồn không giới hạn; đơn vị tắt hết thì không thấy gì (2026-11-23).
