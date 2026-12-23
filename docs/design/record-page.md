# Khuôn chung cho trang chi tiết

> **Phạm vi (chủ dự án 2026-12-22):** tệp này đúng cho bản đủ và màn kế toán. Dự án đóng `fullEntry` vẽ màn nhập và màn xem của Bán hàng, Mua hàng, Kho, Tài sản, Sản xuất theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md). Bình luận, Nhật ký và việc không có thẻ Tệp đính kèm áp cho mọi bản ghi của cả hai bản: [`.agents/rules/record-page.md`](../../.agents/rules/record-page.md).

Trạng thái: đã làm (giai đoạn 11, 2026-11-21) thành component `RecordPage`; chưa trang thật nào dùng vì chưa có loại
chứng từ thật (xem [build-decisions.md](build-decisions.md) giai đoạn 11). Khuôn này hiện trong ngăn bên phải mở từ danh sách, không phải một trang riêng: ngăn co giãn được, bố cục theo bề rộng của ngăn, nút "Mở trang đầy đủ" phóng ngăn ra hết vùng nội dung (chủ dự án, 2026-11-22; [drawer.md](drawer.md#chứng-từ-và-danh-mục-ngăn-là-trang-của-bản-ghi)). Mọi trang mở một bản ghi đều dùng chung khuôn này: chứng từ (bản ghi nghiệp vụ có trạng
thái, đi qua duyệt) và danh mục (bản ghi dùng chung, không có trạng thái duyệt). Mỗi loại bản ghi chỉ khai báo phần riêng của nó: tên các tab, nội dung tóm tắt
ở cột phải, các thao tác. Phần tham chiếu ERPNext bên dưới đo trên báo giá và khách hàng của ERPNext; khuôn này không phụ
thuộc vào loại bản ghi nào.

## Tham chiếu: form của ERPNext (cổng 8090, thao tác thử ngày 2026-11-20)

Đã mở báo giá nháp `SAL-QTN-2026-00018`, báo giá đã duyệt `SAL-QTN-2026-00017` và một khách hàng. Chỉ mở menu và hộp
thoại để xem rồi đóng. Sau đó kiểm database: không có báo giá, đơn bán, việc giao, bình luận, chia sẻ, tệp hay thẻ nào
mới.

- **Mọi loại bản ghi cùng một khuôn.** Báo giá có 5 tab: Chi tiết, Địa chỉ & Liên hệ, Điều khoản, Thêm thông tin, Kết
  nối. Khách hàng có 11 tab: Tổng quan, Chi tiết, Địa chỉ & Liên hệ, Kế toán, Thuế, Mục, Thiết lập, Đội ngũ bán hàng,
  Người dùng cổng thông tin, Thêm thông tin, Kết nối. Cột phải của hai loại giống hệt nhau.
- **Thứ được ghim.** Đã cuộn form xuống 900px rồi đo lại vị trí:
  - header cao 48px dính trên cùng (`top: 0`);
  - hàng tab cao 42px dính ngay dưới header (`top: 48px`);
  - cột phải rộng khoảng 277px đứng yên; chỉ cột form cuộn.
- **Header:**
  - Bên trái là "Báo giá / Tên khách hàng" kèm nhãn trạng thái ("Nháp" xám, "Đã duyệt" xanh lá).
  - Bên phải, khi báo giá ở Nháp: "Lấy vật phẩm từ ▾" (Cơ hội), hai mũi tên ‹ › sang bản ghi trước/sau, nút "…", nút
    chính "Chức năng ▾" chứa các bước duyệt ("Gửi duyệt", "Trợ giúp").
  - Bên phải, khi đã duyệt: "Đặt là Đã mất", "Tạo ▾" (Phiên bản mới), ‹ ›, "…", "Hủy".
  - Menu "…": Chuyển đổi thanh bên, Email (Ctrl+E), Tải lại, Trùng lặp (Shift+D), Mới Báo giá (Ctrl+B), Chuyển đến
    trường (Ctrl+J), Hiển thị liên kết, Sao chép vào Khay nhớ tạm, Nhắc tôi (Shift+R), Hoàn tác (Ctrl+Z), Làm lại
    (Ctrl+Y), Lặp lại, Mẫu, Tài liệu.
- **Cột phải:**
  - Trên cùng là tên và mã bản ghi, kèm ba icon In, Đính kèm PDF, Thích.
  - Bốn mục có nút "+":
    - Chỉ định: giao việc, giao cho tôi, giao cho người hoặc nhóm, hạn, ưu tiên, bình luận. Bản ERPNext này báo lỗi
      server (`ValueError`) ngay khi mở hộp.
    - Tập tin đính kèm.
    - Thẻ.
    - Chia sẻ.
  - Dưới cùng là người sửa cuối và người tạo, có thời gian.
  - ERPNext không đặt số liệu nghiệp vụ nào ở cột phải; tổng tiền và trạng thái chỉ nằm trong form.
- **Dưới form:** ô "Bình luận"; mục "Hoạt động" ghi lại tạo, sửa, chuyển trạng thái, có nút "Email mới".

## Khuôn đề xuất

```text
┌──────────────────────────────────────────────────────────────┬────────────────────┐
│ Chứng từ A / A-001  [Đang thực hiện]  [Tạo ▾] ‹ › … [Chính]  │                    │  ← header, ghim
├──────────────────────────────────────────────────────────────┤  CỘT PHẢI (ghim)   │
│ Chi tiết | Tab 2 | Chứng từ | Bình luận 4 | Nhật ký 9        │                    │  ← hàng tab, ghim
├──────────────────────────────────────────────────────────────┤  Tóm tắt           │
│                                                              │  Thao tác nhanh    │
│  nội dung tab (cuộn)                                         │  Tiến độ           │
│                                                              │  Tiến trình duyệt  │
│                                                              │  Chứng từ liên quan│
│                                                              │  Người phụ trách   │
│                                                              │  Được giao         │
└──────────────────────────────────────────────────────────────┴────────────────────┘
```

### Header (ghim trên cùng)

- **Bên trái:** "Loại bản ghi / Tên bản ghi" và nhãn trạng thái. Khi có thay đổi chưa lưu, thêm nhãn "Chưa lưu".
- **Bên phải, từ trái sang:**
  - các nút phụ của trạng thái hiện tại;
  - ‹ › để sang bản ghi trước/sau, theo đúng bộ lọc và thứ tự của danh sách vừa mở;
  - nút "…";
  - nút chính: bước tiếp theo mà người xem được phép làm (Lưu, Gửi duyệt, Duyệt…). Khi có nhiều bước cùng lúc, nút chính
    thành menu "Thao tác ▾", giống "Chức năng" của ERPNext.
- **Nút "Tạo ▾"** (chứng từ có chuỗi): liệt kê các loại chứng từ lập tiếp được từ chứng từ này, chỉ những loại người xem
  có quyền Tạo. Bước nào bật phân việc thì chỉ người được giao, hoặc người điều phối của đơn vị đang giữ việc, mới lập được ([assignment.md](assignment.md#một-việc-đi-thế-nào)). Nút chỉ bật khi chứng từ ở Đã duyệt hoặc Đang thực hiện
  ([process.md](process.md#chuỗi-chứng-từ)).
- **Hai nút Duyệt và Từ chối:** người đang có việc duyệt thấy hai nút này đứng cạnh nhau ở vị trí nút chính, thay cho
  luật một nút chính. Xem [approval.md](approval.md#giao-diện).
- **Thao tác trong menu "…"**, chỉ hiện khi dùng được ở trạng thái hiện tại và người xem có quyền:
  - chung cho mọi chứng từ: Rút lại, Cho ý kiến, Thêm người duyệt, Chuyển ([approval.md](approval.md)); Huỷ kèm lý do
    ([process.md](process.md#huỷ-đóng-xoá));
  - của phần thực hiện, riêng từng loại nếu loại đó có: Tạm dừng, Tiếp tục, Đóng.
- **Nhãn trạng thái** bấm được: mở sơ đồ các bước của quy trình, tô bước hiện tại và các bước đã đi.
- **Menu "…":** Nhân bản, Sao chép liên kết, Xoá (chữ đỏ, nằm cuối). Mỗi loại bản ghi thêm mục riêng của nó. Ctrl+S để
  lưu. Chưa làm Hoàn tác, Làm lại, Chuyển đến trường và các phím tắt khác của ERPNext.

### Hàng tab (ghim dưới header)

- Mỗi loại bản ghi tự khai báo các tab của nó. Tab đầu chứa thông tin dùng hằng ngày và mọi trường bắt buộc.
- Tab không có gì để hiện thì ẩn đi.
- Tab đang mở nằm trong URL (`detailTab`), nên tải lại trang hay gửi link vẫn mở đúng tab.
- Lưu bị lỗi ở một tab đang ẩn thì tab đó hiện chấm đỏ, và trang tự chuyển sang tab có lỗi đầu tiên.
- Kiểu tab là tab gạch chân sẵn có của app (`data-variant='line'` trong `client/styles.css`).

### Cột phải (ghim, đứng yên khi form cuộn)

Cột này đã được dựng lại ngày 2026-11-25 theo [record-side.md](record-side.md); phần dưới đây là nội dung, bố cục chi tiết nằm ở đó.

Cột này chứa những thông tin hay xem và những thao tác hay dùng, để lúc nào cũng thấy mà không phải cuộn. Cột rộng 320px (288px khi trang rộng 768 tới dưới 960px). Cột tự cuộn riêng nếu dài hơn màn hình.

1. **Thuộc tính** (trước đây là "Tóm tắt"; chủ dự án bỏ tên, loại, nhãn trạng thái khỏi cột vì header dính đã hiện, 2026-11-25): vài con số hay xem, do mỗi loại bản ghi tự khai báo, theo dòng "nhãn giá trị", kèm dòng Người phụ trách (mục 6). Ví dụ
   một chứng từ: một trường số tiền, một trường ngày hạn. Một danh mục: vài con số cộng dồn từ các chứng từ liên quan tới nó. ERPNext không có phần này. Mình thêm vì
   chính những con số này người dùng hay phải cuộn đi tìm.
2. **Thao tác nhanh:** hàng icon có tooltip (Sao chép liên kết…; In và Tải PDF khi có), tuỳ loại bản ghi. Chỉ hiện thao tác
   người xem được phép làm.
3. **Tiến độ** (chứng từ có phần thực hiện): các thanh như "Đã lập B 60%", tự tính từ chứng từ phía dưới. Xem
   [process.md](process.md#tiến-độ-tự-tính).
4. **Tiến trình duyệt** (chứng từ đang hoặc đã đi qua bộ duyệt): các cấp, nhóm, người duyệt và kết quả. Xem
   [approval.md](approval.md#giao-diện).
5. **Chứng từ liên quan:** chuỗi phía trên và phía dưới, mỗi mục là liên kết kèm số và trạng thái. Việc lập tiếp
   chưa xong cũng hiện ở đây, ví dụ "Lập B: đang ở Tổ 1, chờ chia" ([assignment.md](assignment.md#giao-diện)). Xem
   [process.md](process.md#chuỗi-chứng-từ).
6. **Người phụ trách:** thay cho "Chỉ định" của ERPNext. Có nút đổi người phụ trách, nếu người xem có thao tác "Đổi người phụ trách"; dùng được tới khi chứng từ kết thúc (Hoàn tất, Đã đóng, Đã huỷ).
7. **Người:** Người tạo, Người sửa cuối, Người phụ trách, Được giao, là nhóm cuối của cột ([record-layout.md](record-layout.md) mục 4c). Bản ngắn: Phụ trách, Được giao, Người tạo kèm ngày ở cuối cột trái; ai sửa cuối chỉ xem ở Nhật ký.

Không làm "Thẻ" và "Chia sẻ": ai được xem bản ghi nào đã do phân quyền quyết định.

### Bình luận và Nhật ký (hai tab)

- **Bình luận:** trao đổi nội bộ về bản ghi, có nhắc tên (@người dùng), trả lời, sửa câu của mình, ảnh, video và tệp gửi kèm. Cũ ở trên, mới ở dưới, ô viết sát đáy.
  Quyết định chủ dự án 2026-11-25: gợi ý @ chỉ gồm người xem được bản ghi đó (cùng một hàm kiểm với lúc gửi thông báo); nếu có người khớp tên nhưng bị loại thì cuối danh sách có dòng mờ báo điều đó.
  Cùng quyết định: ô chọn người phụ trách mới chỉ gợi ý người sẽ xem được bản ghi khi làm chủ (đang xem được, hoặc một vai trò xem loại này); đổi người phụ trách sang người khác bị server từ chối. Ô giao việc và chuyển duyệt không đổi vì người được chọn tự có quyền xem.
- **Nhật ký:** bảng Lúc, Người làm, Việc, Nội dung; lọc theo Tất cả, Sửa đổi, Chứng từ, Trạng thái, theo người và khoảng
  ngày. Nói bằng việc thật: bước tự chuyển ghi chứng từ đã gây ra và đã làm gì, người làm là người xác nhận chứng từ đó. Việc kéo theo bị lỗi hẳn, các thao tác duyệt (duyệt, từ chối, thêm người, chuyển, cho ý
  kiến), và mỗi lần sinh, chia, nhận, trả lại, chia lại, xong, huỷ việc ([assignment.md](assignment.md#ghi-lại)) cũng
  hiện ở đây.
- Mỗi phần là một tab có số đếm, chỉ tải khi mở tab.

### Xem và sửa

- Cùng một trang cho cả xem và sửa, như form của ERPNext. Mẫu chung của template thì tách trang xem và trang sửa riêng.
- Trường nào sửa được là do trạng thái và quyền quyết định. Ví dụ chứng từ Nháp thì sửa được, Đang duyệt thì chỉ đọc.
- Rời trang khi còn thay đổi chưa lưu thì hỏi lại, dùng cơ chế chặn rời trang sẵn có của app.

### Màn hình hẹp

- Khi khung chứa hẹp (ngăn hẹp, hoặc màn hình dưới `md`; tính theo bề rộng của ngăn, không theo màn hình), cột phải chuyển thành khối tóm tắt gập được, nằm ngay dưới header. Thuộc tính (có người phụ trách), Thao tác nhanh, Tiến độ, Tiến trình
  duyệt và Chứng từ liên quan nằm trong khối đó, theo đúng thứ tự của cột phải; dòng khi đóng luôn nêu người phụ trách.
- Hàng tab cuộn ngang được, vẫn dính dưới header.

## Cần làm thêm ở server để có khuôn này

- Bảng bình luận dùng chung cho mọi loại bản ghi: loại, mã bản ghi, người viết, nội dung, thời gian, câu được trả lời, lúc sửa. Tệp của
  bình luận nằm ở bảng `recordAttachments`, đường tải có kiểm quyền riêng ([files.md](../../.agents/rules/files.md)).
- Nhật ký hoạt động: dùng kho nhật ký chung ở [audit.md](audit.md), tab Nhật ký chỉ là cách xem lọc theo chứng từ.
- Người phụ trách là một trường của từng loại bản ghi, dùng luôn cho phạm vi "Cá nhân" trong phân quyền. Lúc tạo, Người
  phụ trách mặc định là người tạo; lập từ chứng từ nguồn hay nhân bản cũng lấy theo người lập.

## Đã chốt

- Mọi trang chi tiết dùng khuôn này: header và hàng tab dính trên cùng, cột phải đứng yên.
- Giữ phần "Tóm tắt" ở đầu cột phải, dù ERPNext không có. Mỗi loại bản ghi tự khai báo các con số hiện ở đó.
- Cột phải có thêm Tiến độ, Tiến trình duyệt và Chứng từ liên quan; header có nút "Tạo ▾", hai nút Duyệt và Từ chối
  cho người duyệt, và thao tác chung trong menu "…" (2026-11-20, 2026-11-21).
