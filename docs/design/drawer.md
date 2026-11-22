# Ngăn bên phải: mở bản ghi và co giãn

Trạng thái: chủ dự án đồng ý hướng (2026-11-22), chốt ngăn là trang của bản ghi chứng từ và danh mục; các chi tiết
khác đang bàn, chưa làm. Chưa có mục nào được "làm đi".

Bối cảnh: chủ dự án thích cách trang Thông báo › Loại thông báo mở một bản ghi: bấm một dòng thì một ngăn trượt từ mép
phải vào, cao hết màn hình, trang phía sau mờ đi và vẫn thấy được. Muốn giữ đúng cách đó, thêm co giãn được, và cho các
module khác mở bản ghi giống như vậy.

Ngăn này là `RouteDrawer` (`client/components/route-drawer.tsx` gọi `RouteOverlay` với `drawer`), dùng chung cho mọi ngăn
bên phải. Sửa một chỗ thì mọi ngăn đều có.

## Tham chiếu (2026-11-22)

Ảnh và kết quả thao tác ở `storage/ui-workflow/drawer-resize-refs/` (`try/` là ảnh lúc kéo thử). Ba mẫu đầu đã mở và kéo
thật bằng chuột và bàn phím; ba mẫu sau chỉ đọc hướng dẫn và xem ảnh.

| Mẫu                                                             | Đã thấy                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ant Design, Drawer, ví dụ "Resizable"                           | Kéo mép trái, con trỏ thành mũi tên hai chiều, vùng kéo rộng 4px, mép hiện một đường màu khi kéo. Ví dụ không có giới hạn: kéo được hẹp tới 12px (nội dung biến mất) và rộng tới gần hết màn hình. Bài học: phải có bề rộng nhỏ nhất và lớn nhất.               |
| Fluent 2 (Microsoft), Drawer "Resizable"                        | Chỗ kéo là một nút vô hình rộng 24px có vai trò `separator`, nhận phím: hai lần mũi tên phải làm ngăn rộng từ 320 lên 546px. Hướng dẫn tách ngăn phủ (modal, trang sau mờ) với ngăn nằm cạnh trang.                                                             |
| Primer (GitHub), PageLayout có ô co giãn                        | Chỗ kéo có tên "Draggable pane splitter", vai trò `slider` với giá trị nhỏ nhất, lớn nhất, hiện tại (256, 481, 296); giá trị lớn nhất theo bề rộng màn hình. Rê chuột thì hiện một đường màu mảnh. Phím mũi tên đổi từng ít một. Bấm đúp không đưa về mặc định. |
| shadcn/ui, Resizable                                            | Chỗ kéo vai trò `separator`, mũi tên đổi 5%. Đây là thành phần có sẵn trong bộ giao diện app dùng, nhưng làm cho các ô chia đôi trong trang, không phải ngăn phủ.                                                                                               |
| Atlassian, Drawer (hướng dẫn)                                   | Ngăn có các cỡ hẹp, vừa, rộng, rất rộng, hết màn hình. Cảnh báo: ngăn rất rộng hoặc hết màn hình làm người dùng quên mình đang ở đâu; khi đó nên mở thành trang riêng.                                                                                          |
| Material 3 side sheets, Salesforce Lightning Panels (hướng dẫn) | Ngăn bên chứa nội dung phụ của trang đang xem, cao hết vùng chứa; Salesforce ghi rõ chỉ dùng trên máy tính.                                                                                                                                                     |

## Co giãn

1. **Kéo mép trái của ngăn.** Rê chuột vào mép thì con trỏ thành mũi tên hai chiều và mép hiện một đường màu chính
   (`primary`) mảnh; lúc đang kéo đường này giữ nguyên. Không có tay nắm hay chấm nào vẽ thêm lên mép.
2. **Vùng kéo.** Chuột: rộng 12px, nửa trong nửa ngoài mép. Cảm ứng (máy tính bảng): rộng 44px. Vùng kéo không che
   thanh cuộn hay nút của ngăn.
3. **Giới hạn.**
   - Hẹp nhất là bề rộng mặc định của ngăn đó (hôm nay `sm:max-w-xl`, khoảng 576px; ngăn Loại thông báo rộng hơn). Nội
     dung ngăn được làm cho bề rộng mặc định, nên không cho hẹp hơn.
   - Rộng nhất là bề rộng màn hình trừ 240px, để luôn còn một dải trang phía sau: thấy mình đang ở đâu, và bấm vào đó là
     đóng ngăn.
   - Màn hình thu nhỏ lại thì ngăn tự thu theo, không vượt giới hạn.
4. **Bấm đúp vào mép** thì về bề rộng mặc định. Primer không làm điều này; app chọn làm vì đây là cách duy nhất để trả
   về mặc định mà không phải kéo đúng chỗ.
5. **Bàn phím.** Mép kéo nhận Tab, có vai trò `separator` với tên "Đổi bề rộng ngăn" và giá trị nhỏ nhất, lớn nhất, hiện
   tại. Mũi tên trái làm rộng thêm 32px, mũi tên phải làm hẹp đi 32px; Home về hẹp nhất, End về rộng nhất; Enter về mặc
   định.
6. **Nhớ bề rộng theo từng người và từng loại ngăn.** Ngăn Loại thông báo để rộng thì lần sau mở, ở máy nào, vẫn rộng như
   vậy. Lưu cùng chỗ với cấu hình bảng theo người ([table.md](table.md), "Lưu theo người dùng"), mỗi ngăn một mã cố
   định như mã bảng. Lưu sau khi thả chuột, không lưu từng bước kéo.
7. **Nội dung theo bề rộng của ngăn, không theo màn hình.** Hôm nay ngăn Loại thông báo chia hai cột khi màn hình đủ
   rộng (`xl:`). Khi co giãn được, cách chia cột phải theo bề rộng ngăn (container query), nên kéo ngăn rộng ra là thấy
   hai cột, kéo hẹp lại là về một cột.
8. **Điện thoại** (dưới 640px): ngăn chiếm hết bề ngang như hôm nay, không có mép kéo.
9. **Giữ nguyên phần còn lại**: trượt từ phải vào, trang phía sau mờ và không bấm được, bấm ra ngoài hoặc Esc là đóng,
   địa chỉ trang đổi theo bản ghi đang mở, nút quay lại của trình duyệt đóng ngăn, ngăn sửa hay xác nhận mở chồng lên
   ngăn ([overlay](../../.agents/skills/nocobase-app-development/references/frontend/references/overlay.md)).

## Mở bản ghi bằng ngăn ở các module

Quy tắc đề xuất: trong các module của Cài đặt hệ thống, bấm vào một dòng của danh sách thì bản ghi mở trong ngăn bên phải;
xem và các thao tác của bản ghi nằm trong ngăn. Tạo mới và form sửa vài trường vẫn là hộp thoại như hôm nay; mở từ ngăn
thì hộp thoại chồng lên ngăn, đóng lại về ngăn.

Hiện trạng (đọc từ các `routes.ts`, 2026-11-22):

| Module                     | Bấm một bản ghi hôm nay mở                                         | Theo quy tắc                                     |
| -------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ |
| Thông báo › Loại thông báo | ngăn                                                               | giữ, thêm co giãn                                |
| Thông báo › Lịch sử gửi    | ngăn                                                               | giữ, thêm co giãn                                |
| Nhật ký                    | ngăn                                                               | giữ, thêm co giãn                                |
| Việc nền › việc lỗi        | ngăn                                                               | giữ, thêm co giãn                                |
| Quy trình › Lần chạy       | ngăn                                                               | giữ, thêm co giãn                                |
| Nhập và xuất Excel         | ngăn                                                               | giữ, thêm co giãn                                |
| Người dùng                 | trang riêng (hồ sơ người dùng)                                     | đổi sang ngăn                                    |
| Phân quyền › người dùng    | trang riêng (cùng hồ sơ người dùng)                                | đổi sang ngăn, cùng ngăn với Người dùng          |
| Phân quyền › vai trò       | xem và sửa ngay trong trang (danh sách bên trái, ma trận bên phải) | đề xuất giữ, xem "Còn phải bàn"                  |
| Tổ chức › đơn vị           | hộp thoại sửa                                                      | đổi sang ngăn (xem đơn vị, nút Sửa mở hộp thoại) |
| Đánh số chứng từ › dãy số  | hộp thoại sửa                                                      | đổi sang ngăn (xem dãy số, nút Sửa mở hộp thoại) |
| Quy trình › Định nghĩa     | trang riêng theo loại chứng từ                                     | đổi sang ngăn                                    |
| Quy trình › Luồng duyệt    | trang riêng (trình vẽ luồng)                                       | giữ trang riêng: trình vẽ cần cả màn hình        |

## Chứng từ và danh mục: ngăn là trang của bản ghi

Đã chốt (chủ dự án, 2026-11-22): bấm một dòng trong danh sách chứng từ hay danh mục thì bản ghi mở trong ngăn, và ngăn
chính là trang của bản ghi. Không có trang chi tiết thứ hai.

1. **Ngăn chứa toàn bộ trang của bản ghi** theo khuôn [record-page.md](record-page.md): header với nút chính và ‹ ›, các
   tab, cột tóm tắt, bình luận, hoạt động, tệp đính kèm. Xem và sửa đều ở trong ngăn.
2. **Bố cục theo bề rộng của ngăn.** Ngăn hẹp thì mọi phần xếp một cột, cột tóm tắt thành khối gập được dưới header (như
   "Màn hình hẹp" của record-page.md). Kéo ngăn đủ rộng thì cột tóm tắt hiện bên phải như trang đầy đủ.
3. **Nút "Mở trang đầy đủ"** ở đầu ngăn phóng chính ngăn đó ra hết vùng nội dung của app: thanh điều hướng và thanh trên
   của app vẫn còn, danh sách phía sau không còn thấy. Nội dung và địa chỉ không đổi. Bấm lại ("Thu về") thì ngăn về bề
   rộng trước đó và danh sách hiện lại phía sau. Chế độ này được nhớ như bề rộng: ai hay xem hết cỡ thì lần sau mở là hết
   cỡ.
4. **Một địa chỉ cho mỗi bản ghi.** Ngăn là route con của danh sách. Gửi link, tải lại trang hay mở từ thông báo đều ra
   danh sách với ngăn của bản ghi đó đang mở. Ctrl hoặc Cmd + bấm, hoặc bấm chuột giữa vào một dòng, mở địa chỉ đó ở tab
   mới. Bản ghi được nhắc tới từ trang khác (Hộp thư, chứng từ liên quan) mở cùng ngăn đó, theo quy tắc "an overlay opens
   over the view the user is on" của overlay.
5. **Đóng khi còn thay đổi chưa lưu thì hỏi lại**, dùng cơ chế chặn đóng sẵn có của ngăn, cho mọi cách đóng: nút ×, Esc,
   bấm ra ngoài, nút quay lại của trình duyệt.
6. **Điện thoại:** ngăn vốn chiếm hết màn hình nên đã là trang đầy đủ; không có nút "Mở trang đầy đủ" và không có mép
   kéo.
7. **Bề rộng và chế độ hết cỡ** nhớ theo từng người và từng loại chứng từ, danh mục.

## Còn phải bàn

- Hồ sơ người dùng hôm nay đã chia tab (Tài khoản, Đơn vị, Vai trò và quyền thực tế, Phiên đăng nhập, Lịch sử; tab
  nằm trên địa chỉ trang). Vào ngăn thì giữ nguyên các tab; tab quyền thực tế có bảng rộng, nên ngăn này mặc định rộng
  hơn các ngăn khác.
- Phân quyền › vai trò: hôm nay là danh sách vai trò bên trái và ma trận quyền bên phải ngay trong trang. Ma trận rộng,
  đặt vào ngăn sẽ chật; đề xuất giữ như hiện nay.
- Các module của Cài đặt hệ thống có dùng nút "Mở trang đầy đủ" như chứng từ không, hay chỉ kéo.
