# Phân việc

Trạng thái: đã làm ở giai đoạn 10 (2026-11-21); những gì làm khác và các điểm tự chốt ở
[build-decisions.md](build-decisions.md#giai-đoạn-10-phân-việc).

Khi một chứng từ cần có chứng từ phía dưới, hệ thống tạo một **việc** và gửi về một đơn
vị. Đơn vị đó nhận việc theo cách đã chọn: có người điều phối chia xuống, giao thẳng cho một người, máy tự chia, hoặc để
ai rảnh thì nhận.

Đây không phải một module mới. Phân việc là tính năng dùng chung, giống bộ duyệt: viết một lần, module nào cần thì
dùng. Ví dụ trong tài liệu dùng tên chung (loại A, B; Phòng 1, Tổ 1), như quy ước ở
[data-scope.md](data-scope.md#chuỗi-của-một-chứng-từ).

## Ví dụ

```text
A-001 được duyệt
  → việc "Lập B từ A-001" vào hàng chờ của Phòng 1 (cách nhận: Điều phối)
      trưởng Phòng 1 chia cho Tổ 1
  → việc vào hàng chờ của Tổ 1 (cách nhận: Điều phối)
      tổ trưởng chia cho Hùng
  → Hùng lập B-12 và gửi đi, B-12 được xác nhận đủ số thì việc tự xong
B-12 được duyệt
  → việc "Lập C từ B-12" về Phòng 2 (cách nhận: Giao thẳng cho Mai)
  → việc vào hộp thư của Mai luôn, không ai phải chia
```

## Mỗi chỗ thêm gì

| Ở đâu                        | Thêm gì                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Từng module                  | lập trình viên khai báo bước nào sinh việc (ví dụ "A duyệt xong thì cần lập B"), và việc đó có cho tách theo dòng không        |
| Cài đặt hệ thống → Quy trình | quản trị chọn việc của bước đó gửi về đơn vị nào, và hạn chia, hạn làm                                                         |
| Cài đặt hệ thống → Tổ chức   | mỗi đơn vị chọn cách nhận việc và người liên quan                                                                              |
| Hộp thư                      | việc được giao cho mình, cạnh việc duyệt                                                                                       |
| Tab Hàng chờ trong Hộp thư   | người điều phối thấy việc chưa chia của đơn vị mình rồi chia; ở đơn vị chọn Hàng chờ chung thì thành viên vào đây để nhận việc |

Người dùng vẫn làm việc trong Hộp thư và trên trang chứng từ như bình thường.

## Nhận việc theo module, trên vai trò (thay phần "Bốn cách nhận việc" và "Việc gửi về đâu", 2026-12-23)

Mỗi loại phiếu chỉ một vai trò nhận, và vai trò đó phải lập được loại phiếu ấy. Có ba cách: Trưởng phòng chia, Ai
rảnh thì nhận, Luôn giao một người. Người chia là trưởng, phó phòng của người giữ vai trò; phòng, tổ không có ai thì
lên phòng cha; cả nhánh không có thì về Quản trị viên. Người được giao thẳng bị khoá hoặc mất vai trò thì việc về
người chia. Chia tự động đã bỏ. Phòng không còn chọn cách nhận việc; chưa vai trò nào nhận thì không sinh việc.

Hai mục dưới giữ lại làm lịch sử.

## Bốn cách nhận việc

Mỗi đơn vị chọn một cách:

| Cách nhận      | Việc đến thì                                                                                                                                  | Ai quyết việc vào tay ai |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Điều phối      | vào hàng chờ của đơn vị. Người điều phối chia cho một thành viên, hoặc cho một đơn vị trực thuộc; đơn vị trực thuộc lại nhận theo cách của nó | người điều phối          |
| Giao thẳng     | tự giao cho một người đã đặt sẵn                                                                                                              | đặt sẵn                  |
| Chia tự động   | máy giao cho một thành viên, theo **xoay vòng** (lần lượt từng người) hoặc **ít việc nhất** (người đang có ít việc chưa xong nhất)            | máy, theo luật           |
| Hàng chờ chung | vào hàng chờ của đơn vị. Mọi thành viên đều thấy; ai bấm "Nhận" trước thì việc thành của người đó                                             | mỗi người tự nhận        |

- Các cách lồng được vào nhau. Ví dụ Phòng 1 chọn Điều phối để chia xuống các tổ, còn Tổ 1 chọn Chia tự động cho thành
  viên trong tổ.
- **Người điều phối** mặc định là trưởng và phó của đơn vị. Có thể chỉ định thêm người khác.
- **Chia tự động** chỉ chia cho thành viên đang hoạt động, và có thể loại bớt người khỏi danh sách nhận. Đếm "ít việc
  nhất" tính mọi việc chưa xong của người đó, ở mọi loại.
- Đơn vị chưa chọn cách nào thì mặc định là Điều phối.
- Đổi cách nhận chỉ áp cho việc đến sau. Việc đang nằm trong hàng chờ vẫn giữ nguyên.

## Việc gửi về đâu

Khai ở Quy trình, cho từng bước sinh việc. Đơn vị nhận lấy theo một trong ba cách:

- một đơn vị cố định, ví dụ Phòng 1;
- theo một trường kiểu đơn vị trên chứng từ nguồn, ví dụ nơi thực hiện được chọn trên A;
- đơn vị ghi trên chứng từ nguồn.

Bước nào không bật phân việc thì như hiện nay: ai có quyền Tạo và xem được nguồn thì tự lập từ nút "Tạo ▾".

## Tách theo dòng

- Từng module khai báo bước đó có cho tách theo dòng không.
- Nếu có: người điều phối chọn một số dòng của chứng từ nguồn rồi chia riêng. Việc được tách thành nhiều việc, mỗi việc
  một nhóm dòng, mỗi việc đi một nơi.
- Nếu không: một việc là cả chứng từ nguồn.
- Tách theo số lượng trong một dòng: để sau.

## Một việc đi thế nào

| Trạng thái     | Nghĩa là                                            |
| -------------- | --------------------------------------------------- |
| Trong hàng chờ | đang ở hàng chờ của một đơn vị, chưa có người       |
| Đã giao        | đã có người được giao                               |
| Xong           | chứng từ đã xác nhận phủ hết số còn lại             |
| Đã huỷ         | chứng từ nguồn bị huỷ hoặc đóng trước khi việc xong |

Trạng thái của việc hiện bằng nhãn xám, không dùng bảng màu trạng thái chứng từ ở [table.md](table.md), vì việc là phần
việc của người làm, không phải trạng thái của chứng từ. Áp ở mọi nơi việc hiện ra: Hộp thư, tab Hàng chờ, khối
Chứng từ liên quan.

- **Sinh việc:** khi chứng từ nguồn tới bước đã khai báo, thường là Đã duyệt.
- **Ai lập được:** chứng từ phía dưới của một việc chỉ do người được giao lập. Người điều phối của đơn vị đang giữ việc
  cũng tự lập được, không cần chia cho ai. Người khác không thấy loại đó trong nút "Tạo ▾" của chứng từ nguồn. Quản trị hệ thống
  luôn lập được (đổi 2026-12-24); việc vẫn ở người đang giữ và xong theo số đã xác nhận.
- **Xong** (đổi 2026-12-23): khi số lượng còn lại bằng 0 theo chứng từ ĐÃ XÁC NHẬN, hoặc nguồn bị đóng. Chứng từ
  nháp không làm việc xong; màn cho mở tiếp nháp đó. Làm một phần thì việc vẫn mở, có số đã làm và còn lại.
- **Huỷ phiếu, trả hàng, mở lại đơn:** còn thiếu thì việc mở lại cho người cũ. Xoá nháp không đổi ai đang giữ việc.
- **Trả lại:** người được giao trả lại việc, bắt ghi lý do. Việc về hàng chờ của đơn vị đã giao cho họ, và người điều
  phối của đơn vị đó chia lại bằng tay, dù đơn vị chọn cách nhận nào.
- **Chia lại:** người điều phối lấy lại việc đã giao cho người khác hay đơn vị trực thuộc, khi việc chưa xong.
- **Người được giao rời đơn vị hoặc bị tắt tài khoản:** việc chưa xong về hàng chờ của đơn vị.
- **Chứng từ nguồn Tạm dừng:** việc vẫn nằm đó, có nhãn "Nguồn đang tạm dừng", chưa lập được.
- **Chứng từ nguồn bị Huỷ hoặc Đóng:** việc chưa xong chuyển sang Đã huỷ, báo cho người đang giữ.

## Hạn và nhắc

- Mỗi bước sinh việc có hai hạn, tính bằng giờ đồng hồ như bên duyệt ([approval.md](approval.md)):
  - **hạn chia:** việc nằm trong hàng chờ quá hạn này thì nhắc người điều phối, rồi báo trưởng đơn vị cấp trên;
  - **hạn làm:** việc đã giao quá hạn này mà chưa xong thì nhắc người được giao, rồi báo người điều phối.
- Để trống thì không nhắc.
- Nhắc theo bảng thông báo bên dưới.

## Thông báo

| Khi                                   | Gửi cho                                           | Hộp thư | Thông báo trình duyệt | Email |
| ------------------------------------- | ------------------------------------------------- | ------- | --------------------- | ----- |
| có việc mới trong hàng chờ            | người điều phối, hoặc thành viên (Hàng chờ chung) | có      | có                    |       |
| được giao việc                        | người được giao                                   | có      | có                    | có    |
| việc bị trả lại                       | người điều phối                                   | có      | có                    | có    |
| việc bị lấy lại để chia lại           | người đang giữ                                    | có      |                       |       |
| việc bị huỷ vì nguồn bị huỷ hoặc đóng | người đang giữ                                    | có      | có                    |       |
| quá hạn chia, quá hạn làm             | như mục "Hạn và nhắc"                             | có      | có                    | có    |

- Nội dung chỉ gồm loại chứng từ, số, việc cần làm và hạn. Không đưa nhóm thông tin nhạy cảm vào, như bên duyệt
  ([approval.md](approval.md#giao-diện)).
- Bấm vào thông báo thì mở thẳng việc trong Hộp thư.

## Xem được chứng từ nguồn

Người được giao phải mở được chứng từ nguồn để lập tiếp. Một luật tự động cho họ xem đúng chứng từ nguồn của việc
đang được giao ([data-scope.md](data-scope.md#luật-tự-động-không-cần-cài)). Người điều phối xem được chứng từ nguồn của
mọi việc chưa xong mà đơn vị mình đang giữ hoặc đã giao xuống. Luật này chỉ cho xem; Sửa, Huỷ vẫn theo vai trò.

Bộ phân quyền chỉ lọc theo cột của chính bảng, không đi qua bảng khác. Muốn làm được như trên thì chứng từ nguồn phải
lưu sẵn danh sách người được giao và đơn vị đang giữ việc, cập nhật mỗi lần chia. Cách này giống cách xử lý chuỗi chứng
từ; cần kiểm khi làm.

## Giao diện

**Hộp thư:** việc được giao hiện cạnh việc duyệt. Mỗi việc ghi chứng từ nguồn, các dòng nếu đã tách, đơn vị giao, hạn.
Có hai nút: "Lập B" mở form lập chứng từ phía dưới, đã điền sẵn từ nguồn; và "Trả lại".

**Tab Hàng chờ** trong Hộp thư (`/inbox`). Chỉ hiện cho người điều phối, và cho thành viên của đơn vị chọn Hàng chờ chung.

- Bảng theo khuôn [table.md](table.md), gồm các cột: Chứng từ nguồn, Việc, Đơn vị, Đến lúc, Hạn chia.
- Người giữ nhiều đơn vị lọc được theo đơn vị.
- Chọn một hoặc nhiều việc, rồi mở menu Thao tác:
  - "Chia cho…" mở danh sách thành viên và đơn vị trực thuộc, mỗi người kèm số việc chưa xong;
  - "Tự làm";
  - "Tách dòng", khi module cho tách.
- Ở đơn vị chọn Hàng chờ chung, mỗi dòng có nút "Nhận".

**Trang chứng từ nguồn:** khối Chứng từ liên quan ([record-page.md](record-page.md)) hiện cả việc chưa xong. Ví dụ "Lập
B: đang ở Tổ 1, chờ chia" hoặc "Lập B: đã giao Hùng, hạn 25/11".

**Cài đặt hệ thống → Quy trình:** mở một loại chứng từ thì có mục **Phân việc**, liệt kê các bước sinh việc. Mỗi bước
có: bật hay tắt, việc gửi về đâu, hạn chia, hạn làm. Bước có nơi nhận cố định thì ghi cách nhận của đơn vị đó (ví dụ
"Phòng 1 nhận việc theo Điều phối") kèm link tới tab Nhận việc của đơn vị (link chỉ hiện với người xem được Tổ chức);
nơi nhận theo trường hoặc theo đơn vị của chứng từ thì ghi "tuỳ đơn vị của từng chứng từ".

**Cài đặt hệ thống → Tổ chức:** mỗi đơn vị có tab **Nhận việc**:

- cách nhận;
- người nhận (Giao thẳng);
- kiểu chia và danh sách người nhận (Chia tự động);
- người điều phối chỉ hiện (trưởng, phó và người được thêm, ghi rõ ai được thêm); thêm hay bỏ người điều phối ở tab
  Thành viên (menu dòng: Thêm làm người điều phối, Bỏ vị trí). Tổng quan của đơn vị cũng hiện người điều phối được thêm;
- **Các bước gửi việc về đây:** các bước đang bật có nơi nhận cố định là đơn vị này, mỗi bước ghi loại nguồn và trạng
  thái sinh việc, kèm link tới loại đó trong Quy trình. Bước chọn đơn vị theo trường hay theo đơn vị của chứng từ không
  liệt kê.

## Quyền

- Chia, nhận, trả lại việc không phải quyền tích trong trang Vai trò. Ai làm được gì là do vị trí trong đơn vị: người
  điều phối, thành viên, người được giao.
- Người được giao vẫn phải có quyền Tạo loại chứng từ phía dưới thì mới lập được.
- Cấu hình ở Quy trình cần quyền quản trị mới "Quy trình: quản lý phân việc"
  ([permissions.md](permissions.md#3-quyền-quản-trị)).
- Cấu hình ở Tổ chức dùng quyền "Tổ chức: sửa".

## Ghi lại

Mỗi lần sinh việc, chia, nhận, trả lại, chia lại, xong hay huỷ đều ghi vào mục Hoạt động của chứng từ nguồn và vào nhật
ký ([audit.md](audit.md)). Mỗi dòng ghi ai làm, từ đâu, sang đâu, và lý do nếu có.

## Dữ liệu (phác thảo)

- `workSteps`: loại nguồn, loại đích, bật hay tắt, cách chọn đơn vị nhận (cố định, theo trường, theo đơn vị nguồn), hạn
  chia, hạn làm. Mỗi lần lưu là một phiên bản, như tham số quy trình.
- `workItems`: bước, chứng từ nguồn, các dòng (nếu tách), đơn vị đang giữ, người được giao, trạng thái, lúc đến, hạn,
  chứng từ phía dưới đã lập.
- Trên đơn vị (`orgUnits`): cách nhận, người nhận giao thẳng, kiểu chia tự động, vị trí xoay vòng.
- `orgUnitDispatchers`: đơn vị, người dùng. Danh sách người điều phối thêm, ngoài trưởng và phó.
- `orgUnitAutoAssignees`: đơn vị, người dùng. Danh sách nhận khi Chia tự động; để trống là mọi thành viên.
- Trên chứng từ nguồn: danh sách người được giao và đơn vị đang giữ việc, để phạm vi lọc được.
- Chia việc và trả lại khoá dòng việc trong giao dịch, để hai người điều phối không chia cùng một việc. "Nhận" ở Hàng
  chờ chung cũng vậy: ai bấm trước thì được, người sau thấy báo việc đã có người nhận.

## Các bước nối sẵn (2026-12-23)

| Nguồn                            | Việc             | Chứng từ               | Phòng gợi ý       |
| -------------------------------- | ---------------- | ---------------------- | ----------------- |
| Đơn bán, còn hàng phải giao      | Giao hàng        | Phiếu giao             | Kho               |
| Đơn bán, có hàng phải làm        | Lập lệnh         | Lệnh sản xuất          | Sản xuất          |
| Phiếu giao                       | Lập hoá đơn bán  | Hoá đơn bán            | Bán hàng          |
| Yêu cầu vật tư mua               | Đặt mua          | Đơn mua                | Mua hàng          |
| Yêu cầu vật tư chuyển, xuất dùng | Cấp hàng         | Phiếu kho              | Kho               |
| Đơn mua                          | Nhận hàng        | Phiếu nhận             | Kho               |
| Phiếu nhận                       | Lập hoá đơn mua  | Hoá đơn mua            | Mua hàng          |
| Lệnh sản xuất                    | Xuất nguyên liệu | Phiếu xuất nguyên liệu | Kho               |
| Lệnh sản xuất                    | Nhập thành phẩm  | Phiếu nhập thành phẩm  | Kho hoặc Sản xuất |

Mục bị tắt thì việc của nó không có. Phòng chỉ là gợi ý, không tự gán theo tên. Bước chưa bật thì ai có quyền vẫn lập
như trước.

## Đã chốt

- Phân việc là tính năng dùng chung, không phải module mới (2026-11-21).
- Bốn cách nhận việc: Điều phối, Giao thẳng, Chia tự động, Hàng chờ chung; lồng được qua các đơn vị trực thuộc
  (2026-11-21).
- Cho tách theo dòng hay không là do từng module khai báo (2026-11-21).

- Giao thẳng cho người đang nghỉ thì theo uỷ quyền duyệt của họ nếu đang có (một bước), không thì vào người đó
  (2026-11-21, giai đoạn 10).

## Còn mở

- Tách theo số lượng trong một dòng: chưa làm.
- Báo cáo khối lượng việc theo người và theo đơn vị: chưa làm.
