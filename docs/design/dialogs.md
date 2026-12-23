# Hộp thoại, ngăn và sửa tại chỗ

Trạng thái: **đã chọn hướng A** (chủ dự án, 2026-11-24: "tôi thiên hướng A"). Hướng B và C giữ lại bên dưới làm hồ sơ
lựa chọn, không build. Quy tắc dùng chung đã chép vào `.agents/rules/components.md` (mục "Form dialogs"). Chưa đụng code
app; build theo [Kế hoạch triển khai](#kế-hoạch-triển-khai-khi-chủ-dự-án-làm-đi) khi chủ dự án nói "làm đi".

Bối cảnh: chủ dự án mở "Sửa người dùng" ở trang Người dùng và nói: "những cái popup mở lên như này nó đơn giản quá,
tôi muốn ui/ux nó đẹp hơn". Khi xem bản nháp đầu của mockup, chủ dự án chê tiếp: "có những cái thụt thò khó chịu thế",
rồi bảo ghi cách giải quyết vào doc này (mục [Thẳng hàng](#thẳng-hàng-không-thụt-thò-chủ-dự-án-2026-11-24)).

Doc này áp cho cả họ hộp thoại của app, không phải bản vá riêng cho Người dùng.

- Mockup: `storage/ui-workflow/dialogs/mockup.html`. Một file tự chứa; thanh trên cùng chuyển hướng, tình huống, trạng
  thái (chưa đổi, đã đổi, có lỗi), sáng/tối, 1440/390, và "Hiện nay" để đối chiếu với hộp đang chạy.
- Ảnh: `storage/ui-workflow/dialogs/shots/` (`<hướng>-<tình huống>-<bề rộng>[-dark|-clean|-error].png`,
  `now-edit-*.png` là hộp hiện nay). Chụp lại bằng `node storage/ui-workflow/dialogs/shots.mjs` từ thư mục gốc.
- Ảnh mẫu tham khảo: `storage/ui-workflow/dialogs/references/`.

## Hộp hiện nay sai ở đâu

So ảnh chủ dự án gửi với `now-edit-1440.png`:

1. Không có nhận diện. Đầu hộp chỉ có "Sửa người dùng" và tên viết xám; không ảnh, không trạng thái, không đơn vị. Mở
   hộp lên không thấy ngay đang sửa ai.
2. Ba ô chồng nhau đều đặn, không chia nhóm, không một câu hướng dẫn. Tên đăng nhập có quy tắc riêng (3–30 chữ thường,
   số, dấu chấm, gạch dưới) mà người sửa không được biết.
3. Dấu `*` trên hai trong ba ô: hầu hết là bắt buộc thì đánh dấu cái không bắt buộc mới đúng.
4. Chân hộp là dải xám (`bg-muted/30`) trông như chỗ hết nội dung. Nút Lưu chưa đổi gì thì xám và rộng gấp đôi nút Huỷ;
   nút Huỷ viền xanh lại nổi hơn nút chính. Không có chữ nói vì sao chưa lưu được.
5. Nền phía sau làm nhoè (`backdrop-filter: blur(4px)` trong `client/styles.css`) cả trang, chữ và bảng thành vệt mờ.
   Ngăn bên phải đã bỏ nhoè từ 2026-11-22; hộp giữa màn còn giữ.
6. Không phím tắt, không báo đã sửa trường nào, không đường tắt sang hồ sơ để đổi những thứ hộp không có (đơn vị, vai
   trò, mật khẩu).

## Kiểm kê (đọc `client/`, 2026-11-24)

Tổng: 44 `DialogContent`, 14 `AlertDialogContent`, 8 `RouteDialog`, 9 `RouteDrawer`, 7 `SheetContent`, cộng
`ConfirmAction` (`pages/settings/shared.tsx`) được gọi ở 27 chỗ trong 12 file. Đếm theo hộp người dùng thấy (một
component có hai trạng thái tính là một):

| Loại                         | Số                           | Các hộp                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tạo mới                      | 6                            | Thêm người dùng (`user-form.tsx`), Mời người dùng (`invite-dialog.tsx`), Tạo hoặc sao chép vai trò (`role-dialog.tsx`), Thêm đơn vị (`unit-form.tsx`), Thêm dãy số (`numbering/series-dialog.tsx`), Uỷ quyền mới (`approval/delegations.tsx`)                                                                                                                                                                                                                                |
| Sửa bản ghi                  | 9                            | Sửa người dùng (`user-form.tsx`), Sửa đơn vị (`unit-form.tsx`), Thông tin vai trò (`role-info-dialog.tsx`), Sửa chức danh một người (`membership.tsx`), Đổi chức danh nhiều người (`unit-members.tsx`), Sửa bước phân việc (`process/work-steps.tsx`), Số tiếp theo (`numbering/next-dialog.tsx`), Tham số quy trình (`parameters-dialog.tsx`), Đặt lại mật khẩu (`password.tsx`)                                                                                            |
| Xác nhận hoặc nguy hiểm      | 17 hộp và 27 `ConfirmAction` | Bỏ thay đổi (`discard-guard.tsx`, `unit-intake.tsx`), xoá chứng từ, bình luận (`record-page.tsx`, `record-comments.tsx`), tệp trong khung chat (`attachment-list.tsx`), xác nhận bảng (`data-table.tsx`), xoá đơn vị (3 trạng thái, `unit-actions.tsx`), xoá vai trò (`role-delete-dialog.tsx`), xoá tài khoản (`user-admin/bulk.tsx`), thay trưởng (`membership.tsx`), hoàn tác nhập Excel (`excel/task.tsx`), gửi lại thông báo (`log-drawer.tsx`)                         |
| Chọn hoặc chuyển             | 13                           | Chuyển một hoặc nhiều đơn vị (`unit-actions.tsx`), Chuyển người sang đơn vị khác (`unit-members.tsx`), Đổi đơn vị và vai trò hàng loạt (`user-admin/bulk.tsx`), Thêm vai trò (`add-roles-dialog.tsx`), Gán vai trò cho người (`role-assign.tsx`), Chọn đơn vị của vai trò (`role-units.tsx`), Thêm người vào đơn vị (`add-people-dialog.tsx`, `no-unit-view.tsx`), Đổi phụ trách (`record-side.tsx`), Lập B (`dispatch-dialog.tsx`), Trả lại và Chia việc (`work-panel.tsx`) |
| Hành động có ghi chú         | 5                            | Duyệt, Trả lại, Từ chối (`approval/decision-bar.tsx`), quyết định trong Hộp thư (`approval/inbox.tsx`), bước quy trình có trường (`record-page.tsx`)                                                                                                                                                                                                                                                                                                                         |
| Cấu hình nhiều lựa chọn      | 9                            | Đổi cách nhận việc (`unit-intake.tsx`), xem lại, sao chép, bật tắt theo cột và theo mục của ma trận quyền (`matrix/dialogs.tsx`), Cột của bảng (`column-settings-dialog.tsx`), Xuất Excel (`use-excel-export.tsx`), Chọn tệp nhập (`excel/index.tsx`), Gửi thử thông báo (`test-send.tsx`)                                                                                                                                                                                   |
| Xem hoặc kết quả             | 5                            | Xem tệp (`file-preview-dialog.tsx`), kết quả mời, link lời mời (`invitations.tsx`), kết quả hàng loạt (`bulk.tsx`), Ctrl+K (`command-palette.tsx`)                                                                                                                                                                                                                                                                                                                           |
| Ngăn bản ghi (`RouteDrawer`) | 9                            | Chứng từ và danh mục (`record-drawer.tsx`), dãy số, việc lỗi, lịch sử gửi, loại thông báo, lần chạy, việc Excel, định nghĩa quy trình, sự kiện nhật ký                                                                                                                                                                                                                                                                                                                       |
| Sheet                        | 5                            | Danh sách của `ListDetail` trên máy hẹp, `DetailDrawer`, đơn vị của một người (`user-units.tsx`), hai sheet điều hướng (`app-sidebar.tsx`)                                                                                                                                                                                                                                                                                                                                   |

Nhận xét từ kiểm kê:

- Mỗi hộp tự ráp `DialogHeader`, `DialogTitle`, `DialogFooter` theo ý mình; không có khuôn chung cho đầu có nhận diện,
  nhóm trường, chữ hướng dẫn hay dòng trạng thái ở chân. Vì vậy sửa ở một hộp không sang được hộp khác.
- `PHONE_SHEET` có hai bản khác nhau (`client/lib/phone-sheet.ts` và `pages/settings/organization/model.ts`).
- Mới một hộp theo quy tắc "Choice dialogs stay short" (Đổi cách nhận việc); các hộp chọn chế độ khác chưa theo.
- Hồ sơ người dùng đã sửa Tên, Tên đăng nhập, Email ngay trong tab Tài khoản (`account-tab.tsx`); hộp "Sửa người dùng" từ
  menu dòng là bản thứ hai của cùng ba trường.

## Tham khảo

Đã mở và chụp năm hệ thiết kế công khai và ERPNext đang chạy ở máy (bật bốn container `erpnext-dev-*` để chụp rồi tắt
lại). Linear chỉ lấy được ảnh trong tài liệu của họ. Notion và Attio không có trang công khai nào mở được hộp form (trang
help của Attio chỉ còn chữ); Height đã đóng cửa năm 2025. Ba nguồn này không tính.

| Mẫu                                  | Ảnh                                                                                                       | Lấy ý                                                                                                                                                                                                                                        | Không lấy                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Atlassian, Modal dialog              | `atlassian-2-modal`, `atlassian-3-form`, `atlassian-4-danger`                                             | Bốn cỡ đặt tên (small, medium, large, x-large) thay vì bề rộng tự đặt mỗi nơi. Hộp nguy hiểm: icon cảnh báo cạnh tiêu đề dạng câu hỏi, liệt kê hậu quả cụ thể ("4 trang có link sẽ hỏng"), nút đỏ ghi đúng việc. Huỷ là nút chữ, không viền. | Tiêu đề không có nhận diện bản ghi                |
| GitHub Primer, Dialog                | `primer-4-fixed-regions`, `primer-5-footer-buttons`, `primer-6-side-sheet`, `primer-7-phone-bottom-sheet` | Đầu và chân cố định, chỉ thân cuộn. Một hộp có ba vị trí: giữa màn, ngăn phải, đáy màn điện thoại, cùng một component. Nút nguy hiểm đứng giữa Huỷ và nút chính.                                                                             | Đầu hộp là dải có viền dưới đậm; ba nút cùng hàng |
| Vercel Geist, Modal                  | `vercel-2-modal`                                                                                          | Thân hộp trắng, chân cùng màu nền với viền mảnh phía trên. Huỷ bên trái, nút chính bên phải, hai đầu chân hộp.                                                                                                                               | Nút chính đen                                     |
| Shopify Polaris, Modal               | `polaris-4-modal`                                                                                         | Bốn trường hợp dùng được ghi rõ: xác nhận, cấu hình, nhập liệu, xem trước. Nền phía sau tối hẳn một màu, không nhoè.                                                                                                                         | Nút đóng tròn, nút chính dạng viên thuốc          |
| Stripe Apps, FocusView               | `stripe-1-focusview`, `stripe-2-focusview-more`                                                           | Việc nhiều trường mở ở ngăn bên phải cao hết màn, trang phía sau vẫn thấy. Mỗi nhóm có tiêu đề nhỏ và một câu giải thích ("Select who can be assigned tasks for this list"). Đóng khi chưa lưu thì hỏi lại.                                  | Đầu ngăn tô màu thương hiệu của app               |
| Linear, mẫu tạo issue (ảnh tài liệu) | `linear-3-templates`                                                                                      | Đầu hộp ghi ngữ cảnh bằng chip (nhóm, mẫu). Chỉ trường không bắt buộc mới có chữ "(Optional)"; câu hướng dẫn nằm ngay dưới nhãn. Chân có công tắc "Create more" và một nút chính. Nút phóng to cạnh nút đóng.                                | Nền tối, màu tím                                  |
| ERPNext (127.0.0.1:8090)             | `erpnext-1-new-user-quick-entry`, `erpnext-2-user-form`, `erpnext-3-assign-to`                            | Không có hộp sửa người dùng: sửa ngay trên trang bản ghi. Tạo mới là hộp nhập nhanh vài trường với link "Chỉnh sửa mẫu đầy đủ" ở góc trái chân. Hộp "Giao cho" mở danh sách người ngay dưới ô tìm.                                           | Ô nhập nền xám không viền, chữ nhỏ, nút chính đen |

Ba điều mọi mẫu tốt đều có mà hộp hiện nay thiếu: biết đang làm với cái gì ngay từ đầu hộp, mỗi nhóm trường có lý do
và một câu nói rõ, chân hộp nói được trạng thái chứ không chỉ chứa nút.

## Khi nào dùng hộp, ngăn, hay sửa tại chỗ

Áp cho cả ba hướng bên dưới:

| Dùng                    | Khi                                                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sửa tại chỗ (trong tab) | Người dùng đang ở ngăn hoặc trang của chính bản ghi đó. Trường thành ô nhập ngay trong tab, `SaveBar` hiện ở đáy. Không mở hộp đè lên ngăn để sửa trường của chính bản ghi đang xem. |
| Hộp giữa màn            | Một việc ngắn từ danh sách hay từ thanh chọn nhiều dòng: tạo nhanh, sửa tới 8 trường, chọn hoặc chuyển, cấu hình một việc, xác nhận hoặc nguy hiểm. Xong là quay về đúng chỗ cũ.     |
| Ngăn bên phải (đã có)   | Xem một bản ghi và mọi thứ có tab; form dài hơn 8 trường hoặc có bảng con; việc cần nhìn danh sách phía sau trong lúc làm. Theo `drawer.md`.                                         |
| Trang riêng             | Chỉ khi cần cả màn hình (trình vẽ luồng duyệt). Không thêm trang mới cho form.                                                                                                       |

## Ba hướng

Mỗi hướng đều dựng đủ năm tình huống trong mockup: Sửa người dùng (Tạ Thị Hoa), Thêm người dùng (vào Tổ dự án), Tắt hoặc
xoá tài khoản (Mai Xuân Trường, chưa đăng nhập lần nào, đang nhận việc tự động ở Tổ bán lẻ), Chuyển Lý Thị Thảo, Mai
Xuân Trường, Cao Thị Yến từ Tổ bán lẻ sang Tổ dự án, Đổi cách nhận việc của Tổ bán lẻ (Chia tự động, Xoay vòng sang Ít
việc nhất). Toàn bộ là dữ liệu dev thật, trừ tên người được thêm mới.

### A. Hộp có danh tính

Giữ hộp giữa màn cho việc ngắn, nhưng dựng lại từ đầu tới chân. Ảnh: `A-*.png`.

- **Đầu hộp.** Hàng trên: avatar 44px của người (hay ô icon 44px của module hoặc đơn vị, hay chồng avatar khi làm với
  nhiều người), dòng nhỏ nói loại việc ("Sửa người dùng"), dưới là tên bản ghi 18px đậm. Hàng dưới, riêng: badge trạng
  thái và chip đơn vị, vai trò. Nút đóng góc phải. Viền mảnh ngăn đầu với thân.
- **Thân.** Nhóm có tiêu đề 13px đậm và một câu giải thích; giữa hai nhóm là đường kẻ mảnh. Nhóm đầu chỉ có một trường thì
  không cần tiêu đề. Hai trường ngắn liên quan đứng cùng hàng ở hộp từ 600px. Cuối thân có một dòng ghi chú nền xám khi
  hộp không chứa hết những gì người ta hay muốn đổi ("Đơn vị, vai trò và mật khẩu đổi ở hồ sơ. Mở hồ sơ").
- **Chân.** Nền trắng như thân, viền mảnh trên. Trái: trạng thái ("Chưa có thay đổi"; chấm xanh "Đã sửa Email" kèm
  "Hoàn tác"; "1 lỗi cần sửa" màu đỏ). Phải: Huỷ dạng nút chữ, rồi một nút chính ghi đúng việc ("Lưu", "Tạo tài khoản",
  "Chuyển 3 người", "Tắt tài khoản") kèm `Ctrl ↵` khi dùng chuột.
- **Lớp.** Nền phía sau tối 24% (tối 56% ở theme tối), không nhoè. Góc `--radius-xl` (khoảng 17px), bóng mềm một lớp.
  Mở: hiện dần và nhích lên 8px trong 180ms; đóng ngay.
- **Điện thoại.** Sheet từ đáy, có thanh kéo, cao tối đa gần hết màn; đầu và chân dính, thân cuộn. Chân hai hàng: dòng
  trạng thái, rồi Huỷ và nút chính chia đều.
- Được: ít thay đổi nhất với cấu trúc route hiện có (mọi `RouteDialog` giữ nguyên route), một wrapper dùng chung là đổi được
  cả họ. Mất: hộp vẫn che danh sách; form dài vẫn phải cuộn trong hộp.

### B. Ngăn tác vụ

Mọi form (tạo, sửa, chọn, cấu hình) mở ở ngăn bên phải rộng 600px như Stripe FocusView; hộp giữa màn chỉ còn cho xác
nhận và nguy hiểm. Ảnh: `B-*.png`.

- **Đầu ngăn.** Thanh mảnh có nút phóng to, tên việc, nút đóng; dưới là nhận diện lớn (avatar 56px, tên 21px, chip).
- **Thân.** Form ngang: cột trái 188px là tên trường in đậm kèm câu giải thích, cột phải là ô nhập; nhóm có nhãn chữ hoa
  nhỏ ("HỒ SƠ", "ĐĂNG NHẬP"). Trên điện thoại cột trái chồng lên trên ô.
- **Chân.** Như A, dính đáy ngăn.
- **Lớp.** Nền phía sau tối 14%, không nhoè; ngăn trượt từ phải 200ms như `RouteDrawer`.
- **Điện thoại.** Ngăn thành màn đầy đủ: thanh trên có nút quay lại và tên việc, chân dính đáy.
- Được: không bao giờ chật, danh sách phía sau vẫn thấy, cùng một kiểu với ngăn bản ghi chủ dự án đã thích. Mất: ba
  trường mà chiếm cả chiều cao màn hình trông trống; mở từ một ngăn bản ghi thì thành ngăn chồng ngăn; chuột phải đi xa
  sang mép phải cho mỗi việc nhỏ.

### C. Sửa tại chỗ

Giảm số hộp: sửa trong tab của bản ghi, chọn bằng ô tìm kiểu Ctrl+K, hộp chỉ còn cho tạo nhanh và xác nhận. Ảnh:
`C-*.png`.

- **Sửa người dùng.** "Sửa thông tin" ở menu dòng mở ngăn hồ sơ của người đó, tab Tài khoản, ô Tên đã có con trỏ. Trường
  đã sửa có chữ "Đã sửa" xanh cạnh nhãn; `SaveBar` ở đáy ngăn có trạng thái, Hoàn tác, Huỷ, Lưu.
- **Thêm người dùng.** Hộp nhập nhanh 480px: Tên, Email, Mật khẩu (nút tạo mật khẩu mạnh), Đơn vị chính; góc trái chân là
  "Mở form đầy đủ" như ERPNext.
- **Tắt hoặc xoá.** Hộp xác nhận gọn 440px: icon đỏ, câu hỏi, một đoạn hậu quả, link "Xoá vĩnh viễn thay vì tắt…"; chọn
  xoá thì phải gõ tên đăng nhập.
- **Chuyển 3 người.** Ô tìm đơn vị ở trên cùng (như Ctrl+K), dòng đầu ghi "Chuyển [3 avatar] Lý Thị Thảo, Mai Xuân
  Trường, Cao Thị Yến khỏi Tổ bán lẻ", danh sách đơn vị một dòng mỗi đơn vị kèm đường dẫn mờ, Enter là chuyển.
- **Đổi cách nhận việc.** Sửa ngay trong tab Nhận việc của đơn vị, `SaveBar` ở đáy khung đơn vị.
- **Điện thoại.** Ngăn hồ sơ và tab đơn vị đã là màn đầy đủ; ô tìm đơn vị phủ cả màn; hộp xác nhận thành sheet đáy.
- Được: ít lớp chồng nhất, giống ERPNext, sửa ở đâu thấy kết quả ở đó. Mất: đổi nhiều nhất (route "Sửa" thành mở ngăn,
  tab Nhận việc phải có chế độ sửa); người quen hộp phải tìm chỗ mới; chuyển người kiểu ô tìm không có chỗ cho hậu quả dài.

## Đã chọn: hướng A, cộng quy tắc đặt chỗ ở trên (chủ dự án, 2026-11-24)

Phiên thiết kế đề xuất A; người điều phối nghiêng về B vì chủ dự án thích ngăn; chủ dự án chọn A. Không đảo quyết
định nào trước đó: `drawer.md` (2026-11-22) đã ghi "tạo mới và form sửa vài trường vẫn là hộp thoại", A chỉ dựng lại
hộp đó.

Chọn A làm khuôn cho cả họ hộp, và dùng bảng "Khi nào dùng hộp, ngăn, hay sửa tại chỗ" để quyết từng chỗ. Lý do:

1. Chủ dự án chê hộp "đơn giản quá", không chê việc có hộp. A sửa đúng những gì thiếu (nhận diện, nhóm, hướng dẫn, chân
   có trạng thái, nền không nhoè) mà giữ nhịp làm việc nhanh từ danh sách.
2. A làm được bằng một wrapper và vài token, không đổi route, không đổi primitive shadcn. Đổi một chỗ thì khoảng 60 hộp đổi
   theo, đúng quy tắc "visual consistency is a whole-application property".
3. B đẹp với form dài nhưng phí với hộp 3 trường (`B-edit-1440.png` trống hai phần ba ngăn), và tạo ngăn chồng ngăn khi
   mở từ hồ sơ. Phần đúng của B đã có sẵn: form dài và bản ghi đã mở ở `RouteDrawer`.
4. Phần đúng của C nằm ở quy tắc đặt chỗ: đang ở ngăn của bản ghi thì sửa tại chỗ (hồ sơ người dùng đã làm vậy ở tab Tài
   khoản). Hộp "Sửa người dùng" từ menu dòng vẫn giữ, vì từ danh sách nó nhanh hơn mở cả hồ sơ.

Menu dòng "Sửa thông tin" giữ mở hộp (theo đề xuất ở điểm 4; chủ dự án chọn A mà không đổi điểm này). Muốn chuyển sang
mở hồ sơ ở tab Tài khoản thì chỉ đổi đích của mục menu, khuôn hộp không đổi.

## Quy tắc dùng chung (theo hướng A)

**Cỡ.** Bốn cỡ đặt tên, không đặt bề rộng tùy ý: `sm` 480px (xác nhận, nguy hiểm), `md` 600px (sửa, chọn, chuyển), `lg`
720px (tạo nhiều nhóm, cấu hình nhiều lựa chọn), `xl` 880px (xem lại ma trận, xem tệp). Cao tối đa màn trừ 64px; đầu và
chân cố định, chỉ thân cuộn.

**Đầu hộp.** Bắt buộc có nhận diện: avatar của người, ô icon của module hay đơn vị theo tông của nó, hay chồng avatar khi
làm với nhiều người; ô nguy hiểm dùng nền đỏ nhạt. Dòng nhỏ là loại việc, dòng lớn là tên bản ghi hoặc câu hỏi. Hàng
chip là trạng thái (badge), đơn vị, vai trò, sự kiện liên quan ("Chưa đăng nhập lần nào"). Không dùng "·" giữa các mẩu;
mỗi mẩu một chip.

**Nhóm trường.** Tiêu đề 13px đậm, một câu giải thích 12.5px màu muted, đường kẻ mảnh giữa hai nhóm. Không đóng khung
nhóm. Hai trường cùng hàng chỉ khi hộp từ 600px và hai trường cùng ngắn.

**Trường.** Nhãn 13px. Đa số bắt buộc thì ghi "không bắt buộc" chữ nhỏ màu muted sau nhãn của trường tùy chọn, không
dùng `*`. Câu hướng dẫn dưới ô, một dòng. Ô đã sửa có viền pha xanh; ô đang gõ có vòng `--ring`.

**Lỗi.** Ngay dưới ô, icon tròn và chữ đỏ, nói cách sửa hoặc ai đang giữ giá trị ("Email này đã là của Lưu Quang Huy.
Mở hồ sơ"). Lỗi của máy chủ không gắn được vào ô nào thì là một `Alert` đầu thân. Bấm lưu khi có lỗi thì con trỏ nhảy
tới ô lỗi đầu tiên. Chân hộp ghi số lỗi.

**Chân hộp.** Một nút chính, ghi đúng việc và số lượng. Huỷ là nút chữ trung tính. Trái chân là trạng thái: chưa đổi,
đã sửa trường nào (kèm Hoàn tác), số lỗi, hoặc điều sẽ xảy ra sau ("Tạo xong, hồ sơ mở ở tab Quyền để gán vai trò",
"Không hoàn tác được"). Nút chính chưa bấm được thì xám (quy tắc đã có) và câu trái chân nói vì sao. Nút trong chân ôm
chữ, rộng tối thiểu 88px. `Ctrl ↵` (`⌘ ↵` trên Mac) bấm nút chính, Esc đóng, cả hai hiện gợi ý chỉ khi dùng chuột.

**Nguy hiểm.** Có cách an toàn hơn thì đưa thành lựa chọn đầu, chọn sẵn (Tắt tài khoản trước Xoá vĩnh viễn). Liệt kê
hậu quả cụ thể của chính bản ghi này (đang nhận việc tự động ở Tổ bán lẻ), không câu chung chung. Nút đỏ ghi đúng việc.
Phải gõ tên chỉ khi không hoàn tác được và bản ghi đã có lịch sử hoặc làm với nhiều bản ghi.

**Chọn và chuyển.** Đầu hộp là những người hay thứ đang được chuyển (chồng avatar); thân liệt kê họ, đánh dấu ai bị ảnh
hưởng riêng ("Vị trí phó không đi theo"); ô chọn đích theo quy tắc picker đã có (một dòng, đường dẫn mờ); dưới là khối
xem trước từ → sang. Nút chính ghi số người.

**Cấu hình nhiều lựa chọn.** Theo quy tắc 9 "Choice dialogs stay short" của `components.md`: lưới ô lựa chọn, tùy chọn
phụ chỉ hiện khi áp dụng, câu đầy đủ của lựa chọn đang chọn ở dưới lưới.

**Lớp và chuyển động.** Nền phía sau chỉ tối, không nhoè. Không dải xám ở chân. Một bóng mềm cho hộp (ngoại lệ đã ghi
trong DESIGN.md cho lớp nổi). Mở 180ms hiện dần và nhích lên 8px; sheet điện thoại trượt lên 220ms; đóng ngay; tắt hết
khi "giảm chuyển động".

**Điện thoại (dưới 640px).** Sheet từ đáy có thanh kéo; đầu và chân dính; chân hai hàng (trạng thái, rồi hai nút chia
đều, 44px); mọi ô và nút 44px theo khối `pointer: coarse` đã có; không gợi ý phím tắt.

### Thẳng hàng (không thụt thò) (chủ dự án, 2026-11-24)

Bản nháp đầu của mockup có những chỗ lệch làm chủ dự án khó chịu. Mỗi chỗ thành một quy tắc:

| Chỗ lệch đã gặp                                                                                                   | Quy tắc                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Chữ "không bắt buộc" có khung, làm nhãn của ô đó cao hơn nhãn ô bên cạnh, nên hai ô nhập cùng hàng lệch nhau.     | "không bắt buộc" là chữ thường nhỏ trên cùng dòng nhãn, không khung, không làm nhãn cao thêm.                                                                            |
| Hai ô cùng hàng, một ô có dòng hướng dẫn (hai dòng), ô kia không, nên đáy hai cột so le.                          | Hai ô cùng hàng thì hoặc cả hai không có dòng hướng dẫn, hoặc cả hai có đúng một dòng. Hướng dẫn dài chuyển lên câu giải thích của nhóm.                                 |
| Đầu hộp: tên và chip thụt vào theo bề rộng avatar, còn thân hộp bắt đầu ở mép trái, thành hai mép trái.           | Avatar và tên nằm một hàng, căn giữa theo chiều dọc; hàng chip nằm riêng bên dưới, bắt đầu đúng mép trái của thân. Đầu, thân, chân chung một mép: 24px, điện thoại 16px. |
| Nhóm đầu ghi "Hồ sơ" rồi ngay dưới là nhãn "Tên": hai tầng tiêu đề cho một ô.                                     | Nhóm chỉ có một trường thì không có tiêu đề nhóm.                                                                                                                        |
| Lưới bốn ô lựa chọn: "Hàng chờ chung" xuống hai dòng còn ô khác một dòng.                                         | Tên lựa chọn luôn một dòng. Ở bề rộng đang có mà tên phải xuống dòng thì giảm số cột (4 thành 2), không để ô một dòng cạnh ô hai dòng.                                   |
| Khối xem trước "Tổ bán lẻ → Tổ dự án" đặt câu giải thích dài cạnh chip; ở 390px câu bị ép thành cột hẹp ba dòng.  | Chip từ → sang một hàng; câu giải thích luôn ở hàng riêng bên dưới.                                                                                                      |
| Danh sách người nhận trên điện thoại: ba nút lên, xuống, bỏ chiếm chỗ làm tên xuống dòng và chức danh bị cắt "…". | Dưới 640px các nút phụ của một dòng gom vào một nút ⋯ (44px). Tên và dòng phụ không bị cắt vì nút.                                                                       |
| Avatar chồng nhau che mất chữ viết tắt.                                                                           | Chồng avatar lấn nhau tối đa 6px ở cỡ 32px, viền 2px màu nền hộp.                                                                                                        |
| Nút Lưu xám rộng gấp đôi nút Huỷ (hộp hiện nay).                                                                  | Nút trong chân ôm chữ (tối thiểu 88px); chỉ trên điện thoại hai nút mới chia đều hàng.                                                                                   |

Cách kiểm khi build: một test trình duyệt mở mỗi hộp ở 1440, 1024, 768 và 390, đo (1) các ô nhập cùng hàng có cùng
toạ độ đỉnh (lệch tối đa 1px), (2) mép trái của hàng chip, của thân và của chân bằng nhau, (3) không tên lựa chọn nào
cao hơn một dòng, (4) không chữ nào trong dòng danh sách bị cắt. Chụp ảnh từng trạng thái (chưa đổi, đã đổi, có lỗi) với
tên dài nhất của dữ liệu dev, như danh sách "States to open" của `components.md`. Khi build, chép bảng trên vào
`.agents/rules/components.md` (quy tắc "UI defects become rules").

## Token

Thêm vào `client/theme/themes/default.css` và `compact.css`, cả hai theme:

| Token                   | Sáng                                                               | Tối                                                               | Dùng cho                           |
| ----------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------- |
| `--overlay-scrim`       | `rgb(0 0 0 / 0.24)`                                                | `rgb(0 0 0 / 0.56)`                                               | nền sau hộp giữa màn               |
| `--overlay-scrim-panel` | `rgb(0 0 0 / 0.14)`                                                | `rgb(0 0 0 / 0.44)`                                               | nền sau ngăn (thay `0.1` hiện nay) |
| `--overlay-shadow`      | `0 24px 48px -16px rgb(0 0 0 / 0.22), 0 2px 6px rgb(0 0 0 / 0.06)` | `0 24px 48px -16px rgb(0 0 0 / 0.7), 0 0 0 1px oklch(1 0 0 / 6%)` | hộp, sheet                         |
| `--overlay-radius`      | `var(--radius-xl)`                                                 | như sáng                                                          | góc hộp                            |
| `--overlay-pad`         | 24px (Compact 20px)                                                | như sáng                                                          | mép trái chung của đầu, thân, chân |
| `--overlay-enter`       | 180ms                                                              | như sáng                                                          | thời gian mở                       |

`client/styles.css` (ngoài primitive): bỏ `backdrop-filter: blur(4px)` ở overlay, dùng `--overlay-scrim`; chân hộp nền
`--popover` thay `bg-muted/30`; nút trong chân ôm chữ thay `align-self: stretch` ở màn rộng. Màu đều là token ngữ nghĩa
sẵn có (`--tone-*`, `--status-*`, `--destructive`, `--primary`).

## Kế hoạch triển khai (khi chủ dự án "làm đi")

1. **Token và lớp chung** (`default.css`, `compact.css`, `styles.css`): sáu token ở trên, bỏ nhoè, chân hộp trắng, nút
   chân ôm chữ. Gộp hai `PHONE_SHEET` thành một ở `client/lib/phone-sheet.ts` có thanh kéo. Không sửa
   `client/components/ui/`.
2. **Thành phần bọc** trong `client/components/overlay/`:
   - `OverlayHeader` (`lead`: avatar, ô icon hay chồng avatar; `eyebrow`; `title`; `meta`: chip và badge);
   - `FormSection` (tiêu đề, câu giải thích, `columns`);
   - `FieldHint` và `FieldError` dùng chung cho mọi ô;
   - `OverlayFooter` (`status`: chưa đổi, đã đổi kèm danh sách trường và `onUndo`, số lỗi, câu hệ quả; `primary`; phím
     `Ctrl ↵`);
   - `FormDialog` ráp ba thứ trên trên `RouteDialog` hoặc `Dialog` với `size`;
   - `DangerDialog` (lựa chọn an toàn, hậu quả, gõ để xác nhận) thay dần `ConfirmAction` cho việc xoá;
   - `MoveDialog` (người hoặc thứ được chuyển, picker đích, xem trước).
     `RouteOverlay` nhận `header`, `size` và `status` để route dialog dùng cùng khuôn.
3. **Thứ tự trang**: Người dùng (Sửa, Thêm, Xoá hoặc tắt, Đổi đơn vị và vai trò hàng loạt, Đặt lại mật khẩu, Mời) →
   Tổ chức (Chuyển người, Đổi cách nhận việc, Thêm và sửa đơn vị, chức danh, Thêm người) → Vai trò (tạo, thông tin, xoá,
   gán người, chọn đơn vị, các hộp ma trận) → Đánh số, Quy trình, Thông báo, Excel → hộp duyệt và phân việc → mọi
   `ConfirmAction` còn lại.
4. **Kiểm**: test trình duyệt thẳng hàng ở mục trên; test chân hộp (trạng thái đổi khi gõ, Hoàn tác, `Ctrl ↵`, Esc khi
   có thay đổi thì hỏi lại); responsive-check ở 390, 810, 1080 có cảm ứng; ảnh sáng và tối từng hộp đã đổi.
5. **Ghi lại**: thêm mục "Overlays" vào `.agents/rules/components.md` (cỡ, đầu, nhóm, chân, nguy hiểm, bảng thẳng hàng)
   và cập nhật "Application Theme Mapping" của DESIGN.md cho các token mới.
