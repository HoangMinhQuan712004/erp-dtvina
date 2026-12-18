# Kế hoạch làm trọn phân hệ Kho

Trạng thái: **đang làm**. Ngày 15/12/2026 chủ dự án quyết: "làm kho trước, bán hàng để sau, làm cho trọn vẹn". Phạm vi và
thứ tự lấy từ [kho-tron-ven.md](kho-tron-ven.md). Phiên điều phối chỉ giao việc và rà kết quả; mọi việc code do phiên con
làm.

## Luật giao việc

Giữ nguyên các luật của [accounting-plan.md](accounting-plan.md):

- Đúng và đủ trường của ERPNext. Mỗi điểm kiểm trong mã nguồn ERPNext, không tự thêm nút hay luồng.
- Một việc một phiên con, ngữ cảnh mới, lời giao bằng tiếng Việt. Phiên con không sinh phiên con.
- Tối đa 3 phiên con cùng lúc.
- Lệnh nặng chạy qua `flock /tmp/erp2-heavy.lock`, từng lệnh một.

Riêng phần này, hai luật đứng trên ERPNext:

1. **Luật Việt Nam.** Gồm Thông tư 99/2025 và Thông tư 133/2016 (tài khoản 151 đến 158, 632, chứng từ và sổ kho), chuẩn
   mực kế toán số 02 về hàng tồn kho, và Luật Kế toán. Chỗ nào luật khác ERPNext thì theo luật. Ví dụ: luật có cách tính
   giá vốn mà ERPNext không có. Mọi điểm luật phải đối chiếu từng chữ với nguyên văn, không lấy bản tóm tắt.
2. **Hai chế độ kế toán.** Tài khoản kho của Thông tư 99 và Thông tư 133 khác nhau. Tài khoản mặc định đi theo
   `<chart>.masters.json` hoặc `.defaults.json` của từng chế độ.

Kiến trúc: theo `.agents/rules/architecture.md` (chạy được với 2 tiến trình trở lên) và `.agents/rules/performance.md`
(sổ kho lớn). Màn hình theo `record-layout.md`, `line-details.md` và luật giao diện. Duyệt mẫu trước khi build.

## Các bước

| #  | Việc | Ai | Phụ thuộc |
| -- | -- | -- | -- |
| KL | Đối chiếu luật: cách tính giá trị hàng tồn kho, tài khoản kho của hai chế độ và bút toán của từng nghiệp vụ, chứng từ và sổ kho (mẫu, cột, chữ ký) theo TT99 và TT133. Chép nguyên văn kèm vị trí trong văn bản | Sonnet medium, điều phối soát lại từng dòng | |
| KS | Đặc tả từ mã nguồn ERPNext: sổ cái kho, tồn theo kho, cách tính giá vốn, bút toán kho, tính lại giá vốn, khoá sổ kho, phiếu kho, kiểm kê, thiết lập kho, ô kho trên mặt hàng, kho và công ty. Ghi bảng trường, luật kiểm, thứ tự ghi sổ, khoá đồng thời, chỉ mục | Sonnet medium | |
| KD | Thiết kế màn hình: danh sách và màn chứng từ kho, sổ kho, tồn kho, trang chủ Kho, thiết lập. Có ảnh mẫu, duyệt trước | Opus high | KS |
| K1 | Server lõi: bảng, migration, sổ cái kho, tồn, giá vốn, bút toán, tính lại, khoá sổ, cờ quản lý kho, tài khoản kho theo chế độ | Sonnet medium | KL, KS |
| K2 | Phiếu kho (nhập, xuất, chuyển), kiểm kê và tồn đầu kỳ, quy trình, mẫu in theo Thông tư | Sonnet medium | K1, KD |
| K3 | Báo cáo kho, so giá trị kho với sổ cái, trang chủ Kho | Sonnet medium | K1, KD |
| K4 | Phiếu nhận hàng, phiếu giao hàng, cập nhật kho trên hoá đơn, trả hàng, phân bổ chi phí mua, kèm Đơn mua | Sonnet medium | K2 |
| K5 | Quy đổi đơn vị theo mặt hàng, mã vạch, mức đặt hàng lại, yêu cầu vật tư | Sonnet medium | K2 |
| K6 | Lô, số sê-ri, hạn dùng, truy vết | Sonnet medium | K2 |
| K7 | Giữ hàng, soạn hàng, đóng gói, giao vận, biến thể, kiểm tra chất lượng, chiều kho | Sonnet medium | K4 |
| H… | Kiểm trên trình duyệt ở 1440, 1024, 768, 390 sau mỗi bước có giao diện | Haiku | |

## Nguồn

- Văn bản luật đã tải: `storage/legal-sources/` (xem README trong đó).
- ERPNext: container `erpnext-dev-bench-1`, thư mục `/home/frappe/frappe-bench/apps/erpnext/erpnext/stock` và
  `.../controllers`.

## Nhật ký

- 15/12: lập kế hoạch, giao KL và KS. KS xong (docs/design/kho-fields/), điều phối chốt D1–D9 ở k1-loi.md mục 10 (bỏ LIFO; bình quân cuối kỳ tính chung các kho, chốt theo tháng; đổi phương pháp chỉ từ đầu năm tài chính). Giao KD (Opus high).
- 15/12: chủ dự án: "làm đầy đủ theo thông tư". KL xong (storage/ui-workflow/kho/luat/), điều phối soát các câu chính (phương pháp TT99 mục 9, TT133 khoản 8 và Điều 28, kiểm kê định kỳ TT133 Điều 22 khoản 12, TT99 khoản 13; TT99 không có 611/631). Ghi 10b, 10c vào k1-loi.md. Giao KS2 (đặc tả đủ cách tính giá và kiểm kê định kỳ).
- 15/12: KS2 xong (k1-phuong-phap.md); điều phối chốt Q1–Q12 ở mục 8 (S1 cho chi phí chuẩn). Thứ tự: K1a lõi → K1b các cách tính còn lại → K2 → K1c kiểm kê định kỳ + đích danh/lô. Giao K1a.
- 15/12: K1b xong phía server (chưa commit): bình quân cuối kỳ, giá bán lẻ, chi phí chuẩn, giá hạch toán; lệnh chốt giá cuối kỳ (xem trước, chạy nền, mở lại); đổi phương pháp từ đầu niên độ; route `/api/stock/valuation`; 27 test xanh. Quy tắc ở .agents/rules/stock.md. Chưa nối: giá hàng bán trả lại (K4), thông báo xong, tên hành động nhật ký ở client.
- 15/12: K2s xong phía server (chưa commit): phiếu kho (nhập, xuất, chuyển một và hai bước), kiểm kê, tồn đầu kỳ, loại phiếu kho; quy trình Nháp → Đã duyệt → Đã huỷ; quyền; số liệu màn hình; 15 test mới (TT99 và TT133) xanh. Quy tắc ở .agents/rules/stock.md mục K2s. Còn: giao diện, mẫu in, quy đổi đơn vị (K5).
- 16/12: K2u (giao diện phiếu kho, kiểm kê, thiết lập, cuối kỳ, mặt hàng) và K2p (mẫu in) xong, commit b1347456, lên staging. Giao K1c (lô đích danh, kết chuyển cuối kỳ) và K3 (sổ kho, sổ theo thông tư, tồn kho, so sổ cái, trang chủ Kho).
- 18/12: chủ nhắc phải xong phiếu giao hàng và mọi phần Kho còn nợ (mã vạch, sê-ri, hạn dùng, biến thể, kiểm tra chất lượng, nối kho với tài sản, chốt giá quý/năm). Đặc tả xong: kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, k7-chat-luong-chot-ky-tai-san.md. Thứ tự: Mua hàng lưu xong → chốt giá quý/năm (trước phần hộ của Loại công ty) → K5–K7 vẽ mẫu rồi dựng, chạy song song với Loại công ty → phiếu giao hàng làm ở đợt đầu Bán hàng, dùng sẵn sê-ri, lô, mã vạch, kiểm tra chất lượng. Lệnh đổi phương pháp đã bỏ theo quyết định của chủ.
