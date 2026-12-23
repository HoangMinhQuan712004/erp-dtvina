# Bán hàng — màn hình và trạng thái

> **Phạm vi (chủ dự án 2026-12-22):** bố cục trong tệp này chỉ đúng cho bản đủ. Dự án đóng `fullEntry` theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md) và các mẫu ghi ở đó, ở cả màn nhập lẫn màn xem. Luồng, trạng thái và luật nghiệp vụ đúng cho cả hai bản.

Danh sách màn của lõi Bán hàng, theo cách mô tả của [mua-hang-ui.md](mua-hang-ui.md). Đặc tả trường ở [ban-hang-fields/](ban-hang-fields/); luồng và luật ở [ban-hang.md](ban-hang.md). Mẫu HTML sẽ đặt ở `docs/design/mockups/ban-hang/`, mở bằng `?s=<trạng thái>`, ảnh ở `storage/ui-workflow/ban-hang/mau/`, bốn khổ 1440 / 1024 / 768 / 390, **mặc định vẽ bản tắt Kế toán**. Mọi bảng theo `record-layout.md` (cột "Số lượng" và "ĐVT" tách riêng, §22b; dòng có nhiều thông tin hơn cột theo `line-details.md`); lọc, cột, chiều rộng theo DataTable chung; điện thoại: danh sách thành thẻ (`renderCard`).

Cách đọc: mỗi màn ghi Đến để làm gì, Khuôn (có sẵn trong Mua hàng hay phải vẽ mới), Trạng thái (`?s=`), và chỗ khác Mua hàng.

## 1. Danh sách màn

| # | Màn | Đợt | Khuôn | Cần vẽ mẫu mới |
| --- | --- | --- | --- | --- |
| 1 | Trang chủ Bán hàng | 1 | Trang chủ Mua hàng (ô số + "Cần chú ý") | Có (ô khác) |
| 2 | Báo giá: danh sách, biểu mẫu | 1 | khuôn bốn danh sách Mua hàng; biểu mẫu = khuôn Đơn mua | Có (biểu mẫu có lý do mất, hết hạn) |
| 3 | Đơn bán hàng: danh sách, biểu mẫu | 1 | khuôn Đơn mua, tiến độ hai thanh | Có (hai thanh Giao / Hoá đơn, "Tạo ▾" ba đích) |
| 4 | Phiếu giao hàng: danh sách, biểu mẫu | 2 | khuôn Phiếu nhận hàng | Có (bản điện thoại cho người giao/kho; khối vận chuyển) |
| 5 | Hoá đơn bán | 3 | hoá đơn bán hiện có + khuôn hoá đơn mua nối chuỗi | Một phần (khối hoá đơn điện tử, hộp "lập sau ngày giao", bản `plain`) |
| 6 | Lấy dòng từ | 1–3 | `purchasing/invoice/sources.tsx` | Không |
| 7 | Tab Liên kết | 1–4 | `purchasing/links-tab.tsx` | Không |
| 8 | Trả hàng bán | 4 | `purchasing/return/` | Không (ghép lại) |
| 9 | Công nợ phải thu | 5 | `purchasing/payables/` | Vẽ lại dữ liệu khách (nhóm tuần, quá hạn) |
| 10 | Thu tiền | 5 | `purchasing/pay/` + màn phiếu thu `/sales/receipts` | Có (gợi ý hoá đơn, thu trước, cấn trừ hoá đơn trả) |
| 11 | Khách hàng (danh sách, hồ sơ, hạn mức) | 0 | khuôn Nhà cung cấp | Không |
| 12 | Thiết lập bán hàng | 0 | khuôn Thiết lập mua hàng | Một phần (nhóm cờ dài hơn) |
| 13 | Nhóm ngành tính thuế, Địa điểm kinh doanh | 6 | danh mục có sẵn (Kho) | Không |
| 14 | Hàng đang gửi bán | 7 | danh sách chung | Không |
| 15 | In: 02-VT, Báo giá, Đơn bán | 1–2 | mẫu in có sẵn | Mẫu Word mới |

Thanh điều hướng: nhóm "Bán hàng" thêm mục Báo giá, Đơn bán, Phiếu giao, Hoá đơn, Trả hàng, Công nợ phải thu, Thu tiền, Khách hàng; mục ẩn khi công tắc tương ứng tắt (`salesQuotes`, `salesOrdering`, Kho) hoặc không có quyền.

## 2. Mô tả từng màn

### 2.1 Trang chủ Bán hàng
Đến để biết hôm nay có gì cần làm: đơn chờ giao, đơn chờ lập hoá đơn, phiếu giao chưa lập hoá đơn quá N ngày (cảnh báo NĐ254 Điều 9), công nợ quá hạn, báo giá sắp hết hạn, đơn vượt hạn mức đang chờ duyệt. Mỗi ô là số và bấm vào mở danh sách đã lọc. Trạng thái: `?s=ok`, `?s=empty` (mới thiết lập), `?s=warn` (nhiều cảnh báo), `?s=noStock` (Kho tắt: ẩn ô giao), `?s=noQuotes`.

### 2.2 Báo giá
Danh sách lọc theo trạng thái (Nháp, Mở, Đã đặt một phần, Đã đặt hàng, Mất, Hết hạn, Đã huỷ). Biểu mẫu: khách (nút "Tạo khách ngay"), ngày, có hiệu lực đến, dòng hàng, thuế, tổng, nút "Tạo ▾ Đơn bán hàng" khi Mở; lệnh "Đánh dấu mất" mở hộp chọn lý do. Trạng thái: `?s=draft|open|partial|ordered|lost|expired|cancelled|foreign` (ngoại tệ).

### 2.3 Đơn bán hàng
Danh sách có hai thanh nhỏ Giao / Hoá đơn. Biểu mẫu: đầu phiếu, dòng, tab Liên kết, tab Nhật ký; nút "Tạo ▾" gồm Phiếu giao (ẩn khi Kho tắt), Hoá đơn bán, Thu tiền; lệnh Tạm giữ, Đóng, Mở lại, Sửa đơn (hộp sửa dòng sau duyệt). Trạng thái: `?s=draft|toDeliverBill|toDeliver|toBill|completed|onHold|closed|cancelled|creditBlocked` (vượt hạn mức: thanh đỏ + lý do + chỉ vai trò `creditController` thấy nút "Vẫn duyệt"), `?s=skipDelivery` (toàn dịch vụ).

### 2.4 Phiếu giao hàng
Danh sách theo kho và ngày. Biểu mẫu: kho xuất, khối vận chuyển (đơn vị, tài xế, biển số, số vận đơn), dòng có lô/sê-ri (bảng con hoặc ngăn bên theo `line-details.md`); nút "Tạo ▾ Hoá đơn bán", "Trả hàng"; in 02-VT. **Bản điện thoại đủ dùng cho người giao**: danh sách phiếu hôm nay, mở phiếu, quét lô/sê-ri nếu có, nút "Đã giao". Trạng thái: `?s=draft|toBill|partBilled|completed|returned|returnNote|closed|cancelled|noStock` (thiếu tồn), `?s=consignment` (đợt 7).

### 2.5 Hoá đơn bán
Mở rộng màn hoá đơn bán hiện có: dòng "Theo đơn bán / phiếu giao", nút "Lấy dòng từ"; khối **Hoá đơn điện tử** (trạng thái, ký hiệu mẫu số, ký hiệu, số, mã cơ quan thuế, thời điểm lập; chưa nối nên hiển thị "Chưa nối nhà cung cấp"); hộp cảnh báo "Hoá đơn lập sau ngày giao N ngày"; bản `plain` (không bảng thuế, chú thích "Công ty nộp GTGT trực tiếp: hoá đơn bán hàng"); công tắc "Kiêm xuất kho" khi Kho bật. Trạng thái: `?s=draft|submitted|partPaid|paid|overdue|return|plain|updateStock|lateInvoice|einvoice`.

### 2.6 Trả hàng bán
Hai điểm vào (phiếu giao, hoá đơn). Ô số lượng trả mặc định 0, gõ số dương, thông báo "đã giao N, đã trả M, còn trả được K"; chọn lý do; hiển thị bút toán dự kiến chỉ khi Kế toán bật. Trạng thái: `?s=fromDelivery|fromInvoice|priceOnly|exceeds`.

### 2.7 Công nợ phải thu và Thu tiền
Công nợ: khuôn payables, nhóm theo tuần tới hạn và quá hạn, tổng đầu trang, nút "Thu tiền" ở dòng, xuất Excel. Thu tiền: chọn khách → danh sách hoá đơn còn nợ với ô "Thu" mặc định đủ, "Thu hết", cấn trừ hoá đơn trả, khoản dư thành "thu trước"; thu trước theo đơn từ nút ở đơn bán. Trạng thái: `?s=ok|overdue|foreign|advance|refund|empty`.

### 2.8 Khách hàng và hạn mức
Khuôn Nhà cung cấp: hồ sơ khách, tab Hạn mức (`credit_limit`, `overdue_billing_threshold`, `bypassCreditLimitCheck`, bỏ qua kiểm đơn/phiếu theo khách), tab Công nợ, tab Liên kết, tab Nhật ký. Trạng thái: `?s=ok|overLimit`.

### 2.9 Thiết lập bán hàng
Gồm các cờ ở [dot-0-nen.md](ban-hang-fields/dot-0-nen.md) §2 chia nhóm: Chuỗi chứng từ (`soRequired`, `dnRequired`, `skipDeliveryNoteForServiceItems`), Giá (`maintainSameRate`, `validateSellingPrice`, `allowNegativeRates`), Báo giá, Vượt mức (`overDeliveryAllowance`, `overBillingAllowance`, vai trò), Hạn mức (`creditController`). Mỗi cờ có chú thích tiếng Việt kèm nghĩa; lưu bằng thanh lưu hiện sau lần đổi đầu tiên (không bật chế độ sửa).

## 3. Màn thật sự mới, cần vẽ mẫu

1. Trang chủ Bán hàng (ô đơn chờ giao / chờ lập hoá đơn, "Cần chú ý").
2. Biểu mẫu Báo giá (hiệu lực, mất, hết hạn, đặt một phần).
3. Biểu mẫu Đơn bán hàng (hai thanh tiến độ, "Tạo ▾" ba đích, Sửa đơn, thanh vượt hạn mức).
4. Phiếu giao hàng, **kèm bản 390 cho người giao/kho** (chạm to, lô/sê-ri).
5. Khối hoá đơn điện tử, hộp "lập sau ngày giao", bản `plain` trên hoá đơn bán.
6. Thu tiền gợi ý (cấn trừ hoá đơn trả, thu trước).
7. Công nợ phải thu (vẽ lại dữ liệu khách; khuôn sẵn).
8. Nhóm cờ dài trong Thiết lập bán hàng.

Phần còn lại ghép từ khuôn Mua hàng, không vẽ mới.

## 4. Quy tắc cho mọi màn

- Tắt Kế toán: ẩn trường kế toán (TK, trung tâm chi phí), hiển thị bút toán dự kiến chỉ khi bật; tắt Kho: ẩn ô kho, lô, sê-ri, tồn.
- Không dấu chấm ngăn thông tin, không viền một cạnh, cột kẻ dọc mảnh, trạng thái màu sáng, thuật ngữ ERP có chú giải tiếng Việt; không nút "Sửa" mở chế độ sửa.
- Kiểm 1440 / 1024 / 768 / 390 có chạm.
