# Ngăn bên phải: mở bản ghi và co giãn

> **Phạm vi (chủ dự án 2026-12-22):** tệp này đúng cho bản đủ và màn kế toán. Dự án đóng `fullEntry` vẽ màn nhập và màn xem của Bán hàng, Mua hàng, Kho, Tài sản, Sản xuất theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md). Bình luận, Nhật ký và việc không có thẻ Tệp đính kèm áp cho mọi bản ghi của cả hai bản: [`.agents/rules/record-page.md`](../../.agents/rules/record-page.md).

Trạng thái: chủ dự án "làm đi" (2026-11-22). Đã làm cả bốn phần: hết khựng, co giãn, các module mở bản ghi bằng ngăn,
ngăn của chứng từ và danh mục. Chỗ lệch so với thiết kế ghi ở [Đã làm và chỗ lệch](#đã-làm-và-chỗ-lệch-2026-11-22).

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
3. **Giới hạn.** (Thay ngày 2026-12-06, chủ dự án: "co nó được có tí à, cảm giác rất khó chịu". Luật cũ ghi "hẹp nhất là
   bề rộng mặc định", nên ngăn bản ghi mở ở 72rem gần như không co được, còn ngăn có mặc định ≥ màn hình trừ 240px thì
   không co được chút nào.)
   - Hẹp nhất là **30rem (480px), chung cho mọi ngăn** (`DRAWER_MIN_WIDTH`). Ngăn nào có mặc định hẹp hơn 30rem thì
     lấy mặc định làm sàn. Nội dung ngăn phải xếp được ở 480px (mục 7).
   - Bề rộng mặc định giữ như cũ: chỉ là chỗ ngăn mở ra lần đầu, và là nơi bấm đúp mép đưa về.
   - Rộng nhất là bề rộng màn hình trừ 240px, để luôn còn một dải trang phía sau: thấy mình đang ở đâu, và bấm vào đó là
     đóng ngăn. Mặc định rộng hơn mức này thì ngăn mở ở mức rộng nhất.
   - Bề rộng đã lưu nằm ngoài khoảng hẹp nhất và rộng nhất thì kẹp lại khi đọc.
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
   hai cột, kéo hẹp lại là về một cột. Từ 2026-12-06 điều này đúng cho mọi ngăn bản ghi: dưới 64rem bề rộng ngăn thì khung
   chứng từ là một cột (cột thuộc tính xuống dưới, chi tiết dòng thành tấm kéo), dưới 48rem thì bảng thành thẻ; không có
   gì tràn ngang, bị cắt hay chồng nhau ở 480, 640, 768 và 1024px bề rộng ngăn.
8. **Điện thoại** (dưới 640px): ngăn chiếm hết bề ngang như hôm nay, không có mép kéo.
9. **Nút phóng hết cỡ ở mọi ngăn** (chủ dự án chốt 2026-11-22, cả các module Cài đặt hệ thống): một nút chỉ có icon ở
   góc trên bên trái của ngăn, trước tiêu đề. Icon là hai mũi tên ở hai góc đối nhau hướng ra ngoài (`Maximize2`); bấm thì
   ngăn mở rộng sang trái tới mép phải của thanh bên, vẫn là ngăn (xem điểm 3 của mục "Chứng từ và danh mục", chủ dự án
   sửa lại ngày 2026-11-24). Khi đang hết cỡ icon đổi thành hai mũi tên hướng vào nhau (`Minimize2`), bấm thì về bề rộng
   trước đó. Nút có `aria-label` và tooltip "Mở rộng hết cỡ" / "Thu về", `aria-pressed` theo trạng thái, chỗ bấm 44px khi
   cảm ứng, không đè lên mép kéo hay tiêu đề. Chế độ hết cỡ nhớ theo người và loại ngăn như bề rộng. Trên điện thoại không
   có nút.
10. **Giữ nguyên phần còn lại**: trượt từ phải vào, trang phía sau mờ và không bấm được, bấm ra ngoài hoặc Esc là đóng,
    địa chỉ trang đổi theo bản ghi đang mở, nút quay lại của trình duyệt đóng ngăn, ngăn sửa hay xác nhận mở chồng lên
    ngăn ([overlay](../../.agents/skills/nocobase-app-development/references/frontend/references/overlay.md)).

## Hết khựng

Mở hay đóng một ngăn không được làm trang danh sách phía sau và khung app vẽ lại. Ngăn trượt vào trong 200ms, chậm dần ở
cuối (`ease-out`); ai bật "giảm chuyển động" thì không trượt. Đóng giữ như cũ: tắt ngay, không có hiệu ứng. Nền phía sau
chỉ mờ màu, không làm nhoè (blur). Ngăn không có `transition` nào trên bề rộng hay vị trí, nên khi kéo mép bám đúng con
trỏ từng khung.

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
| Người dùng                 | trang riêng (hồ sơ người dùng)                                     | đổi sang ngăn (giữ, chủ dự án chốt lại 11-24)    |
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
   tab, cột tóm tắt, bình luận, nhật ký. Xem và sửa đều ở trong ngăn.
2. **Bố cục theo bề rộng của ngăn.** Ngăn hẹp thì mọi phần xếp một cột, cột tóm tắt thành khối gập được dưới header (như
   "Màn hình hẹp" của record-page.md). Kéo ngăn đủ rộng thì cột tóm tắt hiện bên phải như trang đầy đủ.
3. **Nút "Mở rộng hết cỡ"** ở đầu ngăn mở rộng chính ngăn đó, và nó vẫn là ngăn (chủ dự án quyết định 2026-11-24, thay
   cách cũ "thanh điều hướng và thanh trên của app vẫn còn", tức ngăn thành một trang có khung nằm dưới thanh trên):
   - vẫn là lớp phủ trượt từ phải, cao hết cửa sổ, đè lên cả thanh trên của app như ngăn bình thường;
   - chỉ khác là mép trái kéo tới mép phải của thanh bên. Thanh bên vẫn thấy, nằm dưới lớp mờ; bấm vào đó là đóng ngăn
     như bấm ra ngoài ngăn bình thường;
   - thanh bên đang thu gọn còn icon hay đang đóng thì mép trái theo mép phải của phần thanh bên đang hiện;
   - không có khung riêng và không chui xuống dưới thanh trên.

   Nội dung và địa chỉ không đổi. Bấm lại ("Thu về") thì ngăn về bề rộng trước đó. Chế độ này được nhớ như bề rộng: ai
   hay xem hết cỡ thì lần sau mở là hết cỡ.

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
  hơn các ngăn khác. (Đã làm như vậy: mặc định 1024px ở màn hình từ 1280px, 768px dưới đó.) Ngày 2026-11-24 hồ sơ
  từng bị đổi thành trang con trong vài giờ; chủ dự án chọn lại ngăn cùng ngày. Trong ngăn giữ đầu hồ sơ và các tab
  Tài khoản, Quyền, Đơn vị, Phiên và đăng nhập, Nhật ký, có Trước và Sau khi mở từ danh sách Người dùng. Mở từ Vai trò
  hay Tổ chức thì ngăn đè lên trang đó (route `settingsPermissionUser`, `settingsOrganizationUser`).
- Phân quyền › vai trò: hôm nay là danh sách vai trò bên trái và ma trận quyền bên phải ngay trong trang. Ma trận rộng,
  đặt vào ngăn sẽ chật; đề xuất giữ như hiện nay. (Đã giữ.)

## Đã làm và chỗ lệch (2026-11-22)

Hết khựng, đo trên site thật (Vite dev, Chromium headless, 1440px; số là khối chặn dài nhất của luồng chính khi mở / đóng
ngăn):

| Trang                       | Trước                       | Sau                                                |
| --------------------------- | --------------------------- | -------------------------------------------------- |
| Thông báo › Loại thông báo  | mở 187ms, đóng 167ms        | mở 57–76ms, đóng 0–65ms                            |
| Loại thông báo, CPU chậm ×4 | mở 658ms                    | mở 226ms                                           |
| Thông báo › Lịch sử gửi     | mở 190ms, đóng 182ms        | mở 62ms, đóng 0                                    |
| Nhật ký                     | mở 439ms, đóng 472ms        | mở 121ms, đóng 111ms                               |
| Kéo mép ngăn                | mép trễ sau con trỏ 19–93px | mép trễ 1px; React vẽ 2 lần mỗi lần kéo (bấm, thả) |

Cách làm: trang danh sách đọc địa chỉ của chính nó qua `usePageSearchParams`, `usePageNavigate`, `useListLocation`
(`client/routing/page-route-scope.tsx`), nên ngăn mở hay đóng không làm nó vẽ lại; khung app (thanh bên, tooltip) giữ
giá trị ổn định. Số lần vẽ lại ngoài ngăn ở Loại thông báo: 1240 → 248 khi mở.

Chỗ lệch và việc còn lại:

- Nhật ký vẫn vẽ lại cả bảng khi ngăn mở (2491 lần): bảng nhận lại dữ liệu và trạng thái "bị che"; việc này giờ được
  React chia nhỏ ở mức ưu tiên thấp nên khối chặn còn khoảng 120ms. Bỏ hẳn cần memo từng dòng trong `DataTable`, phần
  của phiên khác.
- Việc nền, Lần chạy và Excel: đã sửa code như các trang trên nhưng site không có bản ghi để mở, nên chưa đo.
- Tổ chức › đơn vị: chỉ bảng mở ngăn. Cây và sơ đồ vẫn hiện đơn vị ngay bên cạnh như trước, vì ở đó khung chi tiết đã
  nằm cạnh danh sách; mở thêm ngăn sẽ thành hai chỗ xem cùng một đơn vị. Sửa từ cây, sơ đồ hay menu "…" của một dòng mở
  hộp thoại sửa riêng (`units/edit/:unitId`); sửa trong ngăn mở hộp thoại chồng lên ngăn ở địa chỉ cũ
  `units/:unitId/edit`, nên link cũ vẫn mở đúng form (giờ là trên ngăn của đơn vị đó).
- Đánh số chứng từ › mẫu số: bấm dòng (hoặc link trên mẫu) mở ngăn `:seriesId`; Sửa và Đặt số tiếp theo trong ngăn mở
  hộp thoại chồng lên ngăn ở địa chỉ cũ (`:seriesId/edit`, `:seriesId/next`); menu "…" của dòng mở hộp thoại riêng
  (`edit/:seriesId`, `next/:seriesId`).
- Quy trình › Định nghĩa và hồ sơ người dùng giữ nguyên địa chỉ, nên không cần chuyển hướng địa chỉ cũ.
- Chứng từ và danh mục: chưa có loại thật nào, nên thử bằng một loại giả trong `tests/client/document-drawer.test.tsx`.
  Ngăn không có đầu riêng: nút phóng to đứng đầu và nút × đứng cuối hàng tên trong header của trang bản ghi, nên không
  lặp tên bản ghi và không mất một thanh trống (chủ dự án 2026-11-24: trên điện thoại thanh đó cao 60px chỉ chứa ×; hồ
  sơ người dùng cũng vậy, × cuối hàng tên của `DetailHeader`). Hỏi lại khi còn thay đổi chưa lưu dùng câu hỏi sẵn có của trang bản ghi (nút "Huỷ" / "Đồng ý"), không
  phải câu hỏi của ngăn.
- Mở một nấc (sửa 2026-11-22 theo chủ dự án): trước đây ngăn Loại thông báo trượt vào ở 576px trong lúc trang con còn
  tải, rồi nhảy sang 1024px khi nội dung về (x 885 → 416 trong một khung, lúc 526ms). Nay bề rộng của ngăn khai báo theo
  route (`client/components/drawer-widths.ts`), nên khung đầu tiên đã là 1024px và ngăn chỉ trượt một lần. Ngăn có trong
  DOM 85–150ms sau cú bấm trên bản dev (một khối chặn 60–95ms: React dev vẽ lại các `Link` và tooltip của khung app khi
  địa chỉ đổi, việc của react-router; bản build nhanh hơn nhiều).
- Lớp mờ: quy tắc chung trong `client/styles.css` đặt `backdrop-filter: blur(4px)` cho mọi lớp phủ và thắng mọi class,
  nên lần sửa đầu bằng class không có tác dụng. Nay lớp phủ của ngăn mang `data-presentation="drawer"` và có quy tắc riêng
  `backdrop-filter: none` (đo trên site: `none`).
- Hết cỡ (làm lại 2026-11-24 theo chủ dự án): ngăn vẫn modal, có lớp mờ, cao hết cửa sổ; chỉ mép trái đặt bằng mép phải
  của thanh phân hệ (`[data-slot="app-rail"]`, phủ cả cột phân hệ; khung không có thanh này thì dùng mép trái vùng nội
  dung), và không bao giờ nằm bên phải vị trí đang đứng, nên mở rộng không làm ngăn hẹp đi (24/12; trước đó dừng ở mép
  phải thanh bên). Mép phải giữ ở cạnh cửa sổ. Cách
  2026-11-22 (ngăn phủ đúng vùng nội dung dưới thanh trên, không lớp mờ, không modal) đã bỏ. Ảnh ở
  `storage/ui-workflow/fixes-1124/drawer-expand/`.
- Nút phóng và mép kéo, đo trên site (Loại thông báo và hồ sơ người dùng): ở 1440 và 1024 nút 28px tại góc trái trên, ở
  768 có cảm ứng nút và mép 44px; ở 390 không có nút, không có mép. Không đè tiêu đề, không đè mép, không cuộn ngang ở
  cả bốn cỡ. Ở 768 hồ sơ người dùng (tối đa 768px) chiếm hết bề ngang, nửa mép kéo nằm ngoài màn hình nhưng vẫn kéo hẹp
  lại được.
- Mở thẳng địa chỉ ngăn (tải lại trang): ngăn vào DOM sau khoảng 1,25s (tải trang), rồi trượt một lần ở đúng bề rộng.
- Đã thử hoãn phần nội dung của ngăn sang khung sau để ngăn trượt sớm hơn: không đổi gì đáng kể (130/107/103ms so với
  152/104/85ms), vì phần chậm là khung app vẽ lại, nên đã bỏ.
- Bề rộng mặc định của mọi ngăn giữ đúng class cũ của chúng (đo trên site 2026-11-22: Loại thông báo 1024px ở 1440 và
  672px ở 1024; Lịch sử gửi, Nhật ký 576px; hồ sơ người dùng 1024px ở 1440, ở 1024 ra 784px vì admin đã lưu bề rộng
  872px, bị giới hạn theo chỗ trống). Định nghĩa quy trình, đơn vị và mẫu số chưa đo vì site không có bản ghi mở được. Lần đo đầu ra 761px vì ngăn khi ấy có
  `transition` trên mọi thuộc tính và bề rộng bị đọc giữa chừng; nay ngăn không có transition và việc đo tắt transition.
