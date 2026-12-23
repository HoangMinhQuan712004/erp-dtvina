# Nhật ký hệ thống

Trạng thái: đã làm (giai đoạn 3, bản 2 ở 6j và 6k; 2026-11-21); quyết định và phần còn thiếu ở `build-decisions.md`.
Module này ghi lại **ai, làm gì, vào cái gì, lúc nào, từ đâu** (IP, thiết bị, hệ điều
hành, trình duyệt). Mọi nhật ký ở các tài liệu khác đều ghi vào chung một kho này. Mục Hoạt động trên chứng từ, nhật ký
đổi quyền, lịch sử đánh số và nhật ký tham số quy trình chỉ là các cách xem đã lọc sẵn của kho.

## Mỗi dòng nhật ký gồm

| Thông tin  | Nội dung                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| Thời gian  | giờ server, chính xác tới mili giây; hiện theo múi giờ người xem                                     |
| Người làm  | người dùng; "Hệ thống" (bước tự chuyển, lịch chạy); hoặc API key kèm chủ của key                     |
| Làm thay   | khi duyệt nhờ uỷ quyền: ghi cả người được uỷ quyền và người uỷ quyền                                 |
| Hành động  | mã chuẩn, ví dụ Tạo, Sửa, Xoá, Huỷ, Gửi duyệt, Duyệt, Đăng nhập, Xuất Excel                          |
| Nhóm       | Dữ liệu, Lấy dữ liệu ra, Đăng nhập và bảo mật, Quản trị (mục "Ghi những gì")                         |
| Đối tượng  | loại và mã bản ghi, kèm số hoặc tên **chụp lại lúc ghi**, để bản ghi đã xoá hay đổi tên vẫn đọc được |
| Thay đổi   | từng trường cũ → mới; dòng con ghi thêm, bớt, sửa từng dòng. Riêng lần Xoá thì chụp toàn bộ nội dung |
| Kết quả    | Thành công, Bị từ chối (không đủ quyền, sai trạng thái), Lỗi                                         |
| Lý do      | lý do người dùng nhập khi Huỷ, Đóng, Từ chối; hoặc lý do bị từ chối                                  |
| Nguồn      | Giao diện, API key, Nhập Excel, Hệ thống                                                             |
| IP         | IP thật của người dùng, không phải IP của reverse proxy (mục "IP và thiết bị")                       |
| Thiết bị   | loại thiết bị, hệ điều hành, trình duyệt và phiên bản; giữ thêm chuỗi User-Agent gốc                 |
| Phiên      | mã phiên đăng nhập, để gom mọi thao tác của một lần đăng nhập                                        |
| Mã yêu cầu | `requestId`, trùng với log kỹ thuật, để lập trình viên dò lỗi                                        |

## Ghi những gì

| Nhóm                                                                                                                                                                                                                                                                                            | Ghi                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dữ liệu                                                                                                                                                                                                                                                                                         | tạo, sửa, xoá, nhân bản; mọi lần chuyển trạng thái và bước Hệ thống tự chuyển; thao tác duyệt (duyệt, từ chối, thêm người, chuyển, cho ý                                                                                   |
| kiến) và uỷ quyền duyệt; việc kéo theo lỗi hẳn và lần "Chạy lại"; đổi người phụ trách; sinh, chia, nhận, trả lại, chia lại, xong, huỷ việc ([assignment.md](assignment.md)); bình luận và tệp của bình luận; nhập Excel (một dòng cho cả lần nhập, một dòng cho từng bản ghi, cùng mã lần nhập) |
| Lấy dữ liệu ra                                                                                                                                                                                                                                                                                  | xuất Excel (loại, bộ lọc, các cột, số dòng, có nhóm thông tin nhạy cảm nào); in, tải PDF khi có phần in; tải tệp của bình luận; lượt mở xem ở loại đã bật ghi lượt xem                                                     |
| Đăng nhập và bảo mật                                                                                                                                                                                                                                                                            | đăng nhập thành công; đăng nhập sai (ghi cả tên đăng nhập đã gõ); đăng xuất; phiên bị thu hồi; khoá, mở khoá, tắt, bật tài khoản; đổi và đặt lại mật khẩu; tạo, thu hồi API key; bị từ chối quyền, kể cả khi gọi thẳng API |
| Quản trị                                                                                                                                                                                                                                                                                        | phân quyền ([permissions.md](permissions.md#7-nhật-ký-đổi-quyền)); tổ chức, kể cả cách nhận việc của đơn vị; người dùng; quy trình (tham số, luồng duyệt, uỷ quyền, phân việc); đánh số chứng từ; cài đặt hệ thống khác    |

**Không ghi:**

- lượt mở xem danh sách hay chứng từ ở những loại chưa bật ghi lượt xem;
- giá trị của mật khẩu, token, khoá bí mật. Chỉ ghi "đã đổi".

**Ghi lượt xem theo từng loại.** Lập trình viên khai báo loại nào ghi lượt mở xem. Mặc
định là không ghi. Mỗi người chỉ có một dòng cho một bản ghi trong một phiên.

## IP và thiết bị

- Server lấy IP từ kết nối. Nếu app chạy sau reverse proxy thì phải khai báo proxy tin cậy, và chỉ đọc `X-Forwarded-For`
  khi yêu cầu đến từ proxy đó. Như vậy người dùng không tự khai được IP giả.
- Thiết bị, hệ điều hành và trình duyệt được tách từ User-Agent ngay lúc ghi.
- Giao diện ghi rõ hai điều: IP có thể là IP chung của cả công ty, và User-Agent có thể bị giả. Đây là dấu vết để tra,
  không phải bằng chứng.
- Không tra vị trí theo IP. Làm vậy phải gửi IP ra dịch vụ ngoài.

## Ghi thế nào cho tin được

- **Chỉ server ghi.** Người làm, IP và thiết bị đều lấy từ yêu cầu gửi tới server. Trình duyệt không tự gửi dòng nhật
  ký.
- **Ghi cùng giao dịch với thay đổi.** Nhật ký không ghi được thì thay đổi cũng không được lưu. Lần bị từ chối và lần
  đăng nhập sai thì ghi riêng, vì không có thay đổi nào đi kèm.
- **Mọi đường ghi phải đi qua app.** API gốc của bộ phân quyền và của plugin Người dùng ghi thẳng, không để lại nhật ký.
  App phải bọc các đường đó bằng route riêng có ghi nhật ký, và không mở đường gốc cho người dùng thường.
- **Thao tác do plugin trả lời** (đăng nhập, mật khẩu, tạo sửa người dùng qua API gốc, API key, gán vai trò qua route
  plugin). Khác thiết kế: app không bọc lại route của plugin (AGENTS.md cấm khai lại route của plugin) và không vào được
  transaction của plugin, nên dùng hộp chờ `auditOutbox`. Trước khi plugin chạy, app ghi một dòng chờ; plugin trả lời
  xong thì ghi dòng thật và xoá dòng chờ trong một transaction. Ghi lỗi hay request chết giữa chừng thì việc quét mỗi
  phút chuyển dòng chờ cũ hơn hai phút vào nhật ký, kèm kết quả nếu đã biết, không thì "Không rõ kết quả"
  (`OUTCOME_UNKNOWN`). Không ghi được dòng chờ thì thao tác quản trị và đổi mật khẩu bị từ chối 503
  `AUDIT_UNAVAILABLE` trước khi plugin chạy; đăng nhập, đăng xuất vẫn cho qua rồi ghi sau. Chi tiết ở
  [build-decisions.md](build-decisions.md#làm-chặt-sau-khép-lại-2026-11-22-nhật-ký-của-plugin-và-tệp-đính-kèm).
- **Chỉ thêm.** Không có giao diện hay API nào để sửa hoặc xoá từng dòng, kể cả với quản trị cao nhất.
- **Nhóm thông tin nhạy cảm.** Giá trị cũ và mới vẫn được ghi. Lúc xem, chỉ người có nhóm đó mới thấy giá trị
  ([data-scope.md](data-scope.md#nhóm-thông-tin-nhạy-cảm)). Người khác chỉ thấy "Đã đổi N1".

## Lưu giữ

Cài đặt hệ thống → Nhật ký có tab **Thời hạn giữ**, một bảng theo nhóm:

| Nhóm                 | Mặc định |
| -------------------- | -------- |
| Dữ liệu              | lâu dài  |
| Lấy dữ liệu ra       | lâu dài  |
| Đăng nhập và bảo mật | lâu dài  |
| Quản trị             | lâu dài  |

- Hằng ngày có lịch chạy xoá theo lô các dòng đã quá hạn. Mỗi lần xoá cũng được ghi lại một dòng.
- Phải hỏi kế toán về thời hạn giữ nhật ký của chứng từ kế toán theo luật hiện hành trước khi đặt.
- Lịch sử chạy của bộ máy vòng đời nằm trong bộ máy đó. Nó theo thời hạn của nhóm Dữ liệu và không được tự xoá sớm hơn.
- Log kỹ thuật (`storage/logs`) là chuyện riêng, xem [logging.md](logging.md).

## Giao diện

Trạng thái: bản 2, đã chốt (chủ dự án, 2026-11-21); phần dữ liệu và server đã làm (giai đoạn 6j), giao diện
làm ở 6k. Bản 1 đã làm ở giai đoạn 3; bản 2 thay nó vì ba
chỗ chủ dự án chỉ ra: không lọc được theo phân hệ và module, không biết tài khoản nào làm và thuộc đơn vị nào, và thanh
lọc phía trên bảng cùng phần phân trang không giống phần còn lại của app.

**Cài đặt hệ thống → Nhật ký** có hai tab: **Hoạt động** và **Thời hạn lưu**. Tên tab không lặp tên module, nên
breadcrumb đọc là "Cài đặt hệ thống › Nhật ký › Hoạt động".

Mô tả trang: "Ai đã làm gì, ở phân hệ và module nào, lúc nào." Câu nhắc về IP và User-Agent rời khỏi đầu trang, chuyển
vào ngăn chi tiết, cạnh hai thông tin đó.

### Theo phân hệ và module

- Mỗi dòng nhật ký thuộc một phân hệ và một module, ghi lúc ghi dòng:
  - thao tác trên chứng từ hay danh mục: phân hệ của loại chứng từ đó (cùng danh sách phân hệ với ma trận ở Phân
    quyền), module là chính loại chứng từ, ví dụ Bán hàng › Đơn hàng bán;
  - thao tác quản trị: phân hệ Cài đặt hệ thống, module là thẻ tương ứng, ví dụ Cài đặt hệ thống › Phân quyền,
    Cài đặt hệ thống › Tổ chức;
  - đăng nhập, đăng xuất, đổi mật khẩu, khoá tài khoản: Cài đặt hệ thống › Tài khoản và đăng nhập.
- Lọc bằng ô chọn **Phân hệ / module** đứng đầu thanh phía trên bảng (chủ dự án chọn ô chọn thay cho cây bên trái,
  2026-11-21, vì Cài đặt hệ thống đã có tầng 2 nên thêm cây là ba cột). Danh sách xổ xuống gồm "Tất cả", rồi từng phân
  hệ làm tiêu đề nhóm, dưới là các module của nó; chọn tiêu đề phân hệ thì xem mọi module trong đó. Có ô tìm trong danh
  sách. Chỉ hiện phân hệ và module đã có dòng nhật ký. Trên điện thoại ô này đứng đầu ngăn lọc.
- Bảng có cột **Module**, ghi "Phân hệ › Module". Khi đã chọn một module thì cột này ẩn, vì dòng nào cũng
  giống nhau.
- Bốn nhóm cũ (Dữ liệu, Lấy dữ liệu ra, Đăng nhập và bảo mật, Quản trị) không còn là lọc chính. Chúng thành bộ lọc
  **Loại thao tác**, và vẫn là đơn vị đặt thời hạn lưu.

### Ai làm, thuộc đơn vị nào

- Cột **Người thực hiện** có hai dòng: tên hiển thị, dưới là tài khoản (tên đăng nhập hoặc email) và đơn vị. Ví dụ
  "Nguyễn Văn An", dưới là "an.nguyen@congty.vn, Phòng Kinh doanh 1".
- Đơn vị là **đơn vị chính của người đó lúc làm**, chụp lại khi ghi, nên người chuyển phòng sau này thì dòng cũ vẫn
  đúng phòng cũ. Người kiêm nhiệm thì ngăn chi tiết liệt kê đủ các đơn vị lúc đó, đơn vị chính đứng đầu.
- Bước tự chạy ghi "Hệ thống", không có tài khoản và đơn vị. Gọi bằng API key thì ghi tên key, dưới là chủ key và đơn
  vị của chủ key.
- Bấm tên người thực hiện thì mở trang người dùng đó trong Phân quyền, nếu người xem có quyền.
- Lọc được theo người thực hiện (ô chọn người, tìm theo tên hoặc tài khoản) và theo đơn vị (ô chọn đơn vị, có "gồm cả
  đơn vị cấp dưới", mặc định bật, như lọc đơn vị ở danh sách chứng từ).

### Thanh phía trên bảng

Một hàng, theo cùng khuôn với các bảng khác của app, thay cho chín ô nhập xếp thành ba hàng như bản 1:

- Bên trái: ô **Phân hệ / module**, rồi ô tìm (tìm theo tên người, tài khoản, tên đối tượng, IP), rồi ô **Khoảng thời gian**, rồi ô **Người thực
  hiện**, rồi nút **Lọc** mở popover chứa các bộ lọc ít dùng: Đơn vị, Thao tác, Loại thao tác, Kết quả, Nguồn, IP.
  Nút Lọc hiện số bộ lọc đang áp; có nút × để xoá hết.
- Khoảng thời gian dùng các khoảng có sẵn của lọc nâng cao ([table.md](table.md#lọc-nâng-cao)): hôm nay, hôm qua, 7
  ngày qua, 30 ngày qua, tháng này, tháng trước, và "Tuỳ chọn" mở lịch chọn từ ngày, đến ngày. Ngày hiện theo dạng
  ngày/tháng/năm, không dùng ô ngày mặc định của trình duyệt.
- Không còn lối tắt hay lọc sẵn (chủ dự án bỏ ngày 2026-11-22). "Đăng nhập sai", "Bị từ chối quyền" và "Lỗi" là điều
  kiện của nút Lọc (Thao tác và Kết quả); link cũ có `preset=` được đổi thành các điều kiện đó khi mở. Khác thiết kế:
  bản 2 đặt hai lối tắt dạng nút bật tắt trên hàng, đợt A2 thay bằng ô số liệu, rồi cả hai bị bỏ theo
  [table.md](table.md#số-liệu-trên-trang-danh-sách).
- Bên phải: Xuất Excel (khi có quyền) và nút chọn cột.
- Thao tác chọn bằng danh sách có tên dễ đọc, lọc theo module đang chọn, không bắt gõ mã như
  `permission.roleDelete`. Lọc theo một bản ghi cụ thể đi từ ngăn chi tiết ("Các thao tác khác trên đối tượng này"),
  không có ô gõ mã bản ghi.
- Mọi bộ lọc nằm trên URL như các bảng khác.

### Bảng

- Cột mặc định: Thời gian, Người thực hiện, Module, Thao tác, Đối tượng, Kết quả, IP. Thiết bị, Nguồn và Loại thao
  tác có trong nút chọn cột nhưng ẩn sẵn, để bảng không tràn ngang ở 1440px.
- Thao tác luôn hiện tên tiếng Việt ("Xoá vai trò", "Tắt tài khoản"), không hiện mã. Mã chưa có tên thì hiện mã kèm
  dấu hiệu thiếu bản dịch, và test độ phủ bản dịch phải bắt được.
- Đối tượng hiện số hoặc tên chụp lúc ghi, dưới là loại đối tượng bằng chữ ("Người dùng", "Vai trò"). Không hiện mã số
  nội bộ như `398857502457858`; dòng cũ không có tên thì hiện "Người dùng đã xoá" hoặc tên hiện tại nếu còn.
- Kết quả: thành công là chữ thường, không có nền; bị từ chối và lỗi mới có nhãn màu, để mắt dừng đúng chỗ cần xem.
- Thời gian không in đậm.

### Phân trang

Giống mọi bảng khác của app: cuối bảng bên phải là "Số dòng mỗi trang", "Trang N" và bốn nút đầu, trước, sau, cuối;
bên trái để trống, chỉ hiện "đã chọn x / y" khi đang chọn dòng (2026-11-22: chân bảng không ghi số dòng, xem
[table.md](table.md) mục "Số liệu trên trang danh sách"). Bỏ hai nút "Mới hơn", "Cũ hơn" của bản 1.

- Server vẫn đi trang bằng con trỏ thời gian, để trang sâu không chậm; giao diện chỉ đổi cách trình bày.
- Server vẫn đếm tối đa đến 1.000 dòng, như danh sách chứng từ, để biết số trang. Quá mức đó thì chân bảng ghi
  "Trang N" không kèm tổng số trang và nút "Trang cuối" tắt; không ghi "Hơn 1.000 dòng", không kèm câu gợi ý (bỏ
  2026-11-22).

### Ngăn chi tiết

- Tiêu đề "Chi tiết thao tác".
- Phần chính: Thời gian, Người thực hiện (tên, tài khoản, các đơn vị lúc đó), Module, Thao tác, Đối tượng (có liên kết
  nếu người xem mở được), Kết quả, Lý do, bảng thay đổi cũ → mới.
- Phần "Thông tin kỹ thuật", gập sẵn: Nguồn, IP, Thiết bị, User-Agent, Mã phiên, Mã yêu cầu, và câu nhắc IP và
  User-Agent chỉ là dấu vết để tra.
- Hai nút: "Các thao tác khác trong phiên này", "Các thao tác khác trên đối tượng này".

### Cách dùng từ

| Bản 1                             | Bản 2                          |
| --------------------------------- | ------------------------------ |
| Tab Nhật ký                       | Hoạt động                      |
| Thời hạn giữ                      | Thời hạn lưu                   |
| Người làm                         | Người thực hiện                |
| Hành động                         | Thao tác                       |
| Nhóm                              | Loại thao tác                  |
| Dòng nhật ký                      | Chi tiết thao tác              |
| Mã người dùng (ô gõ)              | Người thực hiện (ô chọn)       |
| Mã hành động (ô gõ)               | Thao tác (danh sách)           |
| Loại đối tượng, Mã bản ghi (ô gõ) | bỏ; đi từ ngăn chi tiết        |
| Mọi kết quả, Mọi nguồn            | Kết quả, Nguồn (trong nút Lọc) |
| Script hoặc bot                   | Công cụ tự động                |
| Giao diện (nguồn)                 | Trên app                       |

**Các chỗ khác xem cùng kho này:**

| Chỗ xem                                                                                                      | Hiện gì                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Hoạt động trên chứng từ ([record-page.md](record-page.md#bình-luận-và-nhật-ký-hai-tab))                      | dòng thời gian của chứng từ đó, mỗi lần lưu là một câu: "Lan đã đổi Trường A từ … thành …", dòng con thêm, bớt, sửa. Không hiện IP và thiết bị |
| Nhật ký đổi quyền, Lịch sử của vai trò, Lịch sử quyền ([permissions.md](permissions.md#7-nhật-ký-đổi-quyền)) | các thay đổi quyền                                                                                                                             |
| Đăng nhập gần đây trên trang người dùng ([permissions.md](permissions.md#8-người-dùng))                      | thời gian, IP, thiết bị, trình duyệt, kết quả                                                                                                  |
| Lịch sử đăng nhập trong menu tài khoản ([sidebar.md](sidebar.md))                                            | của chính người đó, để tự phát hiện đăng nhập lạ                                                                                               |
| Lịch sử đánh số ([numbering.md](numbering.md)), nhật ký tham số ([process.md](process.md#tham-số))           | thay đổi cấu hình tương ứng                                                                                                                    |

## Quyền

| Quyền                     | Cho phép                                                                    |
| ------------------------- | --------------------------------------------------------------------------- |
| Nhật ký: xem              | xem mọi dòng, trừ giá trị thuộc nhóm thông tin nhạy cảm mà vai trò không có |
| Nhật ký: xuất             | xuất Excel nhật ký                                                          |
| Nhật ký: đặt thời hạn giữ | sửa tab Thời hạn giữ                                                        |
| Nhật ký đổi quyền: xem    | tab Nhật ký đổi quyền trong Phân quyền                                      |

- Không có quyền nào cho phép sửa hay xoá dòng nhật ký.
- Mục Hoạt động trên chứng từ không cần quyền nhật ký: ai xem được chứng từ thì xem được hoạt động của nó.

## Dữ liệu (phác thảo)

- `auditEvents` gồm các trường:
  - mã (snowflake), thời gian, nhóm;
  - loại người làm, người làm, tên người làm lúc ghi, làm thay cho ai;
  - hành động, loại đối tượng, mã đối tượng, nhãn đối tượng lúc ghi;
  - thay đổi (JSON; lần Xoá thì là toàn bộ nội dung), kết quả, lý do, nguồn;
  - IP, User-Agent gốc, loại thiết bị, hệ điều hành, trình duyệt;
  - mã phiên, mã yêu cầu, mã lần nhập.
- Bản 2 thêm vào `auditEvents`: phân hệ, module (khoá, ghi lúc ghi dòng); tài khoản người thực hiện; đơn vị chính và
  danh sách đơn vị của người đó lúc làm (mã và tên chụp lại). Thêm chỉ mục (module, thời gian), (phân hệ, thời gian),
  (đơn vị người thực hiện, thời gian). Dòng đã có: phân hệ và module điền lại theo hành động và loại đối tượng; tài
  khoản điền lại theo người dùng hiện tại; đơn vị để trống vì không biết lúc đó người ấy ở đâu, giao diện ghi "Không
  ghi lúc đó".
- `auditRetention` gồm nhóm, số ngày giữ (để trống là lâu dài), người sửa cuối, thời gian sửa.
- Chỉ mục:
  - (loại đối tượng, mã đối tượng, thời gian);
  - (người làm, thời gian);
  - (nhóm, thời gian);
  - (IP, thời gian).
- Chia bảng theo tháng nếu cơ sở dữ liệu cho phép, để xoá theo hạn và tra theo khoảng thời gian cho nhanh.
- Ghi qua một dịch vụ dùng chung ở `server/providers/`. Mọi route nghiệp vụ và quản trị gọi dịch vụ này trong giao dịch
  của chính route đó.

## Hiện trạng của app (kiểm ngày 2026-11-21)

- Mới chỉ có log kỹ thuật: `storage/logs/app.*.log` và `storage/logs/request.*.log`, giữ 7 ngày. Log request không ghi
  người gọi, và chỉ đọc được trên máy chủ.
- Bảng phiên của plugin xác thực có sẵn cột `ipAddress` và `userAgent`.
- Bộ phân quyền và plugin Người dùng không có bảng nhật ký.

## Đã chốt

- Phải có module Nhật ký ghi ai, làm gì, vào cái gì, lúc nào, IP, thiết bị và trình duyệt (2026-11-21).
- Mọi nhật ký ở các tài liệu khác dùng chung kho này.
- Không làm nút khôi phục bản ghi đã xoá. Nội dung chụp lúc xoá chỉ để tra (2026-11-21).
- Đã làm phần nền ở giai đoạn 3 (2026-11-21): bảng, dịch vụ ghi, đăng nhập và bị từ chối, xoá theo hạn, Cài đặt hệ
  thống → Nhật ký. Xuất Excel nhật ký làm cùng phần Excel. Các chỗ lệch thiết kế ghi ở
  [build-decisions.md](build-decisions.md#giai-đoạn-3-nhật-ký-hệ-thống).

## Còn mở

- Loại nào bật ghi lượt xem, nhất là những loại có nhóm thông tin nhạy cảm.
- Thời hạn giữ của từng nhóm.
- Chống sửa thẳng trong cơ sở dữ liệu, ví dụ mỗi dòng mang mã băm của dòng trước: để sau.
- Cảnh báo tự động, ví dụ đăng nhập sai nhiều lần hoặc xuất dữ liệu bất thường: để sau.
