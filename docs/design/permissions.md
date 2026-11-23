# Thiết kế phân quyền

Trạng thái: đã làm (giai đoạn 6, 2026-11-21). Các quyết định chốt ngày 2026-11-20; quyết định lúc build và giới hạn còn lại ở `build-decisions.md` mục 6c, 6d.

Phân quyền trả lời câu hỏi **ai được làm gì** trên từng loại chứng từ và danh mục. Câu hỏi **thấy những chứng từ nào và
thấy thông tin nào trên đó** nằm ở [data-scope.md](data-scope.md). Đơn vị, trưởng và phó nằm ở
[organization.md](organization.md).

App dùng bộ phân quyền `@nocobase/app-plugin-authorization`, không xây bộ phân quyền khác. Trang Người dùng của
template (`client/pages/settings/routes.ts`) đã đăng ký trong `client/routes.ts`; trang Vai trò của template được thay
bằng trang Phân quyền `/settings/permissions` (giai đoạn 6d, xem build-decisions.md).

## 1. Vai trò

- Mỗi vai trò ứng với một **công việc** trong công ty. Không tạo vai trò theo từng người, cũng không tạo theo phạm vi:
  không có vai trò kiểu "công việc X ở miền Bắc".
- Một người có thể giữ nhiều vai trò. Quyền được cộng lại theo luật ở [data-scope.md](data-scope.md#một-người-giữ-nhiều-vai-trò).
- Ngoài việc gán cho từng người, vai trò còn gán được cho một đơn vị, cho tất cả trưởng đơn vị, hoặc cho tất cả phó đơn
  vị. Xem [organization.md](organization.md#phân-quyền-theo-tổ-chức).
- Không làm bộ gom vai trò kiểu Role Profile của ERPNext, vì gán vai trò cho đơn vị đã làm được việc đó.
- **Vai trò mẫu:** mỗi phân hệ khi làm xong mang theo các vai trò mẫu với quyền hợp lý. Quản trị sửa lại được và tự gán
  người vào. Không cấp quyền nghiệp vụ mặc định cho mọi người dùng, cũng không mở rộng vai trò `member`. Ai cũng phải
  được gán vai trò rõ ràng, theo quy tắc của app.

## 2. Thao tác chuẩn

Mọi loại chứng từ có cùng một bộ thao tác:

| Thao tác            | Ghi chú                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| Xem                 |                                                                         |
| Tạo                 |                                                                         |
| Sửa                 | chỉ khi chứng từ ở Nháp hoặc Bị trả lại                                 |
| Đổi người phụ trách | tới khi chứng từ kết thúc (Hoàn tất, Đã đóng, Đã huỷ), theo phạm vi     |
| Xoá                 | chỉ khi chứng từ ở Nháp hoặc Bị trả lại                                 |
| Gửi duyệt, Rút lại  | nối với [bộ duyệt](approval.md)                                         |
| Huỷ                 | xem luật Huỷ bên dưới                                                   |
| Nhân bản            | cần thêm quyền Tạo                                                      |
| In / Tải PDF        | để sau, giai đoạn đầu chưa có (xem [platform.md](platform.md))          |
| Xuất Excel          | xem mục 5                                                               |
| Nhập Excel          | cần thêm quyền Tạo; nếu bản ghi đã có thì cần thêm quyền Sửa. Xem mục 6 |

- Danh mục dùng các thao tác Xem, Tạo, Sửa, Xoá (Xoá là tắt), Nhân bản, Đổi người phụ trách, Xuất Excel, Nhập Excel. Danh mục không
  có trạng thái nên Đổi người phụ trách dùng được lúc nào cũng được. In thêm
  sau khi có phần in.
- **Luật Huỷ:** Huỷ dùng được ở Nháp, Đang duyệt, Bị trả lại, Đã duyệt và Tạm dừng, bắt ghi lý do, với điều kiện chứng từ chưa có chứng từ phía dưới nào còn hiệu lực. Đang thực hiện thì luôn có chứng từ phía dưới nên không huỷ được; muốn huỷ thì huỷ các chứng từ phía dưới trước, chứng từ tự về Đã duyệt rồi mới huỷ. Xem [process.md](process.md#huỷ-đóng-xoá).
- **Không có quyền "Duyệt" để tích.** Ai được duyệt là do việc duyệt được giao theo luồng duyệt.
- Mỗi loại chứng từ có thể thêm thao tác riêng của nó, ví dụ "Tạm dừng", "Đóng".
- **Lập chứng từ phía dưới** (nút "Tạo ▾") không phải thao tác riêng: được Xem chứng từ nguồn và được Tạo loại chứng
  từ được lập là lập được, khi chứng từ nguồn ở Đã duyệt hoặc Đang thực hiện. Bước nào bật phân việc thì chỉ người được giao, hoặc người điều phối của đơn vị đang giữ việc, mới lập được ([assignment.md](assignment.md#một-việc-đi-thế-nào)).
- Sửa các trường thuộc một nhóm thông tin nhạy cảm cần nhóm đó ở mức "Xem và sửa". Xem
  [data-scope.md](data-scope.md#nhóm-thông-tin-nhạy-cảm).
- Gửi duyệt là một ô tích, gồm cả Rút lại.

## 3. Quyền quản trị

Mỗi phần quản trị là một quyền riêng, tích trong trang Vai trò. Quyền đọc và quyền sửa tách nhau:

- Người dùng: xem; tạo và sửa; gán vai trò. "Gán vai trò" gồm cả gán cho một đơn vị, cho mọi trưởng, mọi phó; tab Vai
  trò của đơn vị trong Tổ chức chỉ hiện khi có quyền này.
- Vai trò: xem; tạo và sửa.
- Tổ chức ([organization.md](organization.md)): xem; sửa (đơn vị, trưởng, phó, thành viên).
- Quy trình ([process.md](process.md#giao-diện)): xem; chỉnh tham số; quản lý luồng duyệt; quản lý uỷ quyền; quản lý
  phân việc ([assignment.md](assignment.md)).
- Đánh số chứng từ ([numbering.md](numbering.md)): xem; sửa.
- Nhật ký đổi quyền: xem.
- Nhật ký ([audit.md](audit.md#quyền)): xem; xuất; đặt thời hạn giữ.

Có quyền quản trị một phần không có nghĩa là được làm nghiệp vụ trong phần đó. Ví dụ quản lý luồng duyệt không có nghĩa
là được duyệt.

## 4. Giao diện Vai trò

Bản mẫu bấm thử (chỉ chủ dự án mở được): https://claude.ai/artifact/9rYUv6PtxSWT3U41rJQtCZ.

Bản mẫu và các ví dụ trong mục này chỉ để tham khảo cách trình bày. Tên phân hệ, tên module, vai trò và người dùng trong
đó đều là ví dụ. App sẽ có những phân hệ nào, mỗi phân hệ gồm những module nào thì chưa quyết định ở đây.

Nằm ở **Cài đặt hệ thống → Vai trò** (trước gọi là Phân quyền; làm lại theo [access-redesign.md](access-redesign.md),
2026-11-23), gồm ba tab: **Vai trò**, **So sánh**, **Lịch sử quyền**. Không còn tab Người dùng: quyền của một người xem
và gán ở tab Quyền trong hồ sơ của người đó (mục 8).

Mọi module của một phân hệ hiện cùng lúc trên một bảng và sửa được ngay trên dòng, không phải mở từng dòng. Bảng phải
dùng được dù phân hệ có ít hay nhiều module. Bản mẫu thử với phân hệ có tới 10 module.

### Tab Vai trò

**Danh sách vai trò** bên trái: tên, màu, số người nhận (đếm người thật, mọi cách nhận, chỉ tài khoản đang bật). Bộ lọc
"Số người nhận" lọc theo đúng số đó.

**Đầu vai trò:** tên, câu mô tả công việc, mã, số người nhận; menu Sửa thông tin, Nhân bản, Xoá. Vai trò toàn quyền có
nhãn "Toàn quyền hệ thống" và một câu: bỏ qua mọi kiểm tra quyền, chỉ quản trị hệ thống gán được.

Bên dưới là ba tab con: Quyền, Người nhận, Lịch sử quyền.

**Tab Quyền**, một hàng công cụ:

- nút chọn phân hệ, mỗi nút ghi số module đã có quyền trên tổng số, ví dụ "Phân hệ 1 6/10". Nút tô màu cảnh báo
  của theme (token có sẵn `--status-warning`, không phải màu trạng thái chứng từ) khi phân hệ có thay đổi chưa lưu. Nút cuối cùng là **Quản trị**, chứa các quyền quản trị ở mục 3;
- nút "Phạm vi là gì?" mở một ô giải thích ngắn ba phạm vi và luật chuỗi, kèm ví dụ. Không ghi giải thích trên từng dòng;
- ô tìm ghi "Tìm loại";
- nút chuyển giữa hai cách xem: **Gọn** và **Từng thao tác**.

Bảng chia hai nhóm **Danh mục** và **Chứng từ**. Bảng dùng kiểu bảng chung của app.

Cách xem **Gọn**:

```text
☐  Danh mục          Quyền                                  Phạm vi        Nhóm thông tin
   DANH MỤC
☐  Danh mục X        [Tuỳ chỉnh ▾]  Xem, Tạo, Sửa           [Cá nhân ▾]    (N2) (N3 ⚠)
☐  Danh mục Y        [Chỉ xem ▾]                            [Tất cả ▾]     (N1)
   LOẠI CHỨNG TỪ
☐  Chứng từ A        [Tuỳ chỉnh ▾]  Xem, Tạo, Sửa, Gửi +4   [Cá nhân ▾]    (N1) (N4 ⚠) (N2)
☐  Chứng từ B        [Chỉ xem ▾]                            [Cá nhân ▾]    (N2)
☐  Chứng từ C        [Không ▾]
```

- **Quyền:** Không, Chỉ xem (gồm Xem, và In khi có), Đầy đủ (mọi thao tác), Tuỳ chỉnh. Chỉ khi chọn Tuỳ chỉnh mới hiện danh
  sách thao tác rút gọn. Bấm vào danh sách đó thì mở hộp tích từng thao tác, gồm cả thao tác riêng của module.
- **Phạm vi:** Tất cả, Cùng đơn vị, Cá nhân. Dòng danh mục chỉ có Tất cả và Cá nhân. Luật chuỗi ở
  [data-scope.md](data-scope.md#chuỗi-của-một-chứng-từ).
- **Nhóm thông tin:** mỗi nhóm là một nút. Bấm lần lượt đổi mức Ẩn → Xem → Xem và sửa; mức Xem và sửa có thêm
  biểu tượng bút trên nút. Nhóm rủi ro cao có dấu ⚠.
- Cột đầu ghi **Loại chứng từ** ở bảng chứng từ, **Danh mục** ở bảng danh mục.
- Dòng chưa có Xem thì cột Phạm vi để trống; các chip nhóm thông tin vẫn hiện nhưng mờ, viền nét đứt, rê vào (hoặc
  trên màn cảm ứng, một dòng chữ nhỏ) thấy "Cần quyền Xem". Không cho bấm, không biến mất.
- Chưa có loại chứng từ nào thì một trạng thái trống nói "Chưa có loại chứng từ"; mục Quản trị vẫn dùng được.

Cách xem **Từng thao tác**: mỗi thao tác là một cột ô tích (Xem, Tạo, Sửa, Xoá ⚠, Gửi duyệt, Huỷ ⚠, Nhân bản, Đổi người
phụ trách, Xuất ⚠, Nhập ⚠), rồi tới Phạm vi và Nhóm thông tin (cột Nhóm thông tin có ở cả hai cách xem). Cột In chỉ thêm khi có phần in
([platform.md](platform.md#in)).

- Bấm tên cột thì bật hoặc tắt thao tác đó cho cả cột. Nếu đang chọn vài dòng thì chỉ áp cho các dòng đã chọn.
- Ô không áp dụng thì để trống, ví dụ danh mục không có Gửi duyệt.
- Module có thao tác riêng thì có nút "+1 riêng" cạnh tên.

Áp cho cả hai cách xem:

- **Sửa hàng loạt:** theo luật chọn nhiều dòng của bảng chung ([table.md](table.md)): tích chọn thì hàng tiêu đề hiện "N
  mục đã chọn", menu Thao tác chứa Đặt quyền và Đặt phạm vi. Ô tích ở hàng tiêu đề chọn mọi dòng đang hiện.
- **Tự giữ đúng quan hệ:** tích thao tác nào thì tự có Xem. Bỏ Xem thì mọi thao tác bị bỏ theo. Nhân bản chỉ bật được khi
  có Tạo, rê chuột vào ô bị khoá sẽ hiện lý do.
- **Lưu:** dòng đã sửa mà chưa lưu được tô nền màu cảnh báo. Thanh lưu ở đáy trang đếm số thay đổi, có nút Bỏ thay đổi và Lưu.
  Đổi sang vai trò khác khi chưa lưu thì hỏi lại. Người khác vừa lưu cùng vai trò thì báo và cho tải lại.

**Tab Người nhận** (khác ma trận: mỗi thay đổi lưu ngay, thông báo có nút Hoàn tác làm thay đổi ngược lại):

- **Người:** thêm, gỡ; mỗi người có dòng "tại đơn vị" (trống là mọi đơn vị) và nút Đổi đơn vị mở hộp chọn đơn vị, gợi ý
  trước các đơn vị người đó thuộc, làm trưởng hay phó. Vai trò chưa có dòng nào ở phạm vi Cùng đơn vị thì hộp nói rõ ghi
  đơn vị chưa có tác dụng. Gỡ rồi Hoàn tác thì gán lại đúng các đơn vị cũ. Vai trò toàn quyền không ghi đơn vị;
- **Đơn vị:** gán cho mọi thành viên của đơn vị và đơn vị cấp dưới;
- **Theo vị trí:** hai công tắc Mọi trưởng đơn vị, Mọi phó đơn vị;
- **Mọi người đã đăng nhập:** một công tắc, luôn hiện bật hay tắt, kèm số tài khoản đang bật. Chỉ quản trị hệ thống đổi
  được; người khác thấy câu "Chỉ quản trị hệ thống đổi được", còn vai trò do hệ thống quản lý thì thấy câu nói vậy;
- **Ai thực sự nhận:** bảng Người, Cách nhận (Trực tiếp, Trực tiếp tại Phòng A, Qua đơn vị Phòng 1, Là trưởng Phòng 2,
  Là phó Phòng 2, Mọi người), mỗi người một dòng dù nhận nhiều đường; có ô tìm và phân trang phía server.
- Vai trò toàn quyền: chỉ người giữ toàn quyền hệ thống thấy nút thêm và gỡ; người khác thấy câu giải thích, không phải
  câu thiếu quyền.

**Tab Lịch sử quyền:** bảng Lịch sử quyền chung, lọc sẵn theo vai trò này, dạng cũ → mới (mục 7).

### Tab So sánh

Chỉ để xem, dùng để trả lời nhanh những câu như "ai thấy được nhóm N1 của chứng từ A?".

- Vai trò là cột, module là dòng, lọc theo phân hệ.
- Mỗi ô hiện mức quyền, phạm vi và nhóm thông tin, mỗi thứ một nhãn riêng.
- Hai công tắc: **Chỉ hiện chỗ khác nhau** và **Chỉ thao tác rủi ro cao**. Rủi ro cao gồm Xoá, Huỷ, Xuất Excel, Nhập
  Excel, và các nhóm được lập trình viên đánh dấu rủi ro cao (ví dụ N3, N4).
- Bấm vào một ô thì mở vai trò đó ở tab Vai trò, đúng phân hệ.

### Tab Lịch sử quyền

Xem mục 7. Một component bảng duy nhất, tên "Lịch sử quyền" ở cả ba nơi: tab này, tab của từng vai trò và phần thay đổi
quyền trong Lịch sử của hồ sơ người dùng.

### Quy tắc trình bày

Theo `DESIGN.md`, mục Don't:

- không dùng dấu chấm (`·`, `•`) để ngăn cách các thông tin khác nhau. Mỗi thông tin là một nhãn, một cột hoặc một dòng;
- thẻ (dòng thư, ô, khung thông báo…) không có viền hay vạch màu ở một cạnh; trạng thái thể hiện bằng màu cả khung, màu nền hoặc nhãn. Đường kẻ bố cục như dưới thanh trên cùng, giữa các cột, gạch chân tab, kẻ dòng bảng vẫn dùng bình thường.

## 5. Xuất Excel

- Mọi bảng có nút Xuất Excel, hiện với người có quyền Xuất trên loại đó.
- File xuất gồm đúng những chứng từ và cột người đó đang thấy trên bảng:
  - theo phạm vi của họ;
  - bỏ các nhóm thông tin bị ẩn;
  - theo bộ lọc, thứ tự sắp xếp và cấu hình cột đang dùng.
- Người dùng chọn xuất dòng đang chọn, trang hiện tại, hoặc toàn bộ kết quả lọc.
- File lớn thì chạy nền, xong thì báo vào hộp thư kèm link tải.
- Có tuỳ chọn **"Xuất để sửa"**: file có sẵn cột mã và đúng bố cục file mẫu nhập, để sửa xong nhập lại.

## 6. Nhập Excel

### Một cách nhập duy nhất, dựa vào mã

Người dùng không phải chọn kiểu nhập.

- Mã trong file **đã có** trong hệ thống: **cập nhật** bản ghi đó.
- Mã trong file **chưa có** trong hệ thống: **thêm mới** với đúng mã đó.

Mã là gì tuỳ loại:

- **Danh mục:** mã do người dùng đặt, ví dụ `X001`. Nếu để trống mã và danh mục có đánh mã tự động
  ([numbering.md](numbering.md)) thì hệ thống tự cấp mã và thêm mới.
- **Chứng từ:** **Số tham chiếu** do người nhập tự đặt, ví dụ số chứng từ bên ngoài gửi tới.
  - Số tham chiếu được lưu trên chứng từ và không được trùng trong cùng loại chứng từ.
  - Hệ thống vẫn tự cấp số chứng từ như khi tạo tay. Riêng loại đã bật nhập số tay ([numbering.md](numbering.md#nhập-số-tay))
    thì file mẫu có thêm cột Số chứng từ không bắt buộc; để trống thì hệ thống tự cấp.
  - Mỗi dòng Excel là một dòng hàng. Các dòng cùng số tham chiếu gộp thành một chứng từ; thông tin đầu chứng từ lấy ở
    dòng đầu tiên của nhóm.

### Các bước

1. **Tải file mẫu.**
   - File chỉ có những cột người đó được nhập. Cột thuộc nhóm thông tin bị ẩn thì không có.
   - Mỗi cột có dòng hướng dẫn và ghi rõ có bắt buộc hay không.
   - Trường có giá trị cố định thì có danh sách để chọn.
2. **Tải file lên.**
3. **Xem trước.** Từng dòng được đánh dấu kết quả. Ở dòng cập nhật, chỉ những trường thay đổi mới hiện, dạng giá trị cũ
   → mới:

   ```text
   [Tất cả 120]  [Thêm mới 15]  [Cập nhật 32]  [Không đổi 70]  [Lỗi 3]

   Mã       Kết quả     Thay đổi
   X001     Cập nhật    Trường 1: 0901 111 222 → 0902 333 444
                        Trường 2: 50.000.000 → 80.000.000
   X002     Không đổi
   X150     Thêm mới    Tên: Mục mới
                        Trường 1: 0903 …
   X151     Lỗi         Thiếu tên

   REF-889  Cập nhật    Dòng 2: SL 5 → 4
                        Dòng 3: thêm mới, SL 200
                        Dòng 4: xoá
   ```

4. **Xác nhận.** Việc nhập chạy nền, có tiến độ, xong thì báo vào hộp thư.
5. **Xem kết quả.** Có số dòng thành công và số dòng lỗi, kèm file lỗi tải về để sửa rồi nhập lại.

### Luật

- Dòng **không đổi** được bỏ qua, không ghi gì vào hệ thống.
- **Ô trống** nghĩa là giữ nguyên giá trị cũ.
- Dòng **lỗi** không được nhập; các dòng còn lại vẫn nhập. Ví dụ lỗi:
  - thiếu trường bắt buộc;
  - sai định dạng;
  - mã của bản ghi được liên kết không tồn tại, hoặc nằm ngoài phạm vi người nhập thấy được;
  - đơn vị không phải đơn vị của người nhập.
- **Chứng từ:**
  - Một chứng từ nhập đủ hoặc không nhập gì: một dòng hàng lỗi thì cả chứng từ bị bỏ.
  - Chứng từ đi qua đúng cùng một đường với tạo tay: cấp số, điền đơn vị, kiểm tra, ghi chuỗi chứng từ, ghi Hoạt động.
  - Chứng từ mới luôn ở trạng thái **Nháp**. Có ô tích "Gửi duyệt ngay sau khi nhập".
  - Chỉ cập nhật được chứng từ còn Nháp hoặc Bị trả lại. Chứng từ đã gửi duyệt hoặc đã duyệt thì báo lỗi.
- Mỗi thay đổi được ghi vào Hoạt động của bản ghi, dạng cũ → mới, kèm ghi chú "từ lần nhập #12".
- Mặc định tối đa 5.000 dòng mỗi lần; quản trị chỉnh được.

### Lịch sử nhập

- Mỗi lần nhập lưu lại: file gốc, người nhập, thời gian, số dòng theo từng kết quả, danh sách bản ghi đã thêm hoặc cập
  nhật.
- **Hoàn tác lần nhập:**
  - xoá các chứng từ đã thêm, nếu chúng vẫn còn Nháp;
  - trả lại giá trị cũ cho các bản ghi đã cập nhật, nếu từ lúc nhập chưa ai sửa tiếp.

  Bản ghi nào không hoàn tác được thì liệt kê ra kèm lý do.

## 7. Nhật ký đổi quyền

Ghi mọi thay đổi làm đổi quyền truy cập của ai đó, kèm người làm, thời gian, giá trị trước và sau:

- sửa vai trò: thao tác, phạm vi, nhóm thông tin;
- gán hoặc gỡ vai trò cho người, cho đơn vị, cho trưởng và phó;
- bổ nhiệm hoặc thôi trưởng, phó; thêm hoặc bớt thành viên; đổi trực thuộc; tắt hoặc bật lại đơn vị. Đổi đơn vị chính
  ghi vào nhật ký chung; chỉ vào nhật ký này khi có kèm thêm hoặc bớt thành viên.

Nhật ký xem được ở ba nơi:

- tab "Lịch sử" trong trang sửa vai trò;
- mục "Lịch sử quyền" trên trang người dùng;
- tab Nhật ký đổi quyền trong Cài đặt hệ thống → Phân quyền, lọc được theo người, vai trò, thời gian. Mở tab này cần
  quyền "Nhật ký đổi quyền: xem".

Nhật ký chỉ thêm, không sửa, không xoá. Các dòng này nằm trong kho nhật ký chung, kèm IP và thiết bị, xem
[audit.md](audit.md).

## 8. Người dùng

Nằm ở **Cài đặt hệ thống → Người dùng** (không còn là tab của trang Vai trò; [access-redesign.md](access-redesign.md)).

**Danh sách:** họ tên, đơn vị chính, Vị trí, vai trò. Vị trí suy ra từ tổ chức: Trưởng, Phó, hoặc Nhân viên
([organization.md](organization.md)). Mỗi vai trò là một nhãn. Gán vai trò, Gỡ vai trò hàng loạt dùng component gán vai
trò chung, có ô "tại đơn vị" (người đã có vai trò giữ nguyên đơn vị của họ); thông báo có Hoàn tác.

**Form tạo người:** họ tên, tên đăng nhập, email, mật khẩu, Đơn vị chính, Chức danh. Không có vai trò. Tạo xong mở hồ
sơ ở tab Quyền.

**Hồ sơ một người**, các tab theo thứ tự:

1. **Tài khoản**.
2. **Quyền**: khối **Vai trò đang có**, mỗi vai trò kèm cách nhận. Gán trực tiếp thì thêm, gỡ và đổi "tại đơn vị" ngay
   tại đây, lưu ngay, có Hoàn tác; nếu vai trò còn nhận qua cách khác không giới hạn thì ghi rõ đơn vị không giới hạn gì.
   Vai trò nhận qua đơn vị, trưởng, phó, mọi người hiện nguồn kèm link tới Vai trò › Người nhận, không sửa ở đây. Rồi một
   dòng nhắc "Quyền cộng từ mọi vai trò"; **Quyền thực tế** (bảng theo loại chứng từ, gồm thao tác, phạm vi, nhóm thông
   tin, mỗi thứ một nhãn, và Từ vai trò; xem [data-scope.md](data-scope.md#kiểm-tra-quyền-thực-tế)); **Kiểm tra một
   chứng từ**: gõ số chứng từ thì biết người này xem được hay sửa được không, và vì sao, ví dụ "Xem được nhờ phạm vi Cùng
   đơn vị của vai trò Kế toán, qua đơn vị Phòng 1 (Kế toán chỉ tại Phòng 1)".
3. **Đơn vị**: các đơn vị người này thuộc, đơn vị chính, chức danh; sửa bằng component chung với Tổ chức › Thành viên
   (cần quyền "Tổ chức: sửa"). Trưởng, phó hiện dạng nhãn kèm link "Sửa ở Tổ chức" tới đúng đơn vị.
4. **Phiên và đăng nhập**: thời gian, IP, thiết bị, trình duyệt, kết quả. Lấy từ kho nhật ký ([audit.md](audit.md)).
5. **Lịch sử**; phần thay đổi quyền dùng bảng Lịch sử quyền chung (mục 7).

Link cũ `/settings/permissions/users/:id` chuyển thẳng tới tab Quyền của hồ sơ.

**Đổi đơn vị chính:** chọn đơn vị mới, kèm tuỳ chọn "Bỏ thành viên ở đơn vị cũ" (dùng khi chuyển công tác). Đơn vị
chính chỉ quyết đơn vị mặc định trên chứng từ mới và điểm bắt đầu khi đẩy việc duyệt quá hạn lên cấp trên; vai trò và
phạm vi Cùng đơn vị thay đổi là do thêm hoặc bớt thành viên. Hộp thoại hiện trước những gì sẽ thay đổi, rồi mới cho xác
nhận:

- vai trò bị mất và vai trò được thêm;
- quyền trên từng module đổi thế nào, dạng cũ → mới.

Việc đổi được ghi vào nhật ký. Thêm hay bớt thành viên của một đơn vị cũng hiện xem trước theo cách này.

## Đã chốt

- Vai trò theo công việc; bộ thao tác chuẩn; không có quyền "Duyệt" để tích (2026-11-20).
- Nhóm thông tin nhạy cảm mặc định ẩn, ba mức Ẩn, Xem, Xem và sửa (2026-11-20, 2026-11-21).
- Xuất và nhập Excel theo mã, có xem trước và hoàn tác; nhật ký đổi quyền chỉ thêm (2026-11-20).
- Giao diện bốn tab Vai trò, So sánh vai trò, Người dùng, Nhật ký đổi quyền; trang mẫu chỉ để tham khảo (2026-11-20).
- Tổ chức và Đánh số chứng từ có xem, sửa; Quy trình có xem, chỉnh tham số, quản lý luồng duyệt, quản lý uỷ quyền, quản lý phân việc;
  Nhật ký có xem, xuất, đặt thời hạn giữ (2026-11-21).
- Lập chứng từ phía dưới theo quyền Xem nguồn và quyền Tạo loại được lập; đổi người phụ trách là thao tác riêng
  (2026-11-21).

## Bước nền khi bắt đầu làm

- Đăng ký trang Người dùng và trang Vai trò có sẵn vào `client/routes.ts`. Không đăng ký trang Quyền mặc định đi kèm.
- Chạy `tests/server/authorization-assignment-safety.test.ts` sau mọi thay đổi khởi tạo quyền.
