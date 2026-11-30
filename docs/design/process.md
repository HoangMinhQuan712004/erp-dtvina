# Thiết kế quy trình chứng từ

Trạng thái: đã làm cả server (giai đoạn 8, 2026-11-21) và giao diện Cài đặt hệ thống › Quy trình (làm cùng giai đoạn
9: các tab Quy trình, Luồng duyệt, Uỷ quyền, Lịch sử chạy; mục Phân việc ở giai đoạn 10), xem build-decisions.md. Các
quyết định chốt ngày 2026-11-20.

Quy trình trả lời câu hỏi **một chứng từ đi qua những bước nào, ai đưa nó sang bước tiếp theo, và bước đó kéo theo việc
gì**. Các tài liệu liên quan:

- Phần duyệt nằm ở [approval.md](approval.md).
- Chứng từ nào được tính là "của mình" nhờ chuỗi chứng từ nằm ở
  [data-scope.md](data-scope.md#chuỗi-của-một-chứng-từ).
- Ai được bấm thao tác nào nằm ở [permissions.md](permissions.md).

## Hướng đã chốt

**Trạng thái và luồng chuyển của chứng từ nằm trong code.** Lập trình viên khai báo chúng bằng bộ máy vòng đời
`@nocobase/lifecycle` sẵn có của app. Quản trị không thêm, bớt hay vẽ lại trạng thái trên giao diện.

Quản trị cấu hình được ba thứ:

1. **Luồng duyệt** của từng loại chứng từ: các cấp, người duyệt, điều kiện. Xem [approval.md](approval.md).
2. **Tham số** mà mỗi quy trình khai báo, ví dụ một hạn xử lý hay một ngưỡng cho phép vượt (xem mục Tham số).
3. **Ai được làm thao tác nào**, tích trong trang Vai trò như mọi thao tác khác.

Lý do:

- Mỗi bước của chứng từ ERP kéo theo việc thật, như ghi sổ, lập chứng từ tiếp theo, báo cho bộ phận khác. Một trạng thái quản
  trị tự thêm thì không gắn được những việc đó.
- ERPNext cũng tách hai lớp: trạng thái gốc (Nháp, Đã ghi sổ, Đã huỷ) cố định trong code; Workflow do quản trị vẽ chủ
  yếu dùng để chèn bước duyệt, và bộ duyệt của app đã làm việc đó.
- App không cài plugin vẽ quy trình.

**Cái giá, chủ dự án đã chấp nhận:** muốn thêm một bước nằm ngoài các cấp duyệt thì phải nhờ lập trình viên. Ví dụ bước
"Chờ kiểm tra chất lượng" giữa Đang thực hiện và Hoàn tất.

## Hai phần của một quy trình

### Phần duyệt, giống nhau ở mọi loại chứng từ

Nháp → Đang duyệt → Đã duyệt, cộng hai nhánh Bị trả lại và Đã huỷ. Chi tiết ở [approval.md](approval.md#hai-tầng).

Mọi loại chứng từ đều đi qua bộ duyệt. Loại nào cần duyệt hay không do quản trị quyết qua luồng duyệt, không do lập
trình viên:

- Luồng được chọn không có cấp nào, hoặc mọi cấp đều bị bỏ qua vì không thoả điều kiện, thì chứng từ sang Đã duyệt ngay
  khi gửi.
- Khi luồng mặc định của loại đó không có cấp nào, nút trên trang chứng từ ghi "Xác nhận" thay cho "Gửi duyệt". Luồng
  có điều kiện vẫn có thể thêm cấp duyệt cho riêng những chứng từ thoả điều kiện, ví dụ chứng từ trên 500 triệu.

### Phần thực hiện, riêng từng loại chứng từ

Sau Đã duyệt, mỗi loại có các bước thực hiện của riêng nó. Ví dụ loại A có hai loại chứng từ phía dưới là B và C (tên
chung, chưa quyết loại nào):

```text
                              đã lập đủ B và đủ C
  [Đã duyệt] ──► [Đang thực hiện] ─────────────────────────► [Hoàn tất]
                   │      ▲
            Tạm dừng│      │Tiếp tục
                   ▼      │
                 [Tạm dừng]
  Đang thực hiện, Tạm dừng ── Đóng (phần còn lại không làm nữa) ──► [Đã đóng]
```

- **Đang thực hiện:** tự chuyển sang khi chứng từ phía dưới đầu tiên được lập, kể cả khi nó còn Nháp, ví dụ chứng từ
  B đầu tiên. Khi mọi chứng từ phía dưới đều đã huỷ hoặc bị xoá thì tự quay về Đã duyệt.
- **Hoàn tất:** tự chuyển sang khi mọi phần việc đã đủ, ví dụ đã lập đủ B và đủ C.
- **Tạm dừng:** trong lúc tạm dừng thì không lập được chứng từ phía dưới mới. Bấm Tiếp tục để quay lại Đang thực hiện,
  hoặc về Đã duyệt nếu lúc đó không còn chứng từ phía dưới nào chưa huỷ. Huỷ chứng từ phía dưới trong lúc tạm dừng
  thì chứng từ vẫn ở Tạm dừng.
- **Đóng:** kết thúc chứng từ khi phần còn lại không làm nữa. Phần chưa lập không còn được tính là "còn phải làm". Bắt ghi lý
  do.
- **Sửa chứng từ đã duyệt:** không có bản sửa đổi. Làm như đã chốt ở
  [approval.md](approval.md#sửa-chứng-từ-đã-duyệt): huỷ, nhân bản, sửa rồi gửi duyệt lại. Bản nhân bản là chứng từ mới
  hoàn toàn, không liên kết với bản cũ và không mang theo liên kết tới chứng từ nguồn. Muốn lập lại một chứng từ B đã
  huỷ thì lập từ A bằng nút "Tạo ▾", để số còn lại và tiến độ vẫn đúng. Vì vậy chứng từ đã có chứng từ
  phía dưới thì phải huỷ các chứng từ phía dưới trước.

### Huỷ, Đóng, Xoá

Chứng từ **đã kết thúc** khi ở Hoàn tất, Đã đóng hoặc Đã huỷ. Hoàn tất vẫn tự quay về Đang thực hiện nếu một chứng từ
phía dưới bị huỷ (xem "Tiến độ tự tính").

Ba thao tác kết thúc chứng từ, theo cùng một luật cho mọi loại. Xoá và Huỷ có ở mọi loại; Đóng chỉ có ở loại có phần
thực hiện và là thao tác riêng của loại đó:

- **Xoá:** chỉ khi chứng từ ở Nháp hoặc Bị trả lại. Chứng từ mất hẳn, số đã cấp không dùng lại.
- **Huỷ:** dùng được ở Đang duyệt, Bị trả lại, Đã duyệt và Tạm dừng (không ở Nháp: Frappe không cho chuyển Nháp sang Đã huỷ, bản nháp chỉ Xoá), không bắt ghi lý do, với điều kiện chứng từ chưa có chứng từ phía dưới nào **còn hiệu lực**. Đang thực hiện thì luôn có chứng từ phía dưới nên không huỷ được; muốn huỷ thì huỷ các chứng từ phía dưới trước, chứng từ tự về Đã duyệt rồi mới huỷ. Còn hiệu lực nghĩa là chưa bị huỷ, kể cả
  khi còn Nháp. Huỷ trong lúc Đang duyệt thì lần duyệt kết thúc, các việc duyệt còn chờ cũng huỷ.
  Chứng từ sang Đã huỷ, giữ số và lịch sử, chỉ đọc.
- **Đóng:** dùng khi chứng từ có ít nhất một chứng từ phía dưới còn hiệu lực mà phần còn lại không làm nữa. Chỉ có ở loại chứng từ có phần
  thực hiện.

Ví dụ A đã có B phía dưới: muốn bỏ phần còn lại thì Đóng A; muốn huỷ hẳn A thì huỷ B trước rồi mới huỷ được A.

## Tiến độ tự tính

Tiến độ của chứng từ do hệ thống tự tính từ các chứng từ phía dưới. Không ai chọn tay. Ví dụ trên một chứng từ A:

```text
Đã lập B             60%   (60 / 100)
Đã lập C              0%
```

- Tiến độ hiện thành các thanh ở cột phải của trang chứng từ ([record-page.md](record-page.md)), và thành cột trong bảng
  danh sách để lọc, ví dụ lọc "đã lập đủ B nhưng chưa lập C".
- Chỉ chứng từ phía dưới ở Đã duyệt trở đi mới được tính. Chứng từ B còn Nháp hay Đang duyệt thì chưa tính.
- Huỷ một chứng từ phía dưới thì tiến độ tự giảm lại. Nếu chứng từ phía trên đang Hoàn tất thì nó tự quay về Đang thực
  hiện.

## Chuỗi chứng từ

Lập trình viên khai báo, cho mỗi loại chứng từ:

- **được lập từ những loại nào.** Ví dụ B được lập từ A; D được lập từ B hoặc C;
- **chép những gì sang:** các trường đầu chứng từ, các dòng… Người lập vẫn sửa được trước khi lưu, trong giới hạn
  của luật bên dưới. **Đơn vị** và **Người phụ trách** không bao giờ chép từ nguồn: chúng lấy theo người lập, như
  [organization.md](organization.md#chứng-từ-ghi-đơn-vị) và [record-page.md](record-page.md#cần-làm-thêm-ở-server-để-có-khuôn-này)
  quy định. Nhờ vậy phạm vi Cùng đơn vị và cấp trên trong luồng
  duyệt đi theo đơn vị của người lập;
- **lượng nào được theo dõi**, ví dụ số lượng đã lập ở B so với số lượng trên A.

Luật chung:

- Một bước "A → B" có thể bật phân việc ([assignment.md](assignment.md)): khi đó việc lập B được gửi về một đơn vị
  và chia cho người làm.
- Trên trang chứng từ có nút **"Tạo ▾"** liệt kê các loại có thể lập tiếp từ nó. Chỉ hiện loại người đó có quyền Tạo, và người đó phải Xem được chứng từ nguồn. Bước nào bật phân việc thì chỉ người được giao, hoặc người điều phối của đơn vị đang giữ việc, mới lập được ([assignment.md](assignment.md#một-việc-đi-thế-nào)).
- Lập từ chứng từ nguồn thì chỉ chép phần **còn lại**. Ví dụ A có 100, đã lập B cho 60 thì B mới mặc định 40.
  Phần còn lại trừ mọi chứng từ phía dưới chưa huỷ, kể cả đang Nháp hay Đang duyệt, để hai người lập cùng lúc không
  vượt được. Server khoá dòng của chứng từ nguồn trong giao dịch cơ sở dữ liệu trong lúc trừ. Tiến độ thì vẫn chỉ tính chứng từ đã duyệt.
- **Không vượt số còn lại**, trừ khi tham số "Cho phép … vượt" tương ứng của quy trình cho phép, ví dụ "Cho phép vượt
  khi lập B". Khi đó vượt tối đa bao nhiêu phần
  trăm do quản trị đặt.
- Chứng từ nguồn phải ở Đã duyệt hoặc Đang thực hiện mới lập tiếp được. Nháp, Đang duyệt, Bị trả lại, Tạm dừng,
  Hoàn tất, Đã đóng, Đã huỷ thì không.
- Một chứng từ có thể gom từ nhiều nguồn, ví dụ một chứng từ D gom từ nhiều chứng từ B. Mỗi dòng ghi rõ nó đến từ dòng nào
  của nguồn nào.
- Trang chứng từ có khối **Chứng từ liên quan** liệt kê chuỗi phía trên và phía dưới. Mỗi mục là một liên kết, kèm số
  chứng từ và trạng thái. Chứng từ người xem không có quyền xem chỉ hiện loại kèm nhãn "Không có quyền xem", không có
  số, trạng thái hay liên kết, như [data-scope.md](data-scope.md#luật-tự-động-không-cần-cài). Khác thiết kế (giai đoạn
  11): bản đầu định hiện cả số, nhưng số chứng từ cũng là thông tin của chứng từ đó, nên server chỉ trả loại
  (`forbidden: true`, không id, số, trạng thái).
- Chuỗi này cũng là nền cho luật phạm vi dữ liệu ([data-scope.md](data-scope.md#chuỗi-của-một-chứng-từ)).

## Tham số

Mỗi quy trình khai báo những tham số quản trị được chỉnh. Bảng dưới chỉ là ví dụ để minh hoạ cơ chế; tham số thật của
từng loại chứng từ quyết khi thiết kế phân hệ đó.

| Tham số                        | Ví dụ giá trị | Ý nghĩa                                                           |
| ------------------------------ | ------------- | ----------------------------------------------------------------- |
| Cho phép vượt khi lập B        | 5%            | B được vượt số còn lại tối đa 5%                                  |
| Cảnh báo chứng từ đứng yên quá | 14 ngày       | chứng từ Đang thực hiện mà không phát sinh gì quá hạn này thì báo |

- Thời hạn của các cấp duyệt không nằm ở đây mà đặt riêng từng cấp trong luồng duyệt
  ([approval.md](approval.md#cấu-hình-một-cấp-duyệt)). Tham số thời hạn của quy trình chỉ áp cho phần thực hiện.
- Quản trị chỉ chỉnh được những tham số quy trình đã khai báo. Không thêm tham số mới trên giao diện.
- Mỗi lần lưu tham số là một phiên bản mới. Chứng từ giữ phiên bản tham số của lúc nó được tạo, nên đổi tham số không làm
  lệch chứng từ đang chạy.
- Việc đổi tham số được ghi vào nhật ký, gồm người đổi, thời gian, giá trị cũ → mới.

## Thao tác và quyền

- Mỗi bước chuyển là một thao tác trong trang Vai trò, ví dụ loại A có Tạm dừng, Tiếp tục, Đóng. Các bước tự chuyển,
  như sang Đang thực hiện hay Hoàn tất, không phải thao tác và không cần quyền.
- Thao tác chuyển bước vẫn theo phạm vi dữ liệu như mọi thao tác khác.
- Lập trình viên đặt luật nghiệp vụ cho từng bước, ví dụ không Tạm dừng được A khi có một chứng từ B đang ở
  bước nào đó.
  Không qua luật thì nút bị khoá, rê chuột vào thấy lý do.
- Mỗi lần chuyển bước được ghi vào mục **Hoạt động** của chứng từ: ai, lúc nào, từ bước nào sang bước nào, lý do nếu có.
  Bước tự chuyển ghi là "Hệ thống", kèm chứng từ đã làm nó chuyển.

## Giao diện

**Trên trang chứng từ** ([record-page.md](record-page.md)):

- nhãn trạng thái ở header;
- nút chính theo bước hiện tại, ví dụ "Gửi duyệt"; lập chứng từ phía dưới nằm ở nút "Tạo ▾"; các thao tác khác như Tạm dừng, Đóng nằm trong menu
  "…";
- cột phải có thanh tiến độ, khối Tiến trình duyệt (approval.md) và khối Chứng từ liên quan;
- bấm vào nhãn trạng thái thì mở sơ đồ các bước, tô bước hiện tại và các bước đã đi.

**Cài đặt hệ thống → Quy trình**, theo khuôn quản trị quy trình sẵn có của app (`client/extensions/nocobase-workflow-management/`
và sơ đồ `#components/lifecycle-diagram`). Đây là **một mục duy nhất** cho mọi thứ về quy trình, gồm cả luồng duyệt, nên
quản trị không phải đi hai nơi cho cùng một loại chứng từ. Bốn tab:

- **Quy trình:** mỗi loại chứng từ một dòng. Mở ra thì thấy:
  - sơ đồ các bước, cả phần duyệt và phần thực hiện;
  - ô chỉnh tham số;
  - các luồng duyệt của loại đó, bấm vào thì sang tab Luồng duyệt đúng loại;
  - mục Phân việc: các bước sinh việc, việc gửi về đâu, hạn chia, hạn làm ([assignment.md](assignment.md));
  - các phiên bản tham số. Phiên bản luồng duyệt xem ở tab Luồng duyệt.
- **Luồng duyệt:** cấu hình luồng duyệt như [approval.md](approval.md#giao-diện) mô tả: danh sách luồng theo loại
  chứng từ, các cấp đổi thứ tự bằng nút Lên/Xuống (không kéo thả), sơ đồ, lịch sử phiên bản.
- **Uỷ quyền:** tab riêng để quản trị xem, đặt hộ và huỷ uỷ quyền của người khác. Khác thiết kế: bản đầu đặt Uỷ quyền
  thành một mục trong tab Luồng duyệt; khi làm tách thành tab riêng để mỗi tab theo đúng một quyền, người chỉ có quyền
  "quản lý uỷ quyền" chỉ thấy tab này.
- **Lịch sử chạy:** mọi chứng từ đang chạy hoặc đã xong. Lọc theo loại, bước hiện tại, và theo tham số thời hạn nếu
  quy trình có khai báo. Mở một chứng
  từ thì thấy sơ đồ tô các bước đã đi, từng lần chuyển, và các việc kéo theo (ghi sổ, gửi thông báo…) đã chạy thành công
  hay lỗi. Có lọc riêng các lần duyệt đang chờ. Danh sách chỉ gồm
  những chứng từ người xem thấy được theo phạm vi dữ liệu của họ.

**Quyền quản trị** (mục 3 của permissions.md), năm quyền tách nhau:

- **Quy trình: xem**: mở mục Quy trình, xem sơ đồ, tham số, luồng duyệt và tab Lịch sử chạy;
- **Quy trình: chỉnh tham số**: sửa tham số, và bấm "Chạy lại" việc kéo theo bị lỗi;
- **Quy trình: quản lý luồng duyệt**: sửa luồng duyệt;
- **Quy trình: quản lý uỷ quyền**: đặt uỷ quyền hộ người khác;
- **Quy trình: quản lý phân việc**: sửa mục Phân việc ([assignment.md](assignment.md)).

Có các quyền này không có nghĩa là được làm nghiệp vụ trên chứng từ.

Khung quản lý quy trình sẵn có chỉ có hai tab (`client/extensions/nocobase-workflow-management/layout.tsx`). Khác
thiết kế: không sửa khung đó. Mục Quy trình dùng route tab của khung trang cài đặt (`client/pages/settings/process/routes.ts`),
mỗi tab kiểm một quyền của `settings:process`; lý do ghi trong chú thích đầu file đó.

## Việc kéo theo

Những việc một bước kéo theo ra ngoài bảng của chứng từ do lập trình viên khai báo, ví dụ gửi thông báo, ghi sổ, gọi hệ thống
khác.

- Việc kéo theo chạy sau khi bước chuyển đã lưu xong. Việc lỗi thì được thử lại, không làm hỏng bước chuyển.
- Việc nào lỗi hẳn thì hiện ở Lịch sử chạy, kèm nút "Chạy lại" cho người có quyền "Quy trình: chỉnh tham số".
- Thông báo qua Hộp thư, thông báo trình duyệt và email, như [approval.md](approval.md#giao-diện) mô tả.
- Lịch sử chạy của việc kéo theo giữ theo thời hạn ở [audit.md](audit.md#lưu-giữ); bộ máy vòng đời mặc định xoá các
  lần chạy thành công sau một thời gian, nên phải đặt lại cho khớp.

**Sửa quy trình trong code:** đổi các bước sinh ra một phiên bản quy trình mới. Chứng từ đang chạy vẫn đi theo các
bước của phiên bản cũ; chứng từ tạo sau mới theo phiên bản mới.

## Đã chốt

- Trạng thái và luồng chuyển nằm trong code. Quản trị chỉ cấu hình luồng duyệt, tham số đã khai báo và quyền thao tác
  (2026-11-20).
- Chấp nhận: thêm bước ngoài các cấp duyệt thì nhờ lập trình viên (2026-11-20).
- Xoá, Huỷ, Đóng theo một luật chung cho mọi loại chứng từ; "còn hiệu lực" nghĩa là chưa huỷ (2026-11-20, 2026-11-21).
- Tiến độ tự tính từ chứng từ phía dưới đã duyệt (2026-11-20).
- Mọi loại chứng từ đi qua bộ duyệt; luồng không có cấp thì duyệt ngay, nút ghi "Xác nhận" (2026-11-20).
- Đơn vị và Người phụ trách không chép từ chứng từ nguồn (2026-11-20).
- Bản nhân bản là chứng từ mới hoàn toàn, không liên kết với bản cũ hay nguồn của bản cũ (2026-11-21).
- Phần còn lại trừ cả chứng từ phía dưới đang Nháp hay Đang duyệt (2026-11-21).
- Một mục quản trị duy nhất: Cài đặt hệ thống → Quy trình, bốn tab Quy trình, Luồng duyệt, Uỷ quyền, Lịch sử chạy;
  năm quyền quản trị như trên (2026-11-20, 2026-11-21; Uỷ quyền tách thành tab riêng khi làm giai đoạn 9).

## Còn mở

- Danh sách quy trình cụ thể cho từng phân hệ chưa quyết. Các loại A, B, C, D trong tài liệu này chỉ là tên chung.
