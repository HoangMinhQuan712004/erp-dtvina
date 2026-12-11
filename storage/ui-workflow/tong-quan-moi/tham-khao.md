# Tham khảo cho Tổng quan mới (2026-12-11)

## MISA AMIS Kế toán (ảnh công khai trên trang trợ giúp, không đăng nhập)

| Mẫu | Ảnh | Học được |
| --- | --- | --- |
| [Phân hệ Kho, tab Quy trình](https://helpact.misa.vn/kb/chuyenvattu_hanghoa_giuacackhonoibo/) | ![](tham-khao/misa-kho-quy-trinh.png) | Bước là biểu tượng lớn có tên bên dưới, không đóng khung; một trục ngang, khoảng cách đều; đọc lướt là hiểu. |
| [Phân hệ Mua hàng, tab Quy trình](https://helpact.misa.vn/kb/giai-thich-y-nghia-va-cac-chuc-nang-co-trong-phan-he-mua-hang/) | ![](tham-khao/misa-mua-quy-trinh.png) | Sơ đồ nằm trong một thẻ có tiêu đề nghiệp vụ, nhiều khoảng thở, mỗi bước một lần. Cột báo cáo và dải danh mục của MISA thì chủ đã bỏ, không lấy. |

## ERPNext trên máy này (cổng 8090)

| Màn | Ảnh | Học được |
| --- | --- | --- |
| Kế toán | ![](tham-khao/erpnext-accounting.png) | Không có sơ đồ; đầu trang là danh sách việc thiết lập, rồi biểu đồ và ô số. |
| Bán hàng | ![](tham-khao/erpnext-selling.png) | Biểu đồ, ô số, rồi một bức tường liên kết báo cáo: đúng kiểu "menu thứ hai" chủ đã chê. |
| Kho | ![](tham-khao/erpnext-stock.png) | Như trên. Không lấy gì ngoài việc xác nhận: trang chủ không nên chép lại menu. |

## Mẫu thiết kế

| Mẫu | Ảnh | Học được |
| --- | --- | --- |
| [Slash Action Center](https://www.slash.com/platform/action-center) | ![](tham-khao/slash-action.png) | Việc cần làm là một thẻ ngắn, mỗi dòng một việc, số đếm nổi bật. |
| [Finova Finance Dashboard](https://dribbble.com/shots/26390511-Finova-Finance-Dashboard-UI) | ![](tham-khao/mau-todo-widget.png) | Việc cần làm đặt ở cột phải hẹp, cạnh nội dung chính, dòng hai tầng chữ. |
| [FinancAI Finance Management](https://dribbble.com/shots/27711830-Finance-Management-Dashboard) | ![](tham-khao/mau-nexux.png) | Các thẻ cùng bo góc, cùng khoảng cách, khớp mép nhau nên trang cân. |
| [Navexa WMS](https://dribbble.com/shots/26041365-Navexa-WMS-Warehouse-Management-Dashboard) | ![](tham-khao/mau-kho-rondesign.png) | Đường nối vuông góc, mảnh, nhạt màu; các nhánh dùng chung một trục. |
| [Approvio Workflow](https://dribbble.com/shots/27243109-Approvio-SaaS-Workflow-Automation-Dashboard) | ![](tham-khao/mau-cansaas.png) | Bước quy trình là vật thể có hình, đường nối chỉ là phụ. |
| [Dribbble: finance tasks dashboard](https://dribbble.com/search/finance-tasks-dashboard), [workflow process](https://dribbble.com/search/workflow-process-dashboard) | ![](tham-khao/dribbble-todo-list.png) ![](tham-khao/dribbble-todo.png) | Xem lướt: mẫu nào cũng chia một khối chính lớn và một cột phụ. |

## Mũi tên của sơ đồ Kho (đã tìm thấy trong code)

- Nhóm mặt hàng → Mặt hàng: mặt hàng lấy mặc định từ nhóm (`server/accounting/items.ts`, `ITEM_DEFAULT_FIELDS`).
- Đơn vị tính → Mặt hàng: mặt hàng mang đơn vị, dòng hoá đơn chép lại (`server/accounting/invoice-rules.ts:582`).
- Kho → Mặt hàng: kho mặc định của mặt hàng (`server/catalogs/types.ts:566`).
- Mặt hàng → Hoá đơn mua, Hoá đơn bán: dòng hoá đơn điền từ mặt hàng (`server/accounting/invoice-rules.ts:563`).
- Mặt hàng → Tài sản: thẻ tài sản tạo theo mặt hàng (`server/accounting/asset-rules.ts:230`).

App chưa có sổ kho, nên không có bước nhập kho, xuất kho, kiểm kê.

## Mockup

`a-*.png`, `b-*.png` trong thư mục này; HTML ở `mockup/`. Dữ liệu trong ảnh là dữ liệu minh hoạ.
