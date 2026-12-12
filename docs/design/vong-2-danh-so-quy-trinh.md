# Vòng 2: Đánh số chứng từ và Quy trình duyệt (2026-12-12)

Chủ chê hai module "xấu, khó dùng". Phạm vi: mọi màn, ngăn kéo, hộp thoại của hai module. Tài liệu gốc: [lam-lai-5-module.md](lam-lai-5-module.md), mục "Vòng 2" (bố cục ở đó chỉ là gợi ý). Ảnh tham khảo: `storage/ui-workflow/vong-2-danh-so-quy-trinh/`.

## Đã mở và nhìn

| Mẫu | Ảnh | Ý lấy được |
| --- | --- | --- |
| Odoo, tài liệu Sequence (https://www.odoo.com/knowledge/article/24775) | `odoo-sequence.png` | Ảnh trong bài là MỘT danh sách mọi dãy số: Tên, Tiền tố, Số tiếp theo, Bước. Người dùng không phải chọn từng loại mới thấy số. Nhược: toàn chữ nhỏ, không có công tắc, không có màu. |
| ERPNext, Document Naming Settings (https://docs.frappe.io/erpnext/user/manual/en/document-naming-settings) | `frappe-naming-series.png` | Cách đối lập: chọn loại chứng từ rồi mới sửa ô chữ tiền tố. Chính là kiểu "chọn rồi mới thấy" chủ chê. Không theo. |
| Mobbin, Web Toggle UI (https://mobbin.com/explore/web/ui-elements/switch) | `mobbin-settings.png`, `mobbin-switch-rows.png` | Rox: bảng chiến dịch có cột công tắc ngay trong dòng, đổi tức thì. Sana: một quy trình là "Khi nào" rồi các bước đánh số trong thẻ, công tắc bật tắt cả quy trình ở đầu. Manus: danh sách thẻ, mỗi thẻ một công tắc. |
| SaaSUI, Linear settings (https://www.saasui.design/pattern/settings/linear) | `saasui-linear-settings.png` | Biểu mẫu ngắn; lựa chọn hiếm là công tắc nằm cùng dòng với nhãn, không đoạn giải thích dài; một nút chính. |
| SaaSUI, bảng cài đặt Amplitude, Arc, Arcade (https://www.saasui.design/settings-page-ui-design) | `saasui-settings-grid.png` | Cài đặt thật của nhiều sản phẩm là danh sách phẳng, mỗi dòng một đối tượng, thao tác nằm cuối dòng. |
| Linear, "Settings are not a design failure" (https://linear.app/blog/settings-are-not-a-design-failure) | `linear-blog-settings.png` | Cái hiếm dùng nên nằm đúng ngữ cảnh, tìm được bằng ô tìm; đồng ý với nguyên tắc 3. |

Dribbble, đã bấm vào từng shot và nhìn (`dribbble-shot-*.png`, chỉ thấy phần đầu trang shot):

| Shot | Ảnh | Lấy gì |
| --- | --- | --- |
| Criteria ft. Craze (Harry) | `dribbble-shot-1-approval-flow.png` | Điều kiện là các dòng "nếu / trường / giá trị". Ta giữ câu chữ vì dễ đọc hơn khi có ít điều kiện. |
| Ledgerline approval rules (Asaad Mahmood) | `dribbble-shot-2-approval-flow.png` | Thẻ kích hoạt rồi thẻ điều kiện, mỗi thẻ có biểu tượng và một dòng giải thích: dùng cho các chip bước có biểu tượng. |
| Product return reasons table (Niko V.) | `dribbble-shot-3-settings-list.png` | Công tắc trong từng dòng bảng, dòng "thêm" ở cuối: dùng cho cột Cho nhập tay. |
| Account settings for Uscreen (Danilo Tanic) | `dribbble-shot-4-settings-list.png` | Điện thoại: ô biểu tượng bên trái, giá trị bên phải: dùng cho thẻ 390. |

Không dùng được: Dribbble trang tìm (rỗng, cần JS và đăng nhập, `dribbble-approval-workflow.png`, `dribbble-numbering.png`), Behance (HTTP 403), saasframe (429, chặn bot), Land-book (kết quả tìm toàn chân trang, lạc đề), shadcn blocks (chỉ có khung dashboard chung). Ảnh các trang này vẫn nằm trong thư mục để đối chiếu. Hạn chế: ảnh sản phẩm trên các trang mẫu là ảnh thu nhỏ, chỉ đủ nhìn bố cục, không đọc được chữ.

## Chọn cho từng màn

**Đánh số, trang chính.** Một bảng cho mọi loại (Odoo, Rox): người dùng thấy số tiếp theo của mọi loại mà không bấm gì. "Cho nhập số tay" là công tắc ngay trong dòng (Rox, Manus), đổi là lưu. Số tiếp theo cỡ lớn, font mono, vì đó là việc chính cần nhìn. Loại có nhiều mẫu: dòng loại ghi "n mẫu", các mẫu thụt vào, mỗi mẫu một câu điều kiện bằng lời. Nhóm theo phân hệ có ô biểu tượng màu để dễ lướt (nguyên tắc 8). Ô tìm và nút phân đoạn Chứng từ / Danh mục nằm trên bảng; "Thêm mẫu" hỏi loại trước bằng danh sách có ô tìm, vì bảng không còn "loại đang chọn". Ở 390 mỗi loại là một thẻ: tên, công tắc, số tiếp theo. Cần một endpoint tổng hợp `GET /numbering/overview` vì 81 loại không thể gọi từng loại.

**Đánh số, ngăn mẫu, ngăn số tiếp theo, lịch sử.** Giữ ngăn đã dựng ở vòng trước (dựng số bằng mảnh, xem trước lớn), đổi cho khớp khung ngăn chung và xem lại bằng ảnh.

**Quy trình duyệt, trang một loại.** Theo Sana: công tắc "Cần duyệt" quyết định cả trang. Tắt thì chỉ còn công tắc và một dòng "Ghi sổ ngay khi lưu" (hết mâu thuẫn). Bật lần đầu thì máy tự tạo bước đầu và mở ngăn bước để sửa, vì người dùng bật là để chọn người duyệt. Sơ đồ trạng thái thành nút "Sơ đồ" mở ngăn kéo, chỉ hiện khi bật, vì nó là tài liệu tham khảo chứ không phải thứ sửa. Danh sách loại bên trái có nhãn màu "n bước" và lọc Tất cả / Đang cần duyệt (Odoo: thấy ngay cái nào đã cấu hình).

**Quy trình duyệt, các tab còn lại, ngăn bước, trường hợp, tham số, uỷ quyền, chạy.** Xét từng màn bằng ảnh, sửa chữ thừa, chữ gãy, khung lặp; chi tiết ghi ở báo cáo.

## Ảnh trước / sau theo màn

| Màn | Trước | Sau | Lấy từ |
| --- | --- | --- | --- |
| Đánh số, trang chính 1536 | `truoc-base-numbering-1536.png` | `sau-fin-1536-num.png` | Odoo (một bảng), Rox và Product return reasons (công tắc trong dòng) |
| Đánh số 1280, thanh bên đóng | `truoc-base-numbering-1280.png` | `sau-fin-1280-closed-num.png` | như trên |
| Đánh số 390 | | `sau-fin-390-num.png` | Uscreen (thẻ có ô biểu tượng) |
| Đánh số, ngăn sửa mẫu | | `sau-flow-num-6-edit-drawer-1536.png` | giữ khung ngăn chung |
| Quy trình, trang loại 1280 | `truoc-base-process-1280.png` | `sau-fin-1280-proc-purchase.png` | Sana (công tắc quyết định cả trang), Odoo (nhãn đã cấu hình) |
| Quy trình 1536 | `truoc-base-process-1536.png` | `sau-proc-diagram-1536.png` (ngăn Sơ đồ) | sơ đồ ra khỏi trang |
| Quy trình 390 | | `sau-fin-390-proc-purchase.png` | Uscreen |
| Ngăn bước | | `sau-flow-proc-3-step-drawer-1536.png` | Ledgerline (chip có biểu tượng) |

## Đối chiếu quy tắc

| Quy tắc | Kết quả |
| --- | --- |
| Không dùng "·" để ngăn thông tin | Đạt, các ô dùng khoảng cách, không dấu chấm giữa. |
| Thẻ không có viền một cạnh | Đạt. |
| Không nút hình viên thuốc | Đạt: nút vuông góc; chỉ nhãn trạng thái ("n bước", "Ngừng dùng") là viên. |
| Bảng có đường dọc mảnh giữa cột | Đạt (ảnh 1280). |
| Ô bảng căn giữa chiều cao | Đạt, không thêm `align-top`. |
| Mỗi trạng thái một màu sáng riêng | "n bước" xanh lá, "Ngừng dùng" cam (`StatusBadge`). |
| Điện thoại và máy tính bảng | 390 đã chụp và thao tác; tablet 768 và cảm ứng chưa chụp riêng. |
| Dấu "…" cuối nhãn | Sửa: bỏ khỏi các lựa chọn trong quy-trinh-duyet và lam-lai-chung-tu (test locale-no-ellipsis báo lỗi). |
| Tiếng Việt | "Không bao giờ" thành "Không đặt lại"; "Có lỗi tự động". |

## Việc người dùng làm ở đây (không bám vào dữ liệu đang có)

**Đánh số chứng từ.** Việc hay làm nhất: (1) xem số tiếp theo của một loại và biết nó có đúng không; (2) khi bắt đầu dùng, đặt tiền tố và số bắt đầu; (3) cho phép nhập số tay một loại; (4) thêm mẫu riêng cho một trường hợp (thu tiền khác chi tiền). Bảng một dòng mỗi loại giúp việc 1 và 3 không phải bấm (số lớn, công tắc ngay trong dòng) nên giữ. Việc 2 và 4 hiếm, nên nằm trong ngăn (bấm dòng) và menu ⋯, không chiếm cột. Cột "Đặt lại" giữ vì nó giải thích vì sao số quay về 1; mọi thứ khác (điều kiện, lịch sử, trạng thái dùng) chuyển vào ngăn và menu. Chưa làm: "số đã dùng mỗi dãy" cần server đếm, ghi lại là việc tiếp theo, không phải bỏ sót.

**Quy trình duyệt.** Việc hay làm nhất: (1) biết loại nào đang cần duyệt và ai duyệt; (2) đổi người duyệt của một loại; (3) bật hoặc tắt duyệt; (4) uỷ quyền khi vắng. Danh sách bên trái cho việc 1 mà không phải bấm: nhãn "n bước" và dòng nhỏ tên các bước của luồng mặc định ("Trưởng đơn vị > Kế toán trưởng"); server trả thêm `approvers` ở `GET /process/types`. Sơ đồ trạng thái không giúp việc nào trong bốn, nên nằm sau nút "Sơ đồ". Uỷ quyền: thay hai ô ngày giờ bằng 3/7/14/30 ngày vì gần như luôn là "vắng mấy ngày"; ngày giờ tự chọn chỉ hiện ở "Khác".

**Chuỗi bước gãy dòng.** Đường nối ngang bị bỏ vì khi gãy dòng nó thò ra mép. Mỗi bước mang dấu "›" dẫn tới nó, nên bước rơi xuống dòng mới mở đầu bằng "›" và không dấu nào bị bỏ lại cuối dòng. Chữ vai trò dài tự xuống dòng trong chip và có tooltip đầy đủ. Đã xem ở 1536, 1280, 1024, 768 (chạm); 390 dùng danh sách dọc có số thứ tự. Ảnh: `sau-chuoi-buoc-1280.png`, `sau-chuoi-buoc-768-cham.png`.

**Hai shot Dribbble chưa xem** (`dribbble-shot-5-numbering.png`, `-6-numbering.png`) đã xoá, không dùng làm căn cứ.
