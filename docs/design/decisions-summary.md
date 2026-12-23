# Những gì đã quyết khi build phần nền

Bản tóm tắt để chủ dự án đọc một lần, viết ngày 2026-11-21 khi phần nền gần xong và cập nhật ở giai đoạn 13 cùng ngày
khi phần nền xong; ngày 2026-11-23 sửa cho khớp code và thêm mục [Làm thêm ngày 2026-11-22](#làm-thêm-ngày-2026-11-22).
Nó gom các quyết định đáng xem từ
[build-decisions.md](build-decisions.md) (nhật ký chi tiết, khoảng 275 KB), [build-plan.md](build-plan.md), các tài liệu
thiết kế trong thư mục này, `.agents/rules/` và các ghi chú giao diện trong `storage/ui-workflow/`. Muốn biết lý do đầy
đủ hay số đo chi tiết của một mục thì mở đúng chỗ được dẫn. Hai nhãn dùng xuyên suốt: **Tự chốt** là chỗ agent quyết
một điều anh/chị để ngỏ; **Khác thiết kế** là chỗ bản build đi khác tài liệu thiết kế đã duyệt.

## Đã build gì

Phần nền của một ERP trên NocoBase 3: log kỹ thuật, nhật ký hệ thống, bảng dữ liệu dùng chung, tổ chức, khung chứng từ
với phân quyền và phạm vi dữ liệu, lọc và tìm kiếm, đánh số, quy trình, bộ duyệt, phân việc, khuôn trang chi tiết và
nhập xuất Excel. Chưa có loại chứng từ thật nào (anh/chị dặn để sau), nên mọi phần chạy trên chứng từ được thử bằng các
loại giả A, B, C, D và danh mục X chỉ có trong `tests/`.

- Giai đoạn 0, bốn việc chạy thử của logging: xong.
- Giai đoạn 1, log kỹ thuật trong app: xong; cảnh báo SigNoz chưa nạp vào một SigNoz thật.
- Giai đoạn 2, nền tảng (gỡ plugin, tắt tự đăng ký, API key, Postgres, manifest): xong.
- Giai đoạn 3, nhật ký hệ thống: xong.
- Giai đoạn 4, bảng danh sách và màu trạng thái: xong.
- Giai đoạn 5, tổ chức: xong, sau đó làm lại giao diện.
- Giai đoạn 6, khung chứng từ, phân quyền, phạm vi dữ liệu: xong.
- Giai đoạn 6+ (6f tới 6l), sửa bảng, lọc nâng cao, tìm trong danh sách, nhật ký bản 2, tìm kiếm chung: xong.
- Giai đoạn 7, đánh số chứng từ: xong.
- Giai đoạn 8, quy trình chứng từ: xong.
- Giai đoạn 9, bộ duyệt: xong.
- Giai đoạn 10, phân việc: xong; chưa làm tách theo số lượng và báo cáo khối lượng việc.
- Giai đoạn 11, khuôn trang chi tiết: xong; chưa trang thật nào dùng.
- Giai đoạn 12, nhập và xuất Excel: xong; xuất lớn không còn làm nghẽn request khác. Trên Postgres: nhập 5.000 dòng
  danh mục 29 giây, 5.000 chứng từ có dòng hàng 59 giây, xuất 100.000 dòng 16 giây (mục 3 bên dưới).
- Giai đoạn 13, khép lại: xong (kiểm theo phạm vi, sửa test đỏ, cập nhật trạng thái các tài liệu thiết kế).
- Ngoài kế hoạch, theo lệnh anh/chị trong ngày: Cài đặt hệ thống có sidebar tầng 2, làm lại Người dùng, Phân quyền,
  Tổ chức sau một đợt rà soát UX, ngôn ngữ hình ảnh mới cho mọi trang (đợt A1, A2), khung app cho máy tính bảng, bỏ nút
  hình viên thuốc.
- Ngoài kế hoạch, ngày 2026-11-22: plugin Redis, cài đặt thông báo, ngăn bên phải co giãn, lọc dạng chip và các việc khác
  ở mục [Làm thêm ngày 2026-11-22](#làm-thêm-ngày-2026-11-22).

## Log kỹ thuật và nhật ký hệ thống

Log kỹ thuật dùng SDK Logfire bản 0.24.0 gửi về một bộ thu OpenTelemetry cạnh app, không gửi gì lên Logfire; SigNoz không
bật trên máy dev theo lời anh/chị. Thiết kế ở [logging.md](logging.md), kết quả chạy thử ở mục "Đã thử" của nó.

- SDK bật mặc định vì chỉ thêm khoảng 1 ms p95 khi chạy tuần tự và 6 ms khi 10 yêu cầu cùng lúc. `pnpm dev` không nạp
  SDK để khỏi sửa lệnh dev của template; Docker và PM2 thì có. Chỗ ghi: [build-decisions.md](build-decisions.md) giai
  đoạn 1.
- Một mã cho mọi nơi: mã trace làm `requestId`, nên dòng log, header `x-request-id`, thân lỗi, "Mã lỗi" trên toast và
  dòng nhật ký cùng một mã. Để làm được phải sửa `server/app.ts` của template (có chú thích).
- **Khác thiết kế:** email cảnh báo không có dòng "3 mã yêu cầu gần nhất" vì SigNoz không làm được; thay bằng liên kết
  mở các trace liên quan.
- **Tự chốt:** yêu cầu quá 1 giây ghi mức cảnh báo, trừ các đường dẫn xuất, nhập, tải tệp, realtime. Lỗi trình duyệt
  gửi về `POST /api/clientErrors`, bắt buộc đăng nhập, 16 KB, 30 lần mỗi phút, không bao giờ kèm chữ người dùng gõ.
- Thiếu một nhãn bản cài (`ERP_CUSTOMER`, `ERP_PROJECT`…) thì `docker compose` dừng; chạy bộ thu ngoài compose thì không
  có lớp chặn này.

Nhật ký hệ thống là bảng `auditEvents` không ai sửa hay xoá được dòng nào, ghi bằng đúng một câu INSERT trong
transaction của thao tác. Thiết kế ở [audit.md](audit.md), quy tắc cho agent ở
[.agents/rules/audit.md](../../.agents/rules/audit.md).

- **Khác thiết kế (đáng xem nhất phần này):** đăng nhập, đăng xuất, mật khẩu, tạo sửa người dùng qua API gốc của plugin
  và API key do plugin trả lời, app không chen vào transaction của plugin được. Các dòng đó đi qua hộp chờ
  `auditOutbox`: trước khi plugin chạy app ghi một dòng chờ, plugin trả lời xong thì ghi dòng thật và xoá dòng chờ trong
  một transaction; ghi lỗi thì việc quét mỗi phút chuyển dòng chờ vào nhật ký. Không ghi được dòng chờ thì thao tác quản
  trị và đổi mật khẩu bị từ chối 503 trước khi plugin chạy (mục 1 của "Cần anh/chị xem lại"). Các đường quản trị của
  app (phân quyền, tổ chức, đánh số, quy trình, xoá người dùng) thì ghi cùng transaction.
- Không chia bảng theo tháng: Collection Builder không có DDL chia bảng, và index đủ nhanh trên 1 triệu dòng.
- **Tự chốt:** IP chỉ đọc `X-Forwarded-For` khi kết nối đến từ proxy trong `TRUSTED_PROXIES`. Bản chạy thật sau Nginx
  phải khai biến này, nếu không mọi dòng mang IP của Nginx. User-Agent tách bằng bộ tách tự viết, giữ chuỗi gốc.
- Mọi phản hồi 403 dưới `/api` tự sinh một dòng "Bị từ chối"; chứng từ ngoài phạm vi trả 404 và chỉ ghi dòng khi bản ghi
  có thật.
- Thời hạn giữ: xoá theo lô 1.000 dòng, nghỉ 50 ms giữa các lô, mỗi lần xoá ghi lại một dòng. Bảng chưa có dòng thời
  hạn của một nhóm thì nhóm đó là lâu dài.
- Bản 2 (6j, 6k) thêm phân hệ, module, tài khoản, đơn vị của người làm chụp lúc ghi, tìm không dấu và sắp mọi cột bằng
  con trỏ. **Tự chốt:** thêm cột `apiKeyId`, `apiKeyName`; đọc tên key là lần đọc duy nhất khi ghi (cache 5 phút).
  Migration bản 2 chạy không bọc transaction để không khoá bảng lớn; điền lại 1 triệu dòng mất khoảng 7 phút, nên nâng
  cấp một bản cài có nhật ký lớn nên chạy ngoài giờ.
- **Khác thiết kế:** cột Thiết bị sắp theo loại thiết bị rồi thời gian, bỏ trình duyệt khỏi khoá sắp.
- Dòng ghi khi tiến trình chưa nạp ảnh chụp tổ chức thì không có đơn vị (thực tế ảnh chụp nạp ở lần kiểm quyền đầu).
- Ô chọn người và đơn vị trong bộ lọc nhật ký có lookup riêng (`/api/audit/options/people` và `/units`), chỉ cần quyền
  xem Nhật ký. Tìm không dấu, trả id và tên, có cả người đã tắt và đơn vị đã lưu trữ vì dòng nhật ký của họ vẫn còn
  (giai đoạn 13).
- Còn thiếu, đã ghi lại: endpoint liệt kê mã thao tác, mã `authorization.*` mất tên thao tác thật, nhãn đối tượng của
  thời hạn lưu ghi bằng tiếng Anh.

## Nền tảng

Postgres khi chạy thật, SQLite trên máy dev. Quyết định ban đầu là một máy chủ; từ 2026-11-22 việc nền, queue, realtime
và khoá chạy trên Redis bằng plugin của app, phiên đăng nhập nằm trong database, nên đã chạy thử được hai tiến trình
(mục [Làm thêm ngày 2026-11-22](#làm-thêm-ngày-2026-11-22)). Cache trong bộ nhớ và bộ đếm lần gọi vẫn tính theo từng tiến
trình. Thiết kế ở [platform.md](platform.md).

- Gỡ plugin luật chia sẻ và quyền mặc định, xoá kèm trang "Phạm vi mặc định" của template. Các file đó chỉ còn trong
  bản sao lưu `/root/jobs/backups/erp2-baseline-20261121.tar.gz`.
- Tắt tự đăng ký; trang đăng nhập tự ẩn liên kết đăng ký.
- **Tự chốt:** chỉ người có quyền không giới hạn (vai trò gốc) tạo và sửa API key; người khác vẫn xem và xoá key của
  mình. Khi có module quản lý key thì đổi thành một quyền riêng. Gọi lấy phiên bằng `x-api-key` bị 403.
- `@nocobase/db-postgres` chuyển sang `dependencies` ở giai đoạn 3 (giai đoạn 2 ghi nhầm là đã có sẵn).
- Manifest để thêm app vào màn hình chính, tên tạm "ERP" cho tới khi có tên sản phẩm.
- **Khác thiết kế:** platform.md định dùng phần tham số có phiên bản của bộ máy vòng đời; bản build tự làm bảng
  `processParameterVersions` (xem mục Quy trình).

## Bảng dữ liệu và màu trạng thái

`DataTable` là bảng dùng chung cho mọi trang, lưu cấu hình cột theo từng người và bảng; mọi cột dữ liệu sắp xếp được.
Thiết kế ở [table.md](table.md), quy tắc ở [.agents/rules/components.md](../../.agents/rules/components.md).

- Cấu hình cột (thứ tự, độ rộng, ẩn, dính) lưu ở `userTableSettings`, chỉ phần khác với code, không ghi nhật ký vì là sở
  thích cá nhân. Không có khoá ngoại sang bảng người dùng của plugin, nên người bị xoá để lại vài dòng vô hại.
- Kéo một cột chỉ đổi cột đó; bảng rộng bằng tổng các cột, thừa thì cuộn ngang. Sắp xếp bằng bấm tên cột qua ba trạng
  thái; menu ▾ cạnh tên cột đã làm rồi bỏ theo lời anh/chị trong cùng ngày.
- Để mọi cột sắp được, app tự làm đường sắp khi API của plugin chỉ sắp theo tên: `GET /api/erp/users` để database lọc,
  sắp, chia trang, không giới hạn số người. Bản đầu gom vào bộ nhớ với trần 5.000 người, anh/chị hỏi lại nên đã bỏ.
  Truy vấn này đọc thẳng bảng của plugin; đổi tên cột ở plugin thì `tests/server/users-sorting.test.ts` hỏng.
- Ngoại lệ có chủ đích của luật "cột nào cũng sắp được": cột thao tác của ma trận quyền (tiêu đề là nút bật cả cột),
  danh sách mẫu đánh số (thứ tự là thứ tự hệ thống xét), bảng Thời hạn lưu (là form).
- **Khác thiết kế:** table.md nói khi chọn nhiều dòng thì nút chính của trang đổi thành menu Thao tác; bản build đặt menu
  trong hàng tiêu đề bảng vì `DataTable` không nắm phần đầu trang.
- Kéo đổi thứ tự viết bằng sự kiện con trỏ thường, không dùng dnd-kit, vì `DndContext` chèn vùng `role=status` lẫn với
  thông báo "Đang tải".
- Chín trạng thái chứng từ mỗi cái một màu tươi riêng, chữ trên nền đạt từ 6:1 ở cả hai theme (thấp nhất 6,08 và 6,42),
  không màu nào trùng `--primary`. Test đọc thẳng file theme.
- Chưa làm: hàng tiêu đề dính khi cuộn dọc cả trang (cần đổi bố cục mọi trang).

## Tổ chức

Cây đơn vị với trưởng, phó, thành viên; vai trò gán được cho đơn vị (gồm mọi cấp dưới), cho mọi trưởng, cho mọi phó.
Thiết kế ở [organization.md](organization.md), quy tắc ở
[.agents/rules/organization.md](../../.agents/rules/organization.md).

- Cả cây giữ trong bộ nhớ theo số phiên bản; mỗi request kiểm quyền tốn thêm một câu `SELECT version`. Đổi lại không cần
  cơ chế xoá cache giữa các tiến trình.
- "Mỗi người tối đa một đơn vị chính" do service giữ, không có ràng buộc database. Đơn vị đầu tiên tự thành chính; bỏ
  đơn vị chính thì đơn vị còn lại đầu tiên lên thay.
- Bỏ thành viên là xoá dòng; lịch sử ai thuộc đâu nằm trong nhật ký. Mã đơn vị không đổi được.
- **Tự chốt:** trưởng hoặc phó không phải thành viên thì không nhận vai trò gán cho đơn vị, chỉ nhận qua "mọi trưởng" hay
  "mọi phó", nhưng vẫn tính vào phạm vi "Cùng đơn vị".
- **Tự chốt:** ô chọn người của trang Tổ chức chỉ cần quyền "Tổ chức: sửa", không cần quyền xem Người dùng; nó chỉ trả tên
  và email của người đang bật.
- Tab Vai trò của đơn vị cần "Người dùng: gán vai trò" cùng quyền xem Tổ chức, đúng organization.md. Từ giai đoạn 13 tab
  đọc và gán qua route của app (`/api/erp/permissions/units/:unitId/roles`), không còn dùng route của plugin cần quyền
  Vai trò. Vai trò toàn quyền không gán được cho đơn vị; mỗi lần gán hay gỡ ghi một dòng vết phân quyền.
- Mã đơn vị và mã vai trò dùng chung một quy tắc (chữ không dấu, số, `.`, `-`, `_`, tối đa 64, không trùng kể cả khác
  hoa thường). Cho phép chữ hoa vì dữ liệu dev đang dùng "KT".
- Sau rà soát UX: trưởng không được đồng thời là phó của chính đơn vị; mỗi chỗ làm có chức danh; chuyển đơn vị trước,
  sau hoặc vào trong một đơn vị khác.
- Xoá: đơn vị chưa từng dùng thì xoá hẳn, cả nhánh chưa dùng xoá cả nhánh; đã dùng (có con, từng có người, được gán vai
  trò, có chứng từ, đã cấp số) thì chỉ lưu trữ. Trên giao diện "Tắt" đổi thành "Lưu trữ" và "Khôi phục".
- **Khác thiết kế:** mục "Không làm" của đợt sửa server ghi "không thêm cột `tone`", nhưng sau đó cả đơn vị
  (`202611212000_org_unit_tone`) lẫn vai trò (`202611212100_role_profile_tone`) đều có cột màu theo
  [visual-language.md](visual-language.md). Bản sau là bản đang chạy.

## Khung chứng từ, phân quyền và phạm vi dữ liệu

Lập trình viên khai mỗi loại chứng từ hay danh mục bằng `defineDocumentType`; mọi loại dùng chung route
`/api/documents/:type/records` và một dịch vụ chứng từ, không viết route CRUD riêng. Thiết kế ở
[permissions.md](permissions.md) và [data-scope.md](data-scope.md), quy tắc ở
[.agents/rules/documents.md](../../.agents/rules/documents.md).

- **Khác thiết kế:** năm cột danh sách phạm vi trên mỗi bảng chứng từ là chuỗi `|id1|id2|`, không phải JSON như kế hoạch.
  Plugin phân quyền không nhận toán tử JSON trong phạm vi bản ghi (thử thì lỗi 500), còn "chứa `|X|`" chạy được trên mọi
  database. Hệ quả: `LIKE` không phân biệt hoa thường trên SQLite, nên mã đơn vị chỉ khác hoa thường bị chặn.
- **Khác thiết kế:** tách cột `approverUsers` khỏi `viewerUsers`, vì người duyệt thấy đủ nhóm thông tin trên đúng chứng
  từ đó còn người được giao việc thì không.
- Phạm vi xem = phạm vi của vai trò HOẶC nguồn tự động (người duyệt, người được giao, đơn vị đang giữ việc). Sửa, xoá,
  huỷ, đổi người phụ trách chỉ theo vai trò. Thấy mà không được làm thì 403, không thấy thì 404 như không tồn tại.
- Chặn vòng giữa các loại bằng thứ tự đăng ký: một loại chỉ lấy nguồn là loại đã đăng ký trước nó. Độ sâu tối đa 12.
- Đơn vị của chứng từ mới mặc định là đơn vị chính của người tạo; chọn đơn vị khác thì phải là thành viên đơn vị đó.
- Tổng số của danh sách có trần 1.000 ("1.000+") vì đếm hết với phạm vi rộng mất tới 200 ms.
- Migration của mỗi bảng chứng từ trên Postgres bắt buộc có index GIN trigram cho năm cột phạm vi; thiếu thì phạm vi hẹp
  vượt ngân sách 50 ms.
- Một vai trò là một Permission Set của plugin; mô tả và màu nằm ở bảng `erpRoleProfiles`. Lưu vai trò cùng lúc thì
  người sau nhận 409 và được tải lại.
- Trang Phân quyền (`/settings/permissions`) thay trang Roles của template, gồm Vai trò, So sánh vai trò, Người dùng,
  Nhật ký đổi quyền. Dòng nhật ký gán cho một người nằm trên người đó và được nối sang vai trò (`auditLinks`).
- Giới hạn còn ghi lại: người chỉ có quyền xem nhật ký đổi quyền mà không có quyền xem vai trò thì không vào được trang,
  vì một route chỉ có một `authz`; so sánh vai trò chưa so phần Quản trị.
- Sửa kèm một lỗi của giai đoạn 3: bộ che nhóm thông tin của nhật ký trước đó che với cả người có quyền.

## Lọc và tìm kiếm

Lọc nâng cao, tìm không dấu trong danh sách và tìm kiếm chung Ctrl+K đều chạy qua đúng đường đọc danh sách của dịch vụ
chứng từ, nên phạm vi dữ liệu và nhóm ẩn áp như nhau. Thiết kế ở [table.md](table.md) và [sidebar.md](sidebar.md).

- **Tự chốt:** server không biết cột nào hiện ở danh sách, nên loại chứng từ tự đánh `filterable`; trường không khai báo
  bị 400 `FIELD_NOT_FILTERABLE`. Sắp xếp không bị giới hạn bởi `filterable`.
- **Tự chốt:** server hiểu ký hiệu `@me` (người gọi), để link, Xuất Excel và cách xem đã lưu sau này cùng một nghĩa. Biết
  trường nào giữ mã người hay đơn vị bằng khai báo `ref`, không đoán theo tên.
- "Gồm cả đơn vị cấp dưới" mở rộng bằng cây trong bộ nhớ và lấy cả đơn vị đã lưu trữ, vì chứng từ cũ có thể thuộc đơn
  vị đó. Điều kiện trên dòng hàng thành `EXISTS`; hai điều kiện dòng không bắt cùng một dòng.
- **Tự chốt:** cột tìm kiếm luôn gồm số chứng từ và số tham chiếu (người ta hay dán số của đối tác). Trường chỉ tìm được
  khi là chữ, không phải mã, không thuộc nhóm thông tin.
- **Tự chốt:** không áp giới hạn "từ 3 ký tự" khi tìm, vì vẫn trong ngân sách ở 100.000 bản ghi và cần tìm được số ngắn
  như "12". Từ hiếm dưới 3 ký tự quét cả bảng (42 ms), sẽ chậm dần khi dữ liệu lớn.
- Ngày tính theo múi giờ của trình duyệt vì app chưa có cài đặt múi giờ; tuần bắt đầu thứ Hai; kỳ có tên lưu trên URL bằng
  tên (`last30days`) nên mở link hôm sau vẫn đúng 30 ngày.
- **Tự chốt:** tìm kiếm chung cho mỗi loại tối đa 500 ms (trên Postgres có `statement_timeout` để truy vấn dừng thật);
  quá giờ thì loại đó báo chưa tải xong. Các loại chạy song song nên khi số loại thật vượt khoảng 10 phải đo lại.
- **Tự chốt:** người không có vai trò xem một loại nhưng có nguồn xem tự động vẫn tìm thấy chứng từ đó, vì danh sách cũng
  cho họ xem.
- Endpoint gợi ý người và đơn vị riêng cho từng loại (`…/options/:field`) để người xem thường không cần quyền Người dùng
  hay Tổ chức; chỉ trả mã và tên, không email.
- Tìm người trong ô lọc chứng từ không phân biệt dấu và hoa thường, như Người dùng, Phân quyền, Tổ chức và bộ duyệt: giai
  đoạn 13 chuyển endpoint gợi ý của chứng từ sang chỉ mục người trong bộ nhớ của app (`server/users/directory.ts`).
  Trước đó nó đi qua bộ tìm `LIKE` của plugin Users nên phân biệt dấu (giới hạn ghi ở 6i).
- Trên SQLite, gõ `%` hoặc `_` khi trang Người dùng đang sắp theo cột khác Tên thì hai ký tự đó là ký tự đại diện; Postgres
  không bị.

## Đánh số chứng từ

Số chứng từ cấp trong transaction lưu bằng một câu `INSERT … ON CONFLICT … DO UPDATE … RETURNING`, nên 50 lần lưu song
song ra đúng 0001 tới 0050 và lưu lỗi thì bộ đếm lùi theo. Thiết kế ở [numbering.md](numbering.md), quy tắc ở
[.agents/rules/numbering.md](../../.agents/rules/numbering.md).

- **Tự chốt:** múi giờ nghiệp vụ là hằng số `Asia/Ho_Chi_Minh`, nên 23 giờ 30 ngày 31/12 giờ Việt Nam vẫn thuộc năm cũ dù
  server chạy UTC. Lưu ý: bộ lọc ngày dùng giờ trình duyệt, hai chỗ chỉ khớp khi người dùng ở Việt Nam.
- Mẫu mặc định `<KEY>-{YYYY}-{#####}` cho chứng từ, `<KEY>{#####}` cho danh mục, tạo lười khi loại cần số lần đầu.
- **Tự chốt:** hai mẫu cùng loại bị chặn khi phần chữ cố định đầu của mẫu này là đầu của mẫu kia, chặt hơn cần thiết
  nhưng chắc chắn không ra trùng số.
- Đặt lại theo kỳ thì mẫu phải hiện kỳ đó; mẫu đã cấp số khoá chữ mẫu và cách đặt lại, không xoá được, chỉ ngừng dùng.
- Mẫu mặc định luôn cuối, không điều kiện, không xoá; mẫu khác phải có điều kiện (`eq`, `ne`, `in`, tối đa 10).
- **Tự chốt:** nhập số tay mặc định cho phép với danh mục, không cho với chứng từ; quản trị bật tắt từng loại.
- `{DV}` là mã đơn vị (không đổi), không phải tên.
- Cache mẫu 30 giây mỗi tiến trình; cache cũ không thể sinh trùng số vì bộ đếm và ràng buộc không trùng ở database là chốt
  cuối, nhưng đổi điều kiện ở tiến trình khác có thể chậm 30 giây mới có hiệu lực.
- Câu lệnh trong transaction đi thẳng knex với tên bảng vật lý, vì query builder đọc metadata thêm 7 câu.
- Trang Cài đặt › Đánh số chứng từ không dùng `useSubmission`: route riêng, lưu lặp cùng giá trị cho cùng kết quả.

## Quy trình chứng từ

Mỗi loại và mỗi phiên bản quy trình là một lifecycle của `@nocobase/lifecycle`: phần duyệt chung (Nháp, Đang duyệt, Bị
trả lại, Đã duyệt, Đã huỷ) cho mọi loại, phần thực hiện (Đang thực hiện, Tạm dừng, Hoàn tất, Đã đóng) khi loại khai. Thiết
kế ở [process.md](process.md), quy tắc ở [.agents/rules/process.md](../../.agents/rules/process.md).

- Bước tự động ghi người làm là "Hệ thống" kèm chứng từ gây ra, nên lịch sử của B cũng thấy việc nó làm A đổi bước.
- Lập B từ A khoá dòng của A rồi tính số còn lại trừ mọi chứng từ chưa huỷ kể cả nháp; hai người cùng lập thì người sau
  bị 400 `QUANTITY_EXCEEDED`. Cho phép vượt là tham số phần trăm, đọc theo phiên bản tham số của chính A.
- Tiến độ lưu thành cột trên chứng từ (`progress<Phần>`), lọc và sắp được, cập nhật khi chứng từ dưới đổi nhóm.
- Phần theo số lượng mà chứng từ nguồn không có gì để đo (không dòng, hoặc mọi dòng số lượng 0) thì đủ khi có một B được
  tính, như phần theo số chứng từ: tiến độ 100% và A tự Hoàn tất, đúng process.md "Hoàn tất: mọi phần việc đã đủ". Huỷ
  B đó thì tiến độ về 0 và A quay về Đã duyệt. Sửa ở giai đoạn 13; trước đó tiến độ đứng ở 0 và người dùng phải Đóng.
- Huỷ kiểm phía dưới trước trạng thái, để lý do là "còn chứng từ hiệu lực phía dưới". Đóng cần ít nhất một chứng từ dưới
  chưa huỷ. Huỷ và Đóng bắt buộc lý do.
- **Khác thiết kế:** tham số có phiên bản ở bảng riêng `processParameterVersions`, không dùng phần tham số của thư viện
  (cách cũ đã bị đánh dấu bỏ, cách mới phức tạp hơn nhu cầu).
- Việc kéo theo chạy nền sau commit, 3 lần thử; hỏng hẳn thì hiện ở Lịch sử chạy có nút Chạy lại. Lần chạy thất bại không
  bao giờ tự xoá.
- Lịch sử chạy chỉ liệt kê chứng từ người xem thấy; người không có vai trò trên loại nhận danh sách rỗng, không phải 403.
- Nhân bản ra chứng từ mới hoàn toàn: số mới, Nháp, không liên kết nguồn, không số tham chiếu.
- Route bước không dùng `Idempotency-Key` như các route ghi khác; bấm lại gửi cùng `requestId` và lifecycle trả kết quả cũ.
- Chưa làm: lọc theo tham số thời hạn và cảnh báo chứng từ đứng lâu, vì chưa loại nào khai tham số thời hạn.

## Bộ duyệt

Bộ duyệt riêng dựng trên lifecycle, không dùng plugin duyệt thương mại (đoạn hướng dẫn trong `.agents/skills/` gợi ý
plugin đó bị bỏ qua có chủ ý). Thiết kế ở [approval.md](approval.md), quy tắc và danh sách API ở
[.agents/rules/approval.md](../../.agents/rules/approval.md).

- Người duyệt của mọi cấp chụp lúc gửi, lưu trong một cột JSON của lần duyệt; sửa luồng chỉ tạo phiên bản mới, lần duyệt
  đang chạy giữ bản cũ.
- Luồng mặc định tự có khi tạo luồng đầu tiên của loại: không cấp, luôn cuối, không xoá. Không luồng nào có cấp thì nút
  là "Xác nhận" và duyệt ngay.
- **Khác thiết kế:** approval.md nói bộ máy vòng đời hỗ trợ sẵn cách gộp người duyệt; bản build tự viết hợp và giao vì hàm
  của thư viện gắn với kiểu cấu hình đã bỏ.
- Không tìm được người: nhóm trống bỏ qua; cấp mà mọi nhóm trống thì báo lỗi khi gửi (chứng từ ở nguyên Nháp), trừ khi cấp
  đặt "bỏ qua". Người gửi luôn bị loại khỏi người duyệt.
- **Tự chốt:** thêm hai trạng thái việc trung gian `waiting` (đang hỏi ý kiến) và `queued` (người thêm "sau tôi" chưa tới
  lượt). Người được hỏi ý kiến cũng mở được chứng từ, approval.md không nói rõ.
- Cho ý kiến chỉ ghi nhật ký, chưa có bảng riêng.
- Uỷ quyền một bước: việc mới của X trong khoảng uỷ quyền đi thẳng sang Y, trừ khi Y là người gửi. Hai uỷ quyền của một
  người không được chồng thời gian.
- Quét hạn mỗi phút, mỗi loại tối đa 500 việc; quá hạn xử lý đúng một lần theo một trong bốn cách; "đẩy lên" là trưởng đơn
  vị chính của người duyệt.
- Thông báo gửi sau commit, có khoá chống trùng, qua in-app, web push và email đầu tiên đang bật; nội dung không chứa
  trường của nhóm thông tin. Email chỉ có liên kết khi khai địa chỉ công khai của app (nay đã khai, xem mục Quyết định
  của anh/chị).
- Không thêm topic realtime cho danh sách việc; thông báo in-app đã làm Hộp thư tự tải lại.
- Giao diện: Hộp thư có nhóm "Duyệt" với ba cách xem; Cài đặt › Quy trình có bốn tab (Quy trình, Luồng duyệt, Uỷ quyền,
  Lịch sử chạy). Trình sửa luồng là trang con và mọi thao tác đổi thứ tự là nút Lên/Xuống, không kéo thả.

## Phân việc

Việc sinh ra khi chứng từ nguồn tới một bước đã bật, đi qua đơn vị theo bốn cách nhận (giao thẳng, chia tự động xoay vòng
hoặc ít việc nhất, hàng chờ chung, người điều phối chia), lồng qua đơn vị trực thuộc, và xong khi chứng từ dưới được lập
(kể cả Nháp). Thiết kế ở [assignment.md](assignment.md), quyết định ở [build-decisions.md](build-decisions.md) mục
"Giai đoạn 10. Phân việc", quy tắc ở [.agents/rules/assignment.md](../../.agents/rules/assignment.md).

- **Tự chốt (anh/chị để mở):** giao thẳng cho người đang nghỉ thì đi theo uỷ quyền duyệt còn hiệu lực của họ, đúng một
  bước, không đi tiếp nếu người được uỷ quyền cũng uỷ quyền; không có uỷ quyền thì vẫn vào người đó. Người được giao bị
  tắt tài khoản thì việc vào hàng chờ Điều phối của đơn vị.
- **Tự chốt:** chỉ tách theo dòng nguyên, chưa tách theo số lượng trong một dòng; chưa có báo cáo khối lượng việc theo
  người hay đơn vị. "Chia cho…" và tab Nhận việc đã hiện số việc chưa xong của từng người.
- Bước chưa bật, hoặc nguồn không ghi đơn vị nào (trường đơn vị trống, đơn vị đã xoá), thì không sinh việc; ai có quyền
  Tạo và xem được nguồn thì tự lập như trước giai đoạn 10.
- **Tự chốt:** người rời đơn vị hay bị tắt thì việc về hàng chờ của đơn vị đã giao trong lượt quét mỗi phút, không làm
  ngay lúc ghi tổ chức, nên chậm tối đa một phút.
- Hai người cùng bấm Nhận: mọi thay đổi khoá dòng nguồn rồi dòng việc và chỉ ghi khi `seq` còn đúng, người sau nhận 409
  "Việc đã có người nhận", kể cả trên SQLite.
- Ai được làm gì với một việc là theo chỗ của người đó trong đơn vị, không theo vai trò; việc của người khác luôn 404.
  Người được giao và các đơn vị việc đi qua xem được nguồn dù vai trò không có Xem; việc xong hay huỷ thì thôi.
- Trả lại luôn về hàng chờ Điều phối của đơn vị đã giao, bắt buộc lý do. Chia lại lấy việc về đơn vị cao nhất mà người
  bấm điều phối. Chứng từ dưới bị huỷ hay xoá thì việc về lại người cũ; nguồn Tạm dừng thì chưa lập được; nguồn Huỷ hay
  Đóng thì việc huỷ theo.
- Quá hạn thì nhắc, quá thêm một hạn nữa thì báo lên (hạn chia: trưởng đơn vị cấp trên; hạn làm: người điều phối).
- Hộp thư chỉ có hai tab Tất cả và Cần làm, nên Hàng chờ là một cách xem trong mục "Phân việc", như "Duyệt". Trạng thái
  của việc là nhãn xám, không dùng bảng màu chứng từ. Tab Nhận việc ở trang Tổ chức, mục Phân việc ở trang Quy trình.

## Khuôn trang chi tiết

`RecordPage` là component dùng chung cho mọi trang mở một chứng từ hay danh mục, không phải route; chưa trang thật nào
dùng vì chưa có loại thật, loại giả `orders` chỉ có trong test và fixture. Thiết kế ở [record-page.md](record-page.md),
quyết định ở [build-decisions.md](build-decisions.md) các mục "Giai đoạn 11", quy tắc ở
[.agents/rules/record-page.md](../../.agents/rules/record-page.md).

- Một lần gọi `GET …/records/:id/page` lấy bản ghi cùng các khối nhẹ của cột phải; Hoạt động và Bình luận tải riêng 20
  dòng một lần. Số truy vấn không tăng theo độ dài chuỗi chứng từ.
- **Tự chốt:** hai cột theo bề rộng của chính trang (từ 768px), không theo màn hình; iPad dọc vì vậy dùng khối "Tóm tắt"
  gập như điện thoại.
- Chứng từ trong chuỗi mà người xem không được mở chỉ hiện loại và chữ "Không có quyền xem", không số, không trạng thái.
- **Tự chốt:** ai xem được bản ghi thì bình luận được, không thêm thao tác "Bình luận" vào trang Vai trò. Chỉ người viết
  xoá được (xoá mềm). Gửi bình luận bắt buộc `Idempotency-Key` để bấm hai lần không ra hai bình luận.
- Thông báo nhắc tên không chứa chữ nào của bình luận, không gửi email (một cuộc trao đổi sẽ thành quá nhiều thư), không
  gửi lại khi lỗi. Người được nhắc mà không xem được bản ghi thì không được báo.
- Hoạt động chỉ hiện dòng thành công và che nhóm thông tin theo vai trò, kể cả với người duyệt (họ thấy đủ nhóm trên
  chứng từ nhưng không ở Hoạt động).
- Tệp: gửi trong bình luận, không có thẻ Tệp đính kèm; một collection chung, route riêng có kiểm quyền thay cho route công khai của plugin File; chỉ nhận
  danh sách cho phép, chặn XML, SVG, HTML, script, chương trình và mọi tệp Office có macro, kể cả khi đổi đuôi (mục 9
  của "Cần anh/chị xem lại"; bản đầu tự chốt cho phép XML và macro, đã bỏ ngày 2026-11-22); 20 MiB mỗi tệp, video
  100 MB, 10 mục một câu; ai xem được bản ghi thì gửi được, chỉ người viết sửa hay xoá câu của mình.
- Việc lập tiếp chưa xong hiện kèm chỗ của việc ("Lập B: đang ở Tổ 1, chờ chia"), lấy trong cùng lần gọi của trang.
  Hoạt động có câu riêng cho các bước phân việc.
- Liên kết trong thông báo nhắc tên mở đúng trang của loại, cuộn tới và tô bình luận đó nếu nó nằm trong 20 bình luận đã
  tải.
- Hai migration cùng mốc `202611221000` (Excel và bình luận) được giữ nguyên vì đã chạy trên database dev; thứ tự vẫn xác
  định theo tên tệp và có test giữ thứ tự.
- Xoá chứng từ thì xoá dòng tệp cùng transaction và xoá tệp trong kho sau commit (đã làm 2026-11-22, mục 9).
- Chưa làm: dọn tệp mồ côi, quét virus, sửa bình luận, tự tải thêm tới bình luận được nhắc khi
  nó cũ, menu "Thao tác ▾" khi có nhiều bước chính.

## Nhập và xuất Excel

Mọi lần xuất, nhập và hoàn tác là một việc nền chạy dưới danh tính của người bấm, đi qua dịch vụ chứng từ như khi họ làm
tay, nên file chỉ chứa thứ họ thấy và lần nhập chỉ ghi thứ họ được ghi. Thiết kế ở
[permissions.md](permissions.md) mục 5 và 6, quyết định ở [build-decisions.md](build-decisions.md) mục "Giai đoạn 12",
quy tắc ở [.agents/rules/import-export.md](../../.agents/rules/import-export.md).

- File mẫu và "Xuất để sửa" dùng chung một bố cục (dòng khoá ẩn, tiêu đề, dòng hướng dẫn); khoá là mã danh mục hay số
  tham chiếu của chứng từ. Cột của nhóm bị ẩn hay chỉ xem không có trong file. "Xuất để sửa" cần thêm quyền Nhập.
- Nhập có bước xem trước cũ → mới không ghi gì; mỗi bản ghi một transaction nên một dòng hàng lỗi bỏ cả chứng từ; ô trống
  giữ giá trị cũ; chỉ chứng từ Nháp và Bị trả lại được cập nhật; bản ghi đổi sau lúc xem trước bị từ chối.
- **Tự chốt:** giới hạn mặc định 5.000 dòng, quản trị nâng được tới 50.000. Chỉ xuất trên 1.000 dòng mới gửi thông báo
  Hộp thư. Bản xem trước chưa xác nhận bị dọn sau một ngày, tệp sau 7 ngày, lịch sử giữ lại.
- Hoàn tác một lần, do người nhập (khi còn quyền Nhập) hoặc quản trị có quyền `undo`; bản ghi đã bị sửa tiếp thì bỏ qua và
  ghi lý do.
- Lịch sử của mình ở `/excel` (mở từ menu tài khoản), lịch sử của mọi người ở Cài đặt › Nhập và xuất Excel. Xuất nhật ký
  hệ thống dùng cùng cơ chế.
- Xuất kiểm truy vấn trước khi xếp hàng, nên lọc hay sắp theo trường bị ẩn bị từ chối ngay như ở bảng. Nhật ký một dòng
  cho mỗi lần nhập, hoàn tác hay xuất, cộng một dòng cho mỗi bản ghi, mang nguồn `import` và mã lần nhập.
- Hiệu năng (máy 8 GB, 2026-11-22): xuất 100.000 dòng mất 26 giây trên SQLite (trước 56–58 giây) và 23 giây trên
  Postgres, giữ thêm 16–19 MB bộ nhớ; trong lúc xuất, request khác chờ lâu nhất 0,14 giây (SQLite) và 0,5 giây
  (Postgres), trước là 56 giây. Nguyên nhân cũ: driver SQLite chạy đồng bộ mà việc nền không nhường event loop, cộng
  với đọc theo offset sắp lại cả bảng mỗi trang; đã sửa cả hai. Nhập 5.000 dòng: trước 100 giây trên SQLite, 218 giây trên
  Postgres (ngân sách 120 giây), vì `@nocobase/db` soi lại cấu trúc bảng trong mỗi transaction; sau bản vá
  `@nocobase/db` (2026-11-21) còn 65 giây và 42 giây. Số "bộ nhớ tăng 48,6 MB" ghi trước đây đo sai.
- Chưa làm: Hoạt động của bản ghi chưa ghi "từ lần nhập #N" (nhật ký đã có mã lần nhập, endpoint Hoạt động chưa trả);
  ánh xạ giá trị tham chiếu sai sang giá trị có sẵn; dừng một lần nhập đang chạy.

## Làm lại Người dùng, Phân quyền và Tổ chức

Ba trang được làm lại hẳn sau khi anh/chị chê (không gán được phòng ban, không chọn nhiều người, ít thông tin, đơn điệu) và
một phiên rà soát UX độc lập kết luận Fail (`storage/ui-workflow/ux-review-admin/report.md`). Chi tiết ở
[build-decisions.md](build-decisions.md) mục "Sửa sau rà soát UX" và "Làm lại…", quy tắc ở
[.agents/rules/users-permissions.md](../../.agents/rules/users-permissions.md).

- **Tự chốt:** chỉ xoá được thứ "chưa từng dùng". Tài khoản đã đăng nhập, có nhật ký, có chứng từ hay API key thì chỉ tắt
  được; xoá tài khoản là xoá mềm qua plugin để tên cũ vẫn đọc được. Hộp xoá chia nhóm xoá được và không xoá được, gợi ý
  "Tắt N thay vì xoá".
- Guard: không tự tắt, tự xoá mình; không làm mất quản trị viên hệ thống cuối cùng; chỉ quản trị viên hệ thống sửa được
  tài khoản quản trị viên hệ thống. Guard chặn cả route của plugin.
- Mỗi người một hồ sơ, mở từ Người dùng và từ Phân quyền (mã route và `authz` giữ nguyên). Thao tác hàng loạt báo kết quả
  từng người, người bị chặn có lý do riêng.
- Tìm người không dấu bằng chỉ mục trong bộ nhớ; đo trên 10.000 người, tìm lại 11 ms trên Postgres.
- **Quyết định của anh/chị (2026-11-21):** không bắt người dùng đổi mật khẩu ở lần đăng nhập đầu; mục này bỏ khỏi phạm vi.
- Mời người dùng (làm tối 2026-11-21): nút "Mời" và trang con "Lời mời" ở Người dùng, nhập nhiều email, gửi qua mailer
  `system`, có Gửi lại, Tạo link mới, Thu hồi. Đã gửi thư thật; chưa thử bấm link nhận lời mời từ hộp thư. Chi tiết ở
  [build-decisions.md](build-decisions.md) mục "Mời người dùng".
- Nhãn của plugin sửa bằng `overrides` trong locale của app; một khái niệm một từ ("Vai trò", "Gán vai trò", Tắt/Bật).
- Tổ chức có ba cách xem (Cây, Sơ đồ, Bảng), chọn đơn vị thì mở trang thông tin đọc được thay cho form sửa đặt sẵn; kéo
  thả phân biệt đặt trên, đặt dưới, đưa vào trong. Màn cảm ứng không kéo thả mà dùng menu Chuyển tới, Lên, Xuống.

## Ngôn ngữ hình ảnh, máy tính bảng, điện thoại và hình dạng nút

Giao diện có ba lớp màu tách bằng hình dạng: hành động chỉ dùng xanh `--primary`; trạng thái là badge bo tròn hẳn; nhận
diện (phân hệ, module, đơn vị, vai trò, người, loại chứng từ) là mười tông `--tone-*` trên ô icon vuông, avatar tròn, chip
bo góc. Thiết kế ở [visual-language.md](visual-language.md), quy tắc ở
[.agents/rules/components.md](../../.agents/rules/components.md) và [.agents/rules/shell.md](../../.agents/rules/shell.md).

- **Khác thiết kế (DESIGN.md):** vùng làm việc nền trắng, nền xám parchment chuyển sang sidebar, vì bảng không khung
  "chìm vào nền" như anh/chị nhận xét. Không bọc bảng trong thẻ trắng để một token sửa được mọi trang kể cả trang plugin.
- **Khác thiết kế (DESIGN.md), theo lệnh anh/chị:** không nút nào là pill. Mọi nút, ô nhập, select, nhóm tab dùng một góc
  8px (`--radius-control`); pill chỉ còn cho badge trạng thái. Nút chính bị disable là xám, không phải xanh mờ.
- Màu ổn định: module khai `tone` cạnh route (thiếu là lỗi kiểu); đơn vị cấp 1 và vai trò có cột màu, trống thì băm từ
  mã; người băm từ id, không cho chọn. Rail chỉ tô màu ô đang mở.
- **Khác quy tắc của template, theo lệnh anh/chị:** Cài đặt hệ thống có sidebar tầng 2 như phân hệ, dù hướng dẫn
  settings-navigation cấm sidebar cố định cho cài đặt. Module nhiều phần vẫn chia tab trong trang.
- **Tự chốt:** sidebar module chỉ gắn cạnh trang khi trang còn ít nhất 998px, tức cửa sổ từ 1280px. Mọi iPad cả hai chiều
  và cửa sổ 1024px chỉ còn rail, danh sách module mở trong drawer. Ngưỡng ban đầu 760px, nâng lên sau khi audit thấy iPad
  ngang ép các trang xuống bố cục hẹp.
- Khi dùng ngón tay mọi đích chạm tối thiểu 44px, dùng chuột giữ mật độ desktop. Dưới 640px hộp thoại là tấm trượt từ đáy;
  bảng không vừa thì thành thẻ (Người dùng, Nhật ký, Tổ chức dưới 1280px).
- Breadcrumb hiện đủ cấp khi vừa, chỉ gập cấp giữa khi đo thấy tràn.
- **Theo lệnh anh/chị (điện thoại hai tầng):** dưới 768px ngăn kéo điều hướng có hai tầng như laptop. Tầng 1 là Trang
  chủ, Hộp thư và danh sách phân hệ (Cài đặt hệ thống đầu tiên), mỗi dòng một ô icon theo tông phân hệ; chạm phân hệ thì
  sang tầng 2 là trang của riêng phân hệ đó, có nút "‹ Phân hệ" để quay lại. Mở khi đang ở một trang thì vào thẳng phân
  hệ của trang đó. Nút góc trái header hiện ô icon của phân hệ đang đứng, tên phân hệ nằm trên tên trang. 10 phân hệ vừa
  một màn iPhone không phải cuộn. Hết lỗi tooltip "Về trang chủ" bật lên khi mở. Chi tiết ở
  [sidebar.md](sidebar.md#điện-thoại-hai-tầng).
- Mọi thay đổi giao diện phải qua bản kiểm responsive ở iPhone 13, iPad dọc, iPad ngang có cảm ứng
  (`tests/playwright/responsive-check.mjs`).
- Hai luật tuyệt đối của anh/chị được giữ: không ngăn thông tin bằng dấu chấm giữa, thẻ không có viền một cạnh.

## Ngân sách hiệu năng và kết quả

Mọi ngân sách trong [build-plan.md](build-plan.md) đã đo đều đạt trên máy dev (Postgres 16 hoặc 17 trong Docker), trừ hai
chỗ phải đổi cách làm mới đạt. Bảng dưới đối chiếu ngân sách với số đo p95; chi tiết ở từng giai đoạn của
[build-decisions.md](build-decisions.md).

| Chỗ                                | Ngân sách                     | Kết quả                                                                    |
| ---------------------------------- | ----------------------------- | -------------------------------------------------------------------------- |
| Log kỹ thuật                       | khoảng 1 ms p95               | +1 ms tuần tự, +6 ms khi 10 yêu cầu cùng lúc                               |
| Nhật ký, 50 dòng trên 1 triệu dòng | dưới 100 ms                   | 1 tới 17 ms; tìm từ hiếm 50 ms, cộng đếm khoảng 105 ms nên đếm song song   |
| Phạm vi Cá nhân, Cùng đơn vị       | dưới 50 ms ở 100.000 chứng từ | dưới 7 ms khi có GIN trigram trên cả năm cột (không index: 95 ms)          |
| Lọc và tìm trong danh sách         | dưới 50 ms                    | 1 tới 24 ms; từ hiếm dưới 3 ký tự 42 ms                                    |
| Tìm kiếm chung                     | dưới 1 giây dù một loại chậm  | 548 ms trên SQLite với một loại bị làm chậm 900 ms                         |
| Cấp số                             | thêm tối đa 2 truy vấn        | 1 câu, 2 câu khi lần đầu hoặc có số tay                                    |
| Tiến độ khi chứng từ dưới đổi      | không tăng theo số chứng từ   | tối đa 4 câu, bằng nhau với 1 và 20 chứng từ dưới                          |
| Gửi duyệt 4 cấp, 10 người          | tối đa 15 truy vấn            | 11                                                                         |
| Đếm việc chờ, quét hạn             | một câu có index; lô 500      | đạt (test đếm truy vấn)                                                    |
| Xuất 100.000 dòng, nhập 5.000 dòng | dưới 100 MB; dưới 2 phút      | xuất +11–12 MB, 16 s Postgres, 23 s SQLite; nhập 29–42 s, chứng từ 59–69 s |

- Hai chỗ vượt lúc đầu: trang sâu của nhật ký mất 45 giây vì điều kiện con trỏ viết bằng OR, viết lại còn 1,5 ms; bộ lọc
  "Đăng nhập sai" ở trang sâu mất 3,5 giây, thêm index (hành động, kết quả, thời gian) mới đạt.
- Mỗi request có kiểm quyền tốn thêm một câu đọc phiên bản cây tổ chức; ngân sách "tối đa 2 truy vấn cho tổ chức" giữ được.
- **Khác thiết kế:** tính lại phạm vi cả chuỗi là 3 lần đọc cộng 2 lần ghi mỗi chứng từ đổi, không phải "tối đa 3 truy
  vấn"; chuỗi 4 chứng từ chưa tới 10 ms nên để vậy.
- Chưa đo: MySQL với dữ liệu lớn (không có index tương đương), tìm kiếm chung với 10 loại (mới đo 5).
- Nhập Excel 5.000 dòng trên Postgres từng vượt ngân sách (218 giây so với 120); sau bản vá `@nocobase/db` còn 42 giây.
  Xuất lớn trên SQLite không còn làm request khác chờ (trước 56 giây, nay dưới 0,3 giây).

## Tải lên và tải xuống tệp

Áp cho tệp của bình luận, ảnh mặt hàng và file Excel (tải lên để nhập, tải file xuất, file mẫu, file lỗi). Chi tiết
và số đo ở [build-decisions.md](build-decisions.md) mục "Tải lên và tải xuống tệp", quy tắc ở
[.agents/rules/files.md](../../.agents/rules/files.md).

- Tệp tải lên được ghi thẳng ra đĩa trong lúc nhận, không còn giữ cả tệp trong bộ nhớ. Đo trên Postgres: tải lên tệp
  100 MB trước giữ khoảng 800 MB bộ nhớ, nay khoảng 30–40 MB; 10 người cùng tải tệp 20 MB trước giữ khoảng 1 GB, nay
  dưới 65 MB; trong lúc đó các thao tác khác của người dùng không còn bị khựng gần một giây.
- Quyền được kiểm trước khi nhận tệp; tệp quá giới hạn bị từ chối ngay từ đầu, không phải đợi tải xong. File Excel quá
  cỡ trước đây bị đọc hết rồi mới báo lỗi, nay bị từ chối ngay.
- Tải xuống nhanh hơn (tệp 100 MB khoảng 150 MB/s trên máy dev), tải tiếp được khi đứt giữa chừng, và mở lại tệp đã có
  thì trình duyệt chỉ hỏi lại server xem còn đúng không (vài chục ms) thay vì tải lại cả tệp. Mỗi lần vẫn kiểm quyền, nên
  ai bị thu quyền thì lần sau không mở được nữa.
- **Tự chốt:** giới hạn vẫn là 20 MB mỗi tệp, quản trị đổi được trong cấu hình; nâng giới hạn không làm tăng bộ nhớ.
  Không gộp tệp trùng nội dung, không tạo ảnh thu nhỏ ở server, không tải lên chia nhỏ (chỉ cần khi cho phép tệp hàng
  trăm MB).
- Caddy tự gửi tệp: anh/chị đồng ý và đã bật ngày 2026-11-22. Ổ `local` chuyển sang `/srv/erp2/files`, app có
  `FILE_ACCEL_REDIRECT=1`, site Caddy có khối `handle_response`; thiếu một phía thì Node tự gửi như trước. Tệp 200 MB:
  Caddy khoảng 1,1 GB/s, Node 0,5 GB/s. Chi tiết ở [build-decisions.md](build-decisions.md) mục "Caddy tự gửi tệp".

## Gửi thông báo đẩy hàng loạt

Áp cho thông báo trình duyệt (web push) gửi tới nhiều thiết bị cùng lúc, ví dụ một đợt duyệt cho nhóm lớn. Chi tiết và
số đo ở [build-decisions.md](build-decisions.md) mục "Gửi thông báo đẩy hàng loạt", quy tắc ở
[.agents/rules/notifications.md](../../.agents/rules/notifications.md).

- Trước đây mọi thông báo của app (Hộp thư, email, đẩy) đi lần lượt từng cái một, và mỗi thiết bị mở một kết nối mới tới
  dịch vụ push. Đo trên Postgres với dịch vụ push giả lập cách 40 ms: 1.000 thiết bị mất khoảng 2 phút 40 giây, 5.000
  thiết bị ước khoảng 13 phút; người cuối danh sách thấy tin trong Hộp thư cũng muộn chừng ấy. Nay 1.000 thiết bị khoảng
  20 giây, 5.000 thiết bị khoảng 1,5 phút; Hộp thư xong cùng lúc.
- Dịch vụ push báo bận (429) hoặc lỗi tạm (5xx) thì gửi lại, tối đa 3 lần, đợi đúng thời gian dịch vụ yêu cầu hoặc 15 giây.
  Trước đây hỏng luôn. Thiết bị đã hết hạn (404/410) vẫn bị xoá như cũ.
- Bộ nhớ không đáng kể (dưới 4 MB thêm cho 5.000 thiết bị); mã hoá từng thiết bị không làm app khựng.
- **Còn lại:** mỗi thiết bị vẫn tốn khoảng 20 ms CPU, phần lớn ở ghi chép của plugin thông báo (khoảng 25 câu SQL mỗi
  lần gửi), không phải ở mã hoá. Người bấm duyệt một đợt cho hàng nghìn người phải đợi app xếp hàng xong (khoảng 36 giây
  cho 2.500 người); đợt duyệt thường vài người thì không đáng kể. Nếu sau này có thông báo cho cả công ty thì nên chuyển
  việc xếp hàng sang chạy nền.
- **Cần làm khi triển khai:** khai báo một backend việc nền riêng cho thông báo, chạy 8 việc cùng lúc
  (`config.example.yml` có mẫu); thiếu nó thì vẫn chạy nhưng lần lượt như trước. `config.yml` dev đã có backend này
  (`jobs.backends.notifications`, trên Redis). Bản vá plugin web push đã commit
  (`patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.9.patch`).

## Làm thêm ngày 2026-11-22

Theo lệnh anh/chị trong ngày, sau khi phần nền khép lại. Mỗi mục dẫn tới tài liệu có chi tiết.

- **Bốn plugin Redis của app** (`packages/app-plugin-{jobs,queue,realtime,concurrency}-redis`), thay cho gói thương mại;
  thiết kế ở [redis-plugins.md](redis-plugins.md). App dev chọn `redis` cho cả bốn (namespace `erp2-dev`), phiên đăng
  nhập lưu trong database. Đã chạy thử hai tiến trình: lịch quét mỗi kỳ chạy đúng một lần, việc xuất của tiến trình bị
  giết được tiến trình kia chạy lại, Hộp thư phát chéo tiến trình. Kèm trang Cài đặt hệ thống › Việc nền (queue, worker,
  lịch, chạy lại việc hỏng, quyền `jobs.backend`). Chưa hỗ trợ Sentinel và Cluster.
- **Cài đặt thông báo** (Cài đặt hệ thống › Thông báo, [notification-settings.md](notification-settings.md)): ma trận bật
  tắt từng loại trên từng kênh và công tắc chung của kênh, sửa câu chữ của từng loại (dùng cho cả ba kênh, có về mặc
  định), gửi thử tới chính mình, lịch sử gửi lọc ở server và gửi lại lần lỗi. Thay trang "Mẫu thông báo" chỉ đọc của
  plugin; địa chỉ cũ tự chuyển sang trang mới.
- **Chuông thông báo** trên header, cạnh avatar: số chưa đọc, 8 tin mới nhất, đánh dấu đã đọc, mở tin trong Hộp thư.
- **Ngăn bên phải** ([drawer.md](drawer.md)): kéo mép để co giãn, bấm đúp về mặc định, nút phóng hết cỡ, nhớ bề rộng theo
  người và loại ngăn. Hồ sơ người dùng, đơn vị, mẫu số, định nghĩa quy trình và bản ghi chứng từ mở trong ngăn. Hết
  khựng khi mở: bề rộng khai theo route, trang phía sau không vẽ lại.
- **Danh sách** ([table.md](table.md)): bỏ hàng thẻ số ở mọi trang thao tác (chỉ còn ở Trang chủ và trang đầu Cài đặt
  hệ thống), bỏ lọc sẵn, chân bảng không ghi số dòng; lọc nâng cao làm lại thành chip dưới ô tìm, một lịch khoảng ngày
  dùng chung.
- **Khác:** tiêu đề trang hai dòng trên header điện thoại; Database Explorer có tab cấu trúc vật lý; Trang chủ bỏ phần
  giới thiệu của template; Caddy tự gửi tệp (mục Tải lên và tải xuống tệp); thông báo đẩy hàng loạt (mục riêng ở trên).

## Cách làm việc trên máy này

Máy dev chỉ có khoảng 8 GB RAM và chạy nhiều phiên cùng lúc, nên mọi lệnh nặng (vitest, Playwright, tsc, eslint rộng, test
hiệu năng) chạy trong `flock /tmp/erp2-heavy.lock`, vitest với `--maxWorkers=1`, tối đa bốn phiên chạy cùng lúc. Luật
này đặt ra sau khi máy treo và OOM killer chạy ba lần trong ngày 2026-11-21.

- Đường dẫn khoá `/tmp/erp2-heavy.lock` và luật chạy lệnh nặng ghi ở
  [.agents/rules/workspace.md](../../.agents/rules/workspace.md) từ giai đoạn 13.
- Test chạy app thật trong tiến trình đọc `.env.local` của thư mục app nhưng không đọc `config.yml`. Từ khi mật khẩu email
  nằm trong `.env.local`, mọi test như vậy không khởi động được; `vitest.config.ts` nay đặt một mailer giả đã tắt cho
  test, nên test chạy được và không bao giờ gửi qua hộp thư thật (ghi ở cùng file quy tắc).
- Thư mục dự án thành repo git từ chiều 2026-11-21 (commit đầu `76cd2e7`, nhánh `main`); các phiên vẫn làm tuần tự trên
  cùng cây thư mục. Sao lưu gốc trước khi build ở `/root/jobs/backups/`.
- Test server chạy app thật trên database riêng (khoảng 9 giây mỗi file); test Postgres dùng container `erp2-spike-pg` ở
  `127.0.0.1:55432`. Kiểm theo phạm vi file đã đổi, không chạy `pnpm check` toàn app.
- Việc tiếp theo của một mảng giao lại cho phiên đã làm mảng đó để giữ ngữ cảnh.
- Mọi phiên giao diện phải xem ít nhất 5 mẫu thiết kế cộng ERPNext trước khi lên kế hoạch, ghi lại lấy gì và không lấy
  gì; "tham khảo" nghĩa là tự thiết kế, không chép.
- Thuật ngữ kỹ thuật giữ tiếng Anh trong giao diện và tài liệu tiếng Việt.
- Mỗi lần nâng cấp template phải gộp lại các file app đã sửa; danh sách nằm rải ở từng mục "Hệ quả khi nâng cấp" của
  [build-decisions.md](build-decisions.md) (vỏ app, `client/styles.css`, theme, `DataTable`, Hộp thư, trang đăng nhập,
  `server/app.ts`).

## Quyết định của anh/chị ngày 2026-11-21

- Bỏ việc bắt người dùng đổi mật khẩu ở lần đăng nhập đầu; mục này ra khỏi phạm vi.
- Địa chỉ công khai của app (`app.publicOrigin` trong `config.yml`) là `https://erpc.superbai.io`: Caddy nhận HTTPS và
  chuyển về `127.0.0.1:13100`. Đăng nhập chỉ còn tin địa chỉ đó cùng `localhost` và `127.0.0.1` trên máy; mở bằng
  `IP:13100` thì đăng nhập bị từ chối ("Invalid origin").
- Email: đã cấu hình xong tối 2026-11-21. Hộp gửi là tài khoản riêng `teamdev@superbai.io` của Google Workspace, gửi qua
  SMTP `smtp.gmail.com:465` (bảo mật), tên gửi "ERP"; App Password nằm ở `MAILERS_SYSTEM_PASSWORD` trong `.env.local`,
  phần còn lại ở `mailers.system` trong `config.yml`, kèm kênh thông báo `systemEmail`. Đăng nhập SMTP và một lần gửi
  thử trực tiếp đã thành công; chưa thấy một email do app tự sinh (như thông báo duyệt) đi trọn đường, vì chưa có loại
  chứng từ thật.

## Cần anh/chị xem lại

Xếp theo mức nên xem trước.

1. Đã làm chặt (2026-11-22): nhật ký của các thao tác do plugin trả lời (đăng nhập, mật khẩu, tạo sửa người dùng qua
   API gốc, API key, gán vai trò) không còn mất khi lỗi. Trước khi plugin chạy, app ghi một dòng chờ vào `auditOutbox`;
   plugin trả lời xong thì dòng nhật ký thật được ghi và dòng chờ bị xoá trong cùng một transaction. Ghi lỗi hay máy chủ
   dừng giữa chừng thì việc quét mỗi phút chuyển dòng chờ vào nhật ký, kèm kết quả nếu đã biết, không thì ghi "Không rõ
   kết quả". Không ghi được dòng chờ thì thao tác quản trị và đổi mật khẩu bị từ chối (503) trước khi plugin chạy; đăng
   nhập, đăng xuất vẫn cho qua. Còn lại: khi có lỗi, dòng nhật ký có thể trễ tới khoảng ba phút (dòng chờ được để yên
   hai phút cho request của nó).
2. Chưa có loại chứng từ thật: lọc, tìm, đánh số, quy trình, duyệt, phân việc, trang chi tiết và Excel mới chạy trên loại
   giả. Loại thật đầu tiên sẽ là lần thử thật của cả khung; nên chọn sớm.
3. Excel, tối ưu cho Postgres theo yêu cầu của anh/chị (2026-11-21). Trên Postgres: nhập 5.000 chứng từ, mỗi chứng từ
   2 dòng hàng, còn 59 giây (trước khoảng 4,5 phút); nhập 5.000 dòng danh mục 29 giây (trước 42); xuất 100.000 dòng 16
   giây (trước 23,5), bộ nhớ giữ thêm khoảng 12 MB. Trên SQLite lần lượt 69, 42 và 23 giây. Nhập vẫn đi đúng đường lưu
   tay (quy tắc, đánh số, quy trình, audit, hoàn tác). Nó chỉ bỏ những việc chỉ người đang ngồi trước màn hình cần, và
   ghi dấu vết của lần nhập trong cùng transaction với bản ghi, nên chạy lại sau sự cố không tạo trùng. Bản vá
   `@nocobase/db` được mở rộng: savepoint dùng chung cấu trúc bảng đã đọc, và định nghĩa collection không còn bị sao
   chép sâu ở mỗi lần đọc. Việc này cũng làm mỗi lần lưu hay chuyển trạng thái chứng từ bằng tay nhanh hơn khoảng 50 ms.
   Hai điều anh/chị cần biết vẫn như trước: mỗi lần nâng `@nocobase/db` phải làm lại hoặc bỏ bản vá; sau khi chạy
   migration có DDL thô từ một tiến trình khác thì khởi động lại server. Một file 5.000 chứng từ có dòng hàng dài
   10.000 dòng, quá giới hạn mặc định 5.000 dòng; muốn nhập cỡ đó thì nâng giới hạn trong Cài đặt › Nhập và xuất Excel.
   Chi tiết ở build-decisions.md, "Giai đoạn 12".
4. Sidebar tầng 2 cho Cài đặt hệ thống và các sửa trên vỏ app, theme, `DataTable` làm mỗi lần nâng cấp template tốn công
   gộp. Nếu anh/chị bỏ yêu cầu nào trong số đó thì phần gộp nhẹ đi.
5. Múi giờ: đánh số dùng cố định giờ Việt Nam, bộ lọc ngày dùng giờ trình duyệt. Nếu có người dùng ở múi giờ khác thì cần
   một cài đặt múi giờ chung.
6. Chỉ vai trò gốc tạo được API key, chưa có quyền riêng.
7. Bình luận không có quyền riêng: ai xem được bản ghi thì bình luận được.
8. Giao thẳng cho người đang nghỉ đi theo uỷ quyền duyệt; người rời đơn vị thì việc về hàng chờ chậm tới một phút.
9. Đã làm chặt (2026-11-22): tệp của bình luận chỉ nhận danh sách cho phép (PDF, Word/Excel/PowerPoint và OpenDocument
   không macro, RTF, TXT, CSV, ảnh thường, ZIP/7z/RAR, EML/MSG; riêng bình luận thêm video mp4, mov, webm). Chặn XML, SVG, HTML, script, chương trình và mọi định
   dạng Office có macro. Kiểm theo đuôi, theo kiểu tệp trình duyệt khai, theo vài byte đầu (phải đúng loại), và tìm dự án
   VBA bên trong tệp Office kể cả khi đã đổi đuôi. Tải về luôn là `attachment`, `nosniff`, CSP sandbox, với kiểu nội dung
   lấy từ danh sách cho phép. Xoá chứng từ thì xoá dòng tệp trong cùng transaction và xoá tệp trong kho sau khi commit;
   danh mục "xoá" là tắt nên giữ tệp, bật lại vẫn còn. Còn lại: vẫn 20 MiB mỗi tệp (cấu hình disk `local`); hoá đơn điện
   tử XML phải nén ZIP hoặc kèm bản PDF; xoá tệp trong kho lỗi thì chỉ ghi cảnh báo, chưa dọn tệp mồ côi; bình luận của
   chứng từ đã xoá vẫn nằm trong bảng.

## Chưa kiểm được

- Mọi màn hình chạy trên chứng từ: danh sách có lọc và tìm, nhóm chứng từ trong Ctrl+K, tab theo loại ở `/search`, nhóm
  thông tin bị ẩn trong nhật ký. Trang Đánh số, các màn duyệt và phân việc được kiểm trên trình duyệt bằng phản hồi giả
  (`storage/ui-workflow/numbering-ui/responsive.mjs`, `approval-ui/check/check-mocked.mjs`,
  `assignment/check-mocked.mjs`); khuôn trang chi tiết chỉ qua fixture `tests/fixtures/record-page.html`.
- Thông báo web push và email do app sinh ra chưa thấy đi trọn đường: app đã có HTTPS qua `https://erpc.superbai.io` và
  mailer đã gửi thử trực tiếp được, nhưng chưa có loại chứng từ thật để sinh thông báo duyệt hay phân việc.
- Cảnh báo SigNoz chưa nạp vào một SigNoz đang chạy; câu PromQL và mẫu email mới kiểm theo mã nguồn và tài liệu.
- Đối chiếu ERPNext không làm được cho màn duyệt (container dừng, đăng nhập bị chặn); các đợt khác có dùng ERPNext chạy
  thật.
- Nhật ký: chưa thấy "Hơn 1.000 dòng" trên trình duyệt (database dev chỉ vài trăm dòng), chưa xem bản tiếng Anh và
  tiếng Trung.
- Index trigram chỉ kiểm khi chạy test trên Postgres; MySQL chưa đo.
- Excel đã đo trên SQLite và Postgres (một lần mỗi bên); chưa đo khi jobs chạy ở tiến trình riêng với redis.
- Bản vá `@nocobase/db` đã chạy trên SQLite, Postgres và MySQL 8.0 (test của bản vá, nhập và xuất Excel, tạo chứng
  từ). Chưa chạy trên MSSQL và Oracle: máy chỉ còn khoảng 1,9 GB RAM trống, mỗi database đó cần khoảng 2 GB. Chưa chạy
  với nhiều tiến trình server cùng lúc. Chưa đo hiệu năng nhập và xuất trên MySQL.
- Kiểm ở giai đoạn 13 chạy theo phạm vi file đã đổi từ commit đầu, không chạy toàn bộ test; test hiệu năng không chạy lại
  (dùng số đã đo).

## Dữ liệu để lại

Database dev (`storage/database.sqlite`) còn dữ liệu thử của nhiều phiên; số dưới đây đọc lại trực tiếp từ database lúc
khoảng 19:00 ngày 2026-11-21 ở giai đoạn 13 (chỉ đọc, không sửa), và build-decisions.md đã được sửa cho khớp. Anh/chị
quyết có dọn hay không.

- 18 tài khoản `uitest-…@example.test` của giai đoạn 5: 17 đã tắt, **một tài khoản (`uitest-dat-9b1c2`) vẫn đang bật**.
- 26 đơn vị "Phòng N (thử …)" (mã `UIT…`) thuộc 6 bộ (năm bộ 5 đơn vị, một bộ dừng giữa chừng chỉ có 1). Bản trước của
  mục này ghi 30 là đếm cả bốn đơn vị UXTEST. **Hai bộ còn hiệu lực:** đơn vị gốc `UIT0a520.1` và `UIT0c512.1` bị tắt lúc
  05:37 rồi được bật lại lúc 07:23 và 07:55 (nhật ký `org.unitActivate`, Super Admin), nên mười đơn vị đó vẫn hiện trong
  ô chọn đơn vị; `UIT0a520.1` từng nhận rồi bỏ `uxtest.lan` làm thành viên. Bốn bộ còn lại có gốc đã lưu trữ. Báo cáo rà
  soát UX đếm được 25 vì đếm trên giao diện.
- Tài khoản `uxtest.an` và `uxtest.lan` đã tắt; `uxtest.binh`, `uxtest.chi`, `uxtest.dung`, `uxtest.minh` đã xoá mềm (dòng
  còn trong bảng với ngày xoá). `uxtest.lan` và `uxtest.minh` do phiên làm lại Người dùng tạo
  (`storage/ui-workflow/redo-users-permissions/flow.mjs`); build-decisions.md nay có ghi.
- Bốn đơn vị UXTEST đã lưu trữ: `UXTcoty`, `UXT.KD`, `UXT.KT`, `UXT.RAC`.
- Nhật ký hệ thống giữ mọi dòng của các lần thử (716 dòng lúc đọc lại), đúng thiết kế không xoá được.
- Hai container Docker còn chạy: `erp2-spike-pg` (có database rỗng `bench_scope`, xoá bằng `DROP DATABASE bench_scope`) và
  `erp2-spike-otel`.

Đã xoá không lấy lại được từ dự án:

- Đơn vị `UXT.KT.DEV` (xoá hẳn vì chưa dùng).
- Mọi vai trò thử: nhật ký có 14 dòng tạo và 14 dòng xoá vai trò (vài tên xuất hiện hai lần); database chỉ còn `root` và
  `member`. Trong số đã xoá có "Thử giao diện", "Thử nhật ký", "UXTEST Nhân sự" và bản sao, "UXTEST Xem người dùng",
  "UXTEST Màu" và "Kiểm thử nhật ký 6k". Vai trò "Kiểm thử nhật ký 6k" (mã `audit6k`) do bản kiểm trình duyệt của giai
  đoạn 6k (`storage/ui-workflow/6k-audit/check.mjs`, bước "delete the test role") tạo rồi xoá, hai lần chạy: tạo 11:54
  và 12:11, xoá 12:09 và 12:12. Lần xoá vai trò sau cùng trong nhật ký là "UXTEST Màu" lúc 16:29.
- Trang "Phạm vi mặc định" của template cùng test của nó: còn trong `/root/jobs/backups/erp2-baseline-20261121.tar.gz`.
- Lô migration nhật ký trên database dev được làm lại bằng `db redo` ở giai đoạn 3 (bảng còn rỗng lúc đó).

Bản sao database trước các lần thay đổi lớn: `/root/jobs/backups/database-baseline.sqlite` (trước khi build), và
`database.before-audit-redo.sqlite`, `database.before-phase4.sqlite`, `database.before-phase5-ui.sqlite` trong thư mục
scratchpad `/tmp/claude-0/-root-jobs-erp2/8d93b5d3-e372-413c-b230-862b70309cdc/scratchpad/`. Các bản trong `/tmp` có thể
mất khi khởi động lại máy; muốn giữ thì chép sang `/root/jobs/backups/`. Muốn về database sạch thì tắt `pnpm dev` rồi mới
chép bản sao đè lên `storage/database.sqlite`.

## Tài liệu lệch nhau: đã sửa ở giai đoạn 13

- Dòng trạng thái của [README.md](README.md), [logging.md](logging.md), [organization.md](organization.md),
  [platform.md](platform.md), [record-page.md](record-page.md), [process.md](process.md), [approval.md](approval.md) và
  [visual-language.md](visual-language.md) đã sửa theo code (kiểm từng chỗ); [build-plan.md](build-plan.md) có dòng trạng
  thái dưới mỗi giai đoạn.
- build-decisions.md đã có mục "Giai đoạn 12" mà `.agents/rules/import-export.md` trỏ tới.
- Mâu thuẫn về cột `tone` ("Không làm: không thêm cột `tone`" của đợt sửa server so với hai migration màu) đã hết: hai
  migration sau là bản đang chạy, build-decisions.md có ghi chú ngay ở dòng cũ.
- Dữ liệu thử trong build-decisions.md (uitest, các bộ "Phòng N (thử …)", vai trò thử) đã sửa cho khớp database.
