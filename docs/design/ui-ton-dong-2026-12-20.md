# Giao diện còn tồn đọng, quét ngày 20/12/2026

Nguồn: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/report.md` (144 màn chứng từ có dòng hàng và form danh mục, xem và sửa, 1440/1024/768/390, giao diện sáng) và bản tối ở 1440 (`2026-12-20-narrow2-dark`). Ghi lại để làm sau khi đẩy lên; các màn này nằm ngoài đợt Kho và Mua hàng, chưa sửa.

Ảnh có ghi "chỉ trên đĩa" nằm trong thư mục `shots/` cạnh báo cáo, không có trong git.

## Phần Bán hàng và Sản xuất (phiên khác đang sửa, chỉ liệt kê)

### rec:salesOrder:approved

- Tab Chứng từ1, 1440, 390px, xem: Chip trạng thái "Đã huỷ" nằm trong thân, phải ở đầu trang cạnh tên (luật 1, 17). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-salesorder-approved/view-ch-ng-t-1-1440-light-chipinbody.png`

Hai dòng "không thấy khung bản ghi" của `rec:bom:approved` và `rec:workOrder:approved` ở màn cảm ứng là máy quét chạm nhầm ô chọn, không phải lỗi thật: chạm vào số định mức hoặc số lệnh ở danh sách 390 mở bản ghi bình thường (đã thử 20/12/2026).

Không đo được ở lượt này: `rec:quotation`, `rec:salesOrder` và `rec:workOrder` bản nháp không mở được chế độ sửa (không có nút Sửa); `rec:bom:approved` và `rec:workOrder:approved` ở màn cảm ứng không thấy khung bản ghi sau khi mở.

## Các màn ngoài đợt (kế toán, thiết lập, khác)

### rec:journalEntry:draft

Lỗi 400 ở console: nguyên nhân là yêu cầu `GET /api/accounting/ledger/preview/journalEntry/<id>` của một bút toán nháp lệch Nợ/Có 600.000; máy chủ trả `ACCOUNTING_JE_UNBALANCED` (đúng nghiệp vụ). Không do đợt Kho và Mua hàng. Cách sửa sau này: màn không gọi xem trước khi tổng Nợ khác tổng Có.

- Tab Định khoản2, 1440, 1024, 768, 390px, soạn: (nghi) Tab "Bút toán" không nói số đếm. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-journalentry-draft/edit-nh-kho-n2-1440-light-tabs.png`
- Tab Định khoản2, 768px, soạn: Tiêu đề và chip trạng thái không nằm trên một dòng: lệch đỉnh 17px (luật 36: từ 480px phải một dòng). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-journalentry-draft/edit-nh-kho-n2-768-light-narrowhead.png`
- Tab Định khoản2, 1440, 768px, soạn: Lỗi console: Failed to load resource: the server responded with a status of 400 (Bad Request).

### rec:accountingDimensionFilter:view

- Tab Thông tin, 390px, xem: Chip trạng thái "Ngừng dùng" nằm trong thân, phải ở đầu trang cạnh tên (luật 1, 17). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-accountingdimensionfilter-view/view-th-ng-tin-390-light-chipinbody.png`

### rec:accountingPeriod:view

- Tab Thông tin, 1440, 390px, xem: (nghi) Số/ngày "12/12/2026" in 2 lần (nghi trùng): "12/12/2026" và "12/12/2026" [vị trí 2: div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-printedtwice.png`

### rec:autoRepeat:view

- Tab Lịch dự kiến, 390px, xem: (nghi) Số/ngày "30/12/2026" in 2 lần (nghi trùng): "Thứ Tư, 30/12/2026" và "30/12/2026" [vị trí 2: section[data-slot=record-block] > dl.grid > dd.flex > span.tabular-nums]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-autorepeat-view/view-l-ch-d-ki-n-390-light-printedtwice.png`
- Tab Thông tin, 1440px, xem: Cột phải chỉ có 1 khối, dưới trống 71% chiều cao (luật 27: trên 60%). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-autorepeat-view/view-th-ng-tin-1440-light-emptycolumn.png`

### rec:financialReportTemplate:edit

- Tab Thông tin, 1440, 390px, soạn: (nghi) Số/ngày "1.000" in 2 lần (nghi trùng): "-1.000" và "(1.000)" [vị trí 2: button[data-slot=toggle-group-item]]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-printedtwice.png`
- Tab Thông tin, 1440px, soạn: Chuột: điều khiển cao 44px, phải là 32/28/24px (×44). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-controlheights.png`

### rec:journalEntry:approved

- Tab Bút toán2, 390px, xem: (nghi) Số/ngày "41111" in 2 lần (nghi trùng): "41111 Cổ phiếu phổ thông có quyền biểu quyết" và "41111 Cổ phiếu phổ thông có quyền biểu quyết" [vị trí 2: button[data-slot=allow-value] > span.min-w-0]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-journalentry-approved/view-b-t-to-n2-390-light-printedtwice.png`

### rec:paymentEntry:approved

- Tab Bút toán3, 390px, xem: (nghi) Số/ngày "1121" in 2 lần (nghi trùng): "1121 Tiền gửi ngân hàng Vietcombank" và "1121" [vị trí 2: div[data-slot=read-value] > b.font-semibold]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-paymententry-approved/view-b-t-to-n3-390-light-printedtwice.png`

### rec:subscription:edit

- Tab Thông tin, 1440px, soạn: (nghi) Số/ngày "03/12/2026" in 2 lần (nghi trùng): "03/12/2026 đến 02/01/2027" và "03/12/2026" [vị trí 2: section[data-slot=record-block] > dl.grid > dd.flex > span.tabular-nums]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-subscription-edit/edit-th-ng-tin-1440-light-printedtwice.png`
- Tab Thông tin, 1440, 1024, 768, 390px, soạn: Chip trạng thái "Ngừng dùng" nằm trong thân, phải ở đầu trang cạnh tên (luật 1, 17). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-subscription-edit/edit-th-ng-tin-1440-light-chipinbody.png`
- Tab Hoá đơn, 390px, soạn: Chip trạng thái "Quá hạn" nằm trong thân, phải ở đầu trang cạnh tên (luật 1, 17).
- Tab Thông tin, 1440, 1024, 768, 390px, soạn: Chữ gợi ý "Ngừng dùng" bị cắt trong ô chọn (rộng 358px trong ô 252px) ở 1440px: rút còn "Chọn" hoặc cho ô rộng thêm. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-subscription-edit/edit-th-ng-tin-1440-light-placeholdercut.png`
- Tab Thông tin, 1440px, soạn: Cột phải chỉ có 1 khối, dưới trống 66% chiều cao (luật 27: trên 60%). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-subscription-edit/edit-th-ng-tin-1440-light-emptycolumn.png`

### rec:subscription:view

- Tab Thông tin, 1440, 1024, 768, 390px, xem: (nghi) Số/ngày "03/12/2026" in 3 lần (nghi trùng): "03/12/2026" và "03/12/2026 đến 02/01/2027" [vị trí 2: section[data-slot=record-block] > dl.grid > dd.flex > span.tabular-nums]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-subscription-view/view-th-ng-tin-1440-light-printedtwice.png`
- Tab Hoá đơn, 1440px, xem: (nghi) Số/ngày "03/12/2026" in 2 lần (nghi trùng): "03/12/2026 đến 02/01/2027" và "03/12/2026" [vị trí 2: section[data-slot=record-block] > dl.grid > dd.flex > span.tabular-nums].
- Tab Thông tin, 768, 390px, xem: (nghi) Số/ngày "4 179" in 2 lần (nghi trùng): "[e2e] Khách remove4 1796257803446" và "[e2e] Gói remove4 1796257837834" [vị trí 2: a[data-slot=record-link]]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-subscription-view/view-th-ng-tin-768-light-printedtwice.png`
- Tab Hoá đơn, 390px, xem: (nghi) Số/ngày "03/12/2026" in 3 lần (nghi trùng): "03/12/2026 đến 02/01/2027" và "03/12/2026 đến 02/01/2027" [vị trí 2: section[data-slot=record-block] > dl.grid > dd.flex > span.tabular-nums].
- Tab Hoá đơn, 390px, xem: Chip trạng thái "Quá hạn" nằm trong thân, phải ở đầu trang cạnh tên (luật 1, 17). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-subscription-view/view-ho-n-390-light-chipinbody.png`
- Tab Thông tin, 1440px, xem: Cột phải chỉ có 1 khối, dưới trống 66% chiều cao (luật 27: trên 60%). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-subscription-view/view-th-ng-tin-1440-light-emptycolumn.png`

### rec:taxRule:edit

- Tab Thông tin, 1440, 390px, soạn: Chip trạng thái "Ngừng dùng" nằm trong thân, phải ở đầu trang cạnh tên (luật 1, 17). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-taxrule-edit/edit-th-ng-tin-1440-light-chipinbody.png`
- Tab Thông tin, 390px, soạn: Chữ gợi ý "Ngừng dùng" bị cắt trong ô chọn (rộng 308px trong ô 266px) ở 390px: rút còn "Chọn" hoặc cho ô rộng thêm (×2). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-taxrule-edit/edit-th-ng-tin-390-light-placeholdercut.png`

### rec:taxRule:view

- Tab Thông tin, 1440, 390px, xem: (nghi) Số/ngày "59969" in 3 lần (nghi trùng): "[e2e] Thuế 8% 390-59969" và "[e2e] Khách thuế B 390-59969" [vị trí 2: a[data-slot=record-link]]. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-taxrule-view/view-th-ng-tin-1440-light-printedtwice.png`

### rec:maintenanceTeam:view

- Tab Thông tin, 1440px, xem: Hàng thấp nhất của bảng cao 40px mà không có chữ xuống dòng, luật 32px. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-maintenanceteam-view/view-th-ng-tin-1440-light-rowsize.png`

### rec:paymentEntry:draft

- Tab Phân bổ1, 1440, 1024px, soạn: Ô số chứa chữ "15/02/2026" ở 1440px: ô số chỉ chứa số. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-paymententry-draft/edit-ph-n-b-1-1440-light-numbertext.png`

### rec:autoRepeat:edit

- Tab Thông tin, 1440px, soạn: Cột phải chỉ có 1 khối, dưới trống 71% chiều cao (luật 27: trên 60%). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-autorepeat-edit/edit-th-ng-tin-1440-light-emptycolumn.png`

### rec:salesInvoice:approved

- Tab Thanh toán0, 390px, xem: Tab đang chọn trống, thân cao 32px mà không có câu "chưa có …" (luật 31). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-salesinvoice-approved/view-thanh-to-n0-390-light-blanktabbody.png`
- Tab Dòng hàng1, 768px, xem: Tiêu đề và chip trạng thái không nằm trên một dòng: lệch đỉnh 24px (luật 36: từ 480px phải một dòng). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-salesinvoice-approved/view-d-ng-h-ng1-768-light-narrowhead.png`

### rec:accountingPeriod:edit

- Tab Thông tin, 1440px, soạn: Chuột: điều khiển cao 34px, phải là 32/28/24px. Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-accountingperiod-edit/edit-th-ng-tin-1440-light-controlheights.png`

### rec:maintenanceTeam:edit

- Tab Thông tin, 1440px, soạn: Chuột: điều khiển cao 34px, phải là 32/28/24px (×2). Ảnh: `storage/ui-workflow/ui-audit/2026-12-20-narrow2-light/shots/rec-maintenanceteam-edit/edit-th-ng-tin-1440-light-controlheights.png`

### rec:bankAccountBalance:edit

- Tab Thông tin, 1440px, soạn: hộp Cấu hình cột không mở được từ nút cấu hình (data-table).
