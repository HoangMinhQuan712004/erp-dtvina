# Bán hàng đợt 7 — Hàng gửi bán (TK 157)

Tuỳ chọn, làm sau cùng; không chặn chuỗi chính. Thêm cờ **"Gửi bán / ký gửi"** ở Phiếu giao hàng: hàng đã xuất kho nhưng chưa chuyển quyền sở hữu nên chưa phải giá vốn. Cần Kho bật. Chạy sau đợt 2 và 3, song song mọi đợt khác.

Luật: TT99 TK 157 (`tt99/congbao/59637-1-20251567-156899.txt:1335-1395`): xuất kho gửi Nợ 157 / Có 155,156; khi xác định đã bán: Nợ 111,112,131 / Có 511 / Có 333, đồng thời Nợ 632 / Có 157 (:1368-1388). TT133 Điều 29 (`tt133/tt133full.txt:1582-1620`): Bên Có gồm trị giá hàng gửi bị khách trả lại. TT133 §1.5.11 (:4158-4165): hàng gửi bán đại lý không ghi doanh thu. NĐ254/2026: phiếu xuất kho gửi bán đại lý (`mua-hang/nd254-2026.txt:123`).

ERPNext không có TK 157; đây là phần luật VN thắng.

## 1. Trường

| cột | bảng | nhãn | kiểu | ghi chú |
| --- | --- | --- | --- | --- |
| `isConsignment` | `deliveryNotes` | Gửi bán / ký gửi | boolean | mặc định không; đã khai ở đợt 2 §1; không đổi sau duyệt |
| `consignee` | `deliveryNotes` | Bên nhận gửi | link khách/đại lý | bắt buộc khi `isConsignment` |
| `consignmentSoldQty` | `deliveryNoteItems` | Đã xác định bán | decimal | máy |
| `consignmentReturnedQty` | `deliveryNoteItems` | Đã nhận lại | decimal | máy |

## 2. Quy trình

Khi `isConsignment`: phiếu giao ghi xuất kho như thường nhưng **chuyển sang kho gửi bán** logic của cùng kho (không tạo kho riêng): hàng chưa được tính giá vốn. Mỗi lần khách xác nhận bán, lập hoá đơn bán từ phiếu giao (đợt 3) → `consignmentSoldQty` tăng. Khách trả lại hàng chưa bán dùng phiếu giao trả (đợt 4) → `consignmentReturnedQty` tăng.

Số còn gửi = `qty − consignmentSoldQty − consignmentReturnedQty`; hiện ở danh sách "Hàng đang gửi bán".

## 3. Ghi sổ

| Lúc | Nợ | Có | Số tiền |
| --- | --- | --- | --- |
| Duyệt phiếu giao `isConsignment` | 157 | 155/156 | giá vốn × `stockQty` (thay cho Nợ 632) |
| Lập hoá đơn từ phiếu gửi bán (xác định bán) | 632 | 157 | giá vốn phần bán |
| Hoá đơn đó (như đợt 3) | 131 | 511, 3331 | |
| Nhận lại hàng chưa bán | 155/156 | 157 | giá vốn hàng nhận lại (TT133 Điều 29 Bên Có) |

Kiểm kê định kỳ: không bút toán trong kỳ (như phiếu giao thường); 157 chỉ ghi ở chế độ kê khai thường xuyên.

Hiện chưa tìm được điều khoản về lập hoá đơn lúc xuất kho gửi bán đại lý ngoài phiếu xuất kho ở nd254-2026.txt:123; chưa có nguyên văn, ghi cần xác minh.

## 4. Luật kiểm

| Mã | HTTP | Khi nào |
| --- | --- | --- |
| `SALES_CONSIGNEE_REQUIRED` | 400 | gửi bán thiếu bên nhận |
| `SALES_CONSIGNMENT_NO_INVOICE_YET` | cảnh báo | lập hoá đơn cho hàng chưa xác định bán |
| `SALES_CONSIGNMENT_OVERSOLD` | 400 | bán + nhận lại vượt số gửi |
| `SALES_CONSIGNMENT_LOCKED` | 409 | đổi `isConsignment` sau duyệt |

## 5. Ví dụ số

Gửi 20 cái giá vốn 100.000 cho đại lý: Nợ 157 / Có 156 = 2.000.000 (không 632, không 511). Đại lý báo bán 12 cái, giá bán 150.000: hoá đơn 12 cái: Nợ 131 1.800.000 / Có 511 1.800.000 (và thuế); Nợ 632 / Có 157 = 1.200.000. Nhận lại 3 cái: Nợ 156 / Có 157 = 300.000. Còn gửi 5 cái, 157 dư 500.000.

## 6. Migration

`202612240800_sales_consignment.ts` (up/down): cột `consignee`, `consignmentSoldQty`, `consignmentReturnedQty`; `isConsignment` đã có từ đợt 2 nếu đã thêm, nếu chưa thì thêm ở đây; chỉ mục `deliveryNotes (isConsignment, customer)`.

## 7. Test

- Ví dụ §5 theo hai chế độ TT99 / TT133; kê khai thường xuyên và định kỳ.
- Bán vượt số gửi; đổi cờ sau duyệt.
- Tắt Kế toán: máy tự điền 157.
- Migration up/down.

## 8. Cần điều phối quyết

1. Làm đợt này ngay hay để sau (phạm vi chủ chỉ nói "TK 157 nếu cần"); đề xuất để sau khi có khách thật cần.
