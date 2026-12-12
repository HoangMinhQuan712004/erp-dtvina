# Làm lại sáu màn Cài đặt hệ thống (2026-12-12)

Công ty, Tổ chức, Người dùng, Vai trò, Thông báo, Nhật ký. Xuất phát từ [soat-phien-truoc.md](soat-phien-truoc.md) (chẩn đoán) và nguyên tắc "Không bám vào cái đang có" của [lam-lai-5-module.md](lam-lai-5-module.md). Ảnh trước: `storage/ui-workflow/soat-phien-truoc/truoc/` (1536). Ảnh sau: `sau/` (1536, 1280, 1024 chuột; 768 và 390 chạm; tên `<rộng>-<màn>.png` và `<rộng>-luong-*.png` cho các việc đã bấm). Mẫu: `mau/`.

## Mẫu đã thật sự xem

Sáu shot Dribbble, mở cỡ thật (đợi lưới tải, bấm vào shot):

- Team Members Table with Roles and Access Permissions (Seven Metrics): cột "Role" có dấu (i) mở khung giải thích từng vai trò bằng một câu; trạng thái chỉ có màu khi là "Invite Sent". Lấy ý: vai trò phải đọc được bằng lời, trạng thái bình thường không mang chip.
- Team management table (Dmitry Sergushkin): hàng một dòng, tên trên email dưới, cùng chỗ ở mọi hàng, chip nhóm màu. Lấy ý: email luôn ở một chỗ.
- Team Settings, Invite Members (Golo): thanh mời nằm ngay đầu danh sách; người chưa nhận lời mời tách nhóm riêng. Lấy ý: lời mời là việc đầu trang, không phải một cột.
- Audit trail (Julien Cordat-Auclair, Netguru): nhật ký là câu ("Kaiya Bergson declined the request"), giá trị cũ → mới là hai chip, giờ ở dòng phụ. Lấy ý cho hướng làm tiếp (xem "Chưa làm").
- Company profile settings, Untitled UI (Jordan Hughes): đầu trang là logo và tên to; mỗi hàng nhãn trái, ô phải, một đường kẻ giữa hai hàng, tải logo là một ô kéo thả. Lấy ý: thấy công ty "hiện ra" ngay khi nhập; nhãn và ô cùng căn giữa.
- User role management (Eugen Eşanu): ma trận hành động × vai trò, nhóm theo chủ đề, ô tick. Lấy ý: lưới là công cụ sửa; đọc thì cần câu. App đã có lưới tương tự nên giữ lưới cho "Sửa quyền".

Không nêu mẫu nào khác. Shot "Notification Settings" tải quá thời gian nên không dùng.

## Công ty

Việc người dùng làm: (1) nhập thông tin công ty lần đầu, (2) sửa địa chỉ hay logo, (3) biết nó ra sao trên bản in. Việc (3) cần thấy kết quả ngay khi gõ, nên đây là thứ đổi lớn nhất.

- Biểu mẫu dài với câu giải thích dưới nhãn: bỏ câu ("In trên mọi chứng từ"…), vì nhãn và ô đã đủ nghĩa; câu nói công dụng chuyển thành chính bản xem trước. Câu dưới nhãn trên các màn Thiết lập kế toán vẫn giữ (màn khác).
- Mô tả dưới tiêu đề trang và mô tả dưới tên nhóm: bỏ (Nguyên tắc 2).
- Nhãn và ô: căn giữa theo chiều cao (mẫu Untitled UI); cột ô thu hẹp, khỏi cách nhãn nửa màn.
- Mới: khối "Đầu trang bản in" (logo, tên, mã số thuế, địa chỉ, điện thoại, email, web) vẽ lại theo từng phím gõ; trường trống là hộp nét đứt có tên trường. Từ 960px nằm bên phải và dính khi cuộn; dưới đó nằm trên cùng.
- Cách hiện số: giữ (có chú thích riêng vì là cài đặt khó hiểu).

## Tổ chức

Việc: (1) tìm một đơn vị hay một người, (2) thêm người, đặt trưởng/phó, (3) sửa cây, (4) xử lý người chưa có đơn vị. Khối "Cần xử lý" đã đúng việc (4) nên giữ nguyên.

- Ba ô số (Thành viên, Kiêm nhiệm, Bước gửi việc): "Thành viên" đã có ở tab và tiêu đề nên bỏ; "Kiêm nhiệm" và "Bước gửi việc" chỉ hiện khi khác 0. Đơn vị có đơn vị con vẫn thấy "Người trong nhánh" và "Đơn vị con" (không có ở nơi khác).
- Cây hẹp làm tên gãy: độ rộng mặc định 272 → 336px (vẫn kéo được, nhớ lại). Tên dài vẫn xuống dòng, không cắt (quy tắc 22).
- Sơ đồ, thành viên, nhận việc, nhật ký, ngăn kéo: giữ nguyên (không thuộc chẩn đoán).

## Người dùng

Việc: (1) tìm một người, (2) mời người mới, (3) đổi vai trò hoặc đơn vị, (4) khoá tài khoản, (5) xem ai chưa có đơn vị hay chưa đăng nhập.

- Cột "Trạng thái" toàn "Đang hoạt động": ẩn mặc định (còn trong cài đặt cột và ô lọc trạng thái). Tài khoản bị khoá hiện chip đỏ ngay cạnh tên; người bình thường không mang chip. Thẻ trên điện thoại làm giống.
- Email lúc cạnh tên lúc dưới: luôn nằm dưới tên, một cột hai dòng, mọi hàng cùng dạng. Cột người hẹp lại (420 → 300px).
- "Chưa có đơn vị": từ chữ xám thành chip vàng vì là việc cần làm. "Chưa đăng nhập" đã là chip xanh (đã có).
- Chip vai trò bị cắt: cột rộng hơn (170 → 230px); chip vẫn cắt có "…" khi tên rất dài, tên đầy đủ trong tooltip (đã có).
- Mô tả dưới tiêu đề trang: bỏ.
- Nút "Lời mời", "Mời", "Người dùng mới": giữ (ba việc khác nhau).

## Vai trò

Việc: (1) biết vai trò này làm được gì, (2) sửa quyền, (3) gán người, (4) tạo vai trò.

- Đầu tab Quyền: khối "Người giữ vai trò này làm được": mỗi phân hệ một dòng; trong đó mỗi mức một dòng có biểu tượng và màu riêng (Toàn quyền xanh lá, Có rủi ro cam, Nhập liệu xanh dương, Chỉ xem xám) kèm tên các mô-đun. Đọc xong không cần nút "Chú giải".
- Nút "Chú giải": chỉ còn khi ở dạng lưới hoặc đang sửa (ký hiệu ô cần chú giải); ở Tổng quan đã có chữ nên ẩn.
- Thẻ Tổng quan theo mô-đun, lưới, "Sửa quyền", "Rủi ro", "Đã cấp": giữ; khối câu chỉ ẩn khi đang sửa, đang tìm hoặc bật "Rủi ro".
- Người nhận, Nhật ký, danh sách vai trò: giữ.

## Thông báo

Việc: (1) tắt bớt loại gây phiền, (2) bật email cho loại quan trọng, (3) xem một loại gửi cho ai.

- Dòng có tên + 1 đến 2 câu mô tả + "Gửi cho: …": còn tên + một chip "người nhận" (biểu tượng người). Câu mô tả khi nào gửi chuyển vào tooltip của chip (và vẫn đầy đủ trong ngăn mở từ tên).
- Mô tả dưới tiêu đề trang: bỏ.
- Ma trận loại × kênh, công tắc, Hoàn tác, các tab Kênh gửi và Lịch sử gửi: giữ.

## Nhật ký

Việc: (1) ai đã đổi cái này, (2) có gì bất thường (xoá, đổi quyền, đăng nhập thất bại), (3) xem lại việc của một người.

- Mặc định "Thay đổi": máy chủ nhận `hideRoutine=true`, bỏ đăng nhập, đăng xuất và in thành công; đăng nhập thất bại vẫn hiện. "Tất cả" trả đủ. Có tìm, có lọc, hay có link đối tượng thì tự hiện đủ (khỏi tìm mà không thấy). Nút này là phân đoạn đầu thanh công cụ.
- Cột "Kết quả" toàn "Thành công": ẩn mặc định; thất bại hiện nhãn đỏ cạnh tên thao tác.
- Cột IP bị cắt ("127.0"): ẩn mặc định (IP đã có trong ngăn chi tiết; cột còn trong cài đặt cột, rộng đủ).
- Mô tả dưới tiêu đề trang: bỏ.
- Hàng thành câu ("Super Admin xoá mẫu in Mẫu thử vòng 2"): chưa làm (xem dưới).

## Vòng bổ sung 2026-12-12 (điều phối soát ảnh 1536)

- Nhật ký là câu: cột "Việc đã làm" = biểu tượng thao tác + "Super Admin xoá mẫu in **Mẫu thử vòng 2**" (người và đối tượng đậm), dòng phụ là loại và nơi ("Mẫu in › Cài đặt hệ thống"), thất bại có nhãn đỏ; giờ nằm cuối bên phải. Giữ DataTable (không đổi sang danh sách) vì lọc, cài đặt cột, kéo rộng cột, xuất Excel, sắp xếp theo giờ và mở chi tiết đều dựa trên nó; các cột cũ (Người, Đơn vị, Module, Thao tác, Đối tượng, Kết quả, IP) ẩn mặc định và bật lại trong cài đặt cột. Cột câu giãn nên bảng lấp đủ chiều ngang.
- Mã thô không còn: `readableObjectLabel` (audit/labels.ts) dựng nhãn đối tượng ở một chỗ cho mọi dòng: khoá loại chứng từ thành tên loại ("Đối trừ tự động"), mẫu số `DTTD-{#####}` thành số mẫu "DTTD-00001", tên file xuất `purchaseInvoice-2026….xlsx` thành tên loại, và "mã loại thông báo › kênh" thành tên kênh ("Hộp thư"). Quét bằng `storage/ui-workflow/soat-phien-truoc/quet-nhan.mjs`.
- Vai trò, Tổng quan: chỉ một khối "Người giữ vai trò này làm được" (`RoleCan`), tên mô-đun bấm mở ngăn chi tiết. Các thẻ Tổng quan chi tiết (chấm, 3/32) và chú thích chỉ hiện khi bấm "Sửa quyền", đổi sang Lưới, tìm kiếm hoặc lọc rủi ro.
- Test `permissions-page` sửa bằng cách tìm đúng nút lưu (tên truy cập thật là "Save" + phím tắt), không nới điều được kiểm. Test `org-overview` đổi theo dải số mới (không số 0, không số thành viên).
- Chế độ tối: đã chụp Nhật ký và Vai trò ở 1536, đọc được, thẻ và đường kẻ không mất.

## Câu nói rõ và gộp dòng (2026-12-12, vòng 3)

- Câu đọc từ trước/sau mà dòng đã lưu (`audit/sentence.ts`, `describeEvent`), không cần nơi ghi tự viết: "bật Hộp thư của “Có việc duyệt mới”", "không cho nhập số tay ở Đối trừ tự động", "đặt số kế tiếp của … từ 13 thành 14", "đặt X làm mẫu in mặc định", "tải lên mẫu in X cho Hoá đơn bán hàng", "đổi quyền của vai trò Thủ kho: Hoá đơn mua: thêm Xem; …", "giao/gỡ vai trò A cho/khỏi B", "đổi Địa chỉ của công ty từ … thành …", "bật/tắt “…” ở Accounts Settings". Tên loại thông báo lấy từ danh sách loại thông báo, chỉ đọc khi trang có dòng bật/tắt kênh; người xem không có quyền đọc thì câu hiện mã. Dòng sửa mà chưa có câu riêng được thêm "(đổi: A, B)"; dòng không có dữ liệu trước/sau giữ động từ chung kèm tên đối tượng.
- Gộp: các dòng liền nhau cùng người, cùng câu, cùng đối tượng, mỗi dòng cách dòng trước không quá 5 phút thành một dòng "… (8 lần)" với nút "Xem từng lần" (bấm để mở, "Thu gọn" để gập). Gộp chỉ làm trên trang đã tải (`audit/grouping.ts`): con trỏ phân trang, tổng số và xuất Excel vẫn đếm và xuất từng dòng như cũ, nên không hỏng; đổi lại một trang có thể ít dòng hơn cỡ trang. Không gộp khi đang sắp theo cột khác thời gian. Điện thoại: thẻ cũng có nút này.
- Chưa có câu riêng: "giao việc" (dòng chỉ lưu mã người nhận, tên chỉ có ở trang chi tiết) và "bị từ chối quyền" (không có đối tượng). Mẫu in mặc định chưa nói "của loại nào" vì dòng không lưu loại; muốn có thì phải ghi thêm `target` ở phía in ấn (phiên khác đang sửa phần đó).

## Chưa làm, nói thẳng

- Khối Vai trò chưa so với mô tả chữ của vai trò: mô tả là chữ tự do, chưa có dữ liệu có cấu trúc để so. Cần chủ quyết định có thêm danh sách quyền kỳ vọng cho mỗi vai trò hay không.
- Chip vai trò ở Người dùng vẫn cắt "…" với tên rất dài (ví dụ "Thử: chỉ xem báo cáo kế toán") ở 1536: bảng cấp cột Vai trò khoảng 167px bất kể `minWidth`; thử bọc `min-w` làm chip đè sang cột bên, thử `wrap` làm "+1" rớt dòng, nên để cắt (tên đầy đủ trong tooltip). Muốn đủ tên thì phải sửa cách DataTable chia bề rộng cột không-wrap.
- Nhãn đã ghi trong cơ sở dữ liệu giữ nguyên; chỉ cách hiển thị đổi. Bản ghi mới của notification vẫn lưu mã loại trong `objectLabel`, client dịch lúc hiển thị.
- Màn Vai trò mở lần đầu 3,5 giây trên dev chưa đo lại trên staging.
- Các tab và ngăn kéo con (Thành viên, Nhận việc, Kênh gửi, Lịch sử gửi, Thời hạn lưu, hộp thoại mời…) chỉ mở một số cái để kiểm, không soát hết.

## Đối chiếu quy tắc

- "Không dùng ·": không thêm chỗ nào; các dòng mới (tooltip chip người nhận, nhãn mức quyền) không ngăn chữ bằng dấu chấm giữa.
- Thẻ không viền một phía: các khối mới (xem trước, khối mức quyền) viền đủ bốn phía.
- Không nút viên thuốc: phân đoạn "Thay đổi / Tất cả" dùng `SegmentedFilter` vuông góc; chip người nhận và mức quyền góc 6px (`rounded-sm`, ToneChip).
- Đường kẻ dọc mảnh giữa cột, ô căn giữa chiều cao: bảng Người dùng và Nhật ký vẫn là DataTable; không đổi.
- Mỗi trạng thái một màu tươi: chip "Đã khoá" đỏ (đã có `UserStateBadge`), "Chưa có đơn vị" vàng (tone warning), mức quyền bốn màu, thất bại đỏ.
- Chữ ít, biểu tượng và màu: bỏ năm đoạn mô tả, bỏ hai cột chữ lặp, thêm biểu tượng cho người nhận, mức quyền, dòng liên hệ của xem trước.
- Máy tính bảng và điện thoại hạng nhất: kiểm bằng chạm ở 768 và 390; xem trước công ty và khối mức quyền xếp một cột; không có lỗi console, không có HTTP ≥ 400.
- Giữ mọi tính năng: cột ẩn mặc định vẫn có trong cài đặt cột (Trạng thái, Kết quả, IP); Chú giải còn ở lưới; lọc, xuất Excel, kéo rộng cột không động.
- Cỡ chữ theo thang 12/13/14/15/16; màu chỉ qua token (`tone-*`, `muted-foreground`).
- i18n: mọi chữ mới ở `client/locales/soat-lam/` (vi-VN, en-US, zh-CN).
