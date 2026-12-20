# Bán hàng (lõi) — phạm vi, luồng, khác ERPNext, thứ tự đợt

Đặc tả này làm theo khuôn [mua-hang.md](mua-hang.md) (đã duyệt, đã dựng). Phạm vi chủ duyệt 19/12/2026, không thêm không bớt. Đặc tả trường theo đợt ở [ban-hang-fields/](ban-hang-fields/), màn hình ở [ban-hang-ui.md](ban-hang-ui.md). Phiên "Bán hàng vòng 0: tách khỏi Kế toán" đang làm song song (chưa commit): đợt 0 ở đây **dựa vào** vòng 0 đã xong phần manifest, API `/api/sales/*`, quyền `sales.*`, `accounting.hiddenFields`, thu tiền qua `paymentSource`.

Nguồn ERPNext: nhánh `version-15` (GitHub `frappe/erpnext`), vì container `erpnext-dev-bench-1` chạy bản 17.0.0-dev. Chỗ v17 khác v15 có ghi chú. Luật VN dẫn dạng `file:dòng` dưới `storage/legal-sources/`.

## 1. Phạm vi

Có: Báo giá → Đơn bán hàng → Phiếu giao hàng → Hoá đơn bán → Thu tiền; Trả hàng bán; công nợ khách. Mỗi chứng từ có "Tạo ▾" (tạo chứng từ kế tiếp với dòng còn lại), "Lấy dòng từ", tab Liên kết, % đã giao, % đã lập hoá đơn, trạng thái theo ERPNext, kiểm hạn mức nợ, các cờ Thiết lập bán hàng mà chuỗi dùng, chỗ chừa số và trạng thái hoá đơn điện tử (chưa nối nhà cung cấp). Chạy được khi Kế toán tắt.

Không đặc tả (để sau): quy tắc giá và khuyến mãi, đội bán và hoa hồng, liên hệ thành danh mục riêng, POS, CRM (báo giá chỉ cho khách đã có hồ sơ, không `quotation_to` Lead/Prospect), đơn khung, phiếu lắp đặt, hoá đơn tạm. Cũng bỏ: dòng số lượng 0 (đơn giá đơn vị `allow_zero_qty_*`), hàng thay thế (alternative item), phiên bản báo giá (chỉ có ở v17).

## 2. Luồng

```
Báo giá ──Tạo▾──▶ Đơn bán hàng ──Tạo▾──▶ Phiếu giao hàng ──Tạo▾──▶ Hoá đơn bán ──▶ Thu tiền
                        │                       │  ▲                     │  ▲
                        └──────Tạo▾─────────────┼──┼─▶ Hoá đơn bán ◀─────┘  │
                                                ▼  │                        │
                                          Trả hàng bán ────(từ hoá đơn)─────┘
```

Mọi bước đều tuỳ chọn như ERPNext: giao thẳng không đơn, lập hoá đơn thẳng không phiếu giao. Thiết lập `soRequired` / `dnRequired` (mặc định không) bắt buộc đi đúng chuỗi, khách có cờ riêng để bỏ qua (`so_dn_required`, sales_invoice.py:1205).

Con số theo dõi mỗi đơn: `progressDelivered` (% đã giao) và `progressInvoiced` (% đã lập hoá đơn). Trạng thái hiển thị suy ra từ trạng thái quy trình và hai con số (status_updater.py:39-98):

| Loại | Trạng thái |
| --- | --- |
| Báo giá | Nháp, Mở, Đã đặt một phần, Đã đặt hàng, Mất, Hết hạn, Đã huỷ |
| Đơn bán | Nháp, Chờ giao và lập hoá đơn, Chờ giao, Chờ lập hoá đơn, Hoàn thành, Tạm giữ, Đã đóng, Đã huỷ |
| Phiếu giao | Nháp, Chờ lập hoá đơn, Đã lập hoá đơn một phần, Hoàn thành, Đã trả hàng, Phiếu trả, Đã đóng, Đã huỷ |
| Hoá đơn bán | Trạng thái hiện có của hoá đơn (Nháp, Đã duyệt, Đã thu một phần, Đã thu, Quá hạn, Đã huỷ…), thêm "Hoá đơn trả" |

## 3. Khác ERPNext và vì sao

1. **Đã lập hoá đơn tính theo số lượng, không theo tiền** (như Mua hàng §3.5). ERPNext cộng `billed_amt` trên `amount` (sales_order.py `update_billing_percentage`:727). Ta theo số lượng đã lập hoá đơn trên số lượng đặt; giá hoá đơn khác giá đơn được bắt bằng cờ `maintainSameRate`. Số còn lại trừ hàng đã trả như `get_qty_net_of_returns` (sales_order.py:1242). % cả đơn cân theo tiền (`weightedPercent` của `server/purchasing/progress.ts`).
2. **Chỉ chứng từ đã duyệt trừ số còn lại**; khoá đơn (`lockEntries`) trước khi duyệt chứng từ sau rồi kiểm lại, để hai người cùng lập không vượt (cùng khuôn Mua hàng).
3. **Hạn mức nợ** mở rộng theo `get_customer_outstanding` (customer.py:714): sổ cái + đơn bán chưa lập hoá đơn + phiếu giao chưa lập hoá đơn. App hiện chỉ cộng sổ cái (`server/accounting/credit-limit.ts`).
4. **Số hoá đơn điện tử, trạng thái, mã của cơ quan thuế** là cột chừa sẵn theo NĐ254/2026 Điều 10; nhà cung cấp để null.
5. **Hoá đơn bán hàng không tách thuế** khi công ty nộp GTGT trực tiếp (ERPNext không có).
6. **Trả hàng bán** theo thể thức VN: người bán lập hoá đơn điều chỉnh (hoặc hai bên thoả thuận người mua lập), tài khoản giảm trừ khác nhau giữa TT99 (521) và TT133 (511).
7. **Đơn bán, báo giá có công tắc riêng** (tắt thì giao hàng vẫn chạy); trường kế toán ẩn khi Kế toán tắt (`accounting.hiddenFields`), máy tự điền tài khoản.
8. Không có Customer Item, Sales Partner, Campaign, Lead, hoa hồng, `delivered_by_supplier` (giao thẳng từ nhà cung cấp, cần Mua hàng nối ngược; để sau), `reserve_stock` (giữ chỗ cứng; thay bằng con số "tồn có thể bán" tính từ đơn chưa giao).
9. Ngày giao hàng: ERPNext bắt `delivery_date` mỗi dòng không trước ngày đặt (sales_order.py:383); giữ nguyên.

## 4. Luật Việt Nam khác ERPNext (dẫn nguồn)

| Việc | Luật | Nguồn |
| --- | --- | --- |
| Doanh thu không gồm thuế gián thu; đã thu tiền chưa giao hàng chỉ ghi Có 131, giao thật mới ghi 511 | TT99 TK 511 §1.5.1, §1.5.2; TT133 Điều 57 | tt99/congbao/59646-1-20251573-157499.txt:407, :417-422; tt133/tt133full.txt:4046-4065 |
| Nguyên tắc ghi nhận doanh thu thì ghi giá vốn tương ứng | TT99 TK 521 | 59646-1-20251573-157499.txt:1289 |
| Giảm giá, chiết khấu thương mại; GTGT trực tiếp thì chỉ Nợ 521 / Có 111,112,131, không có 3331 | TT99 | 59646-1-20251573-157499.txt:1249-1264 |
| Hàng bán bị trả lại: Nợ 154/155/156 / Có 632 và Nợ 521, Nợ 3331 / Có 131 | TT99 TK 521 b | 59646-1-20251573-157499.txt:1265-1270; TK 632 Bên Có :1841-1875 |
| TT133 không có TK 521: hàng bán bị trả lại ghi Nợ 511 | TT133 Điều 57 | tt133/tt133full.txt:4028-4041, :4170-4175, :6141-6142; TK 632 :4450 |
| Hàng gửi bán: xuất kho gửi Nợ 157 / Có 155,156; xác định đã bán thì Nợ 632 / Có 157 | TT99 TK 157; TT133 Điều 29 | tt99/congbao/59637-1-20251567-156899.txt:1335-1395; tt133/tt133full.txt:1582-1620 |
| Hàng gửi đại lý chưa bán không ghi doanh thu | TT133 §1.5.11 | tt133/tt133full.txt:4158-4165 |
| Thuế gián thu của GTGT trực tiếp: tách ngay hoặc ghi giảm doanh thu định kỳ (chọn một) | TT133 Điều 41; TT99 TK 157 §3.3 | tt133/tt133full.txt:2897-2914; 59637-1-20251567-156899.txt:1376-1388 |
| Nợ phải thu: bên Có gồm hàng bán bị trả lại, chiết khấu, giảm giá | TT99 TK 131 | 59634-1-20251565-156699.txt:2406-2440 |
| Phiếu xuất kho mẫu 02-VT | TT99; TT133 | 59631-1-20251563-156499.txt:1166, :1633; tt133/tt133full.txt:9341, :11073, :11123-11145 |
| Hoá đơn GTGT cho người khấu trừ; **hoá đơn bán hàng** cho người nộp GTGT trực tiếp | NĐ254/2026 Điều 8 | mua-hang/nd254-2026.txt:152-154, :160-161 |
| Lập hoá đơn lúc chuyển giao quyền sở hữu, không phân biệt đã thu tiền; giao nhiều lần thì mỗi lần giao lập một hoá đơn | NĐ254/2026 Điều 9 | mua-hang/nd254-2026.txt:182, :185 |
| Nội dung hoá đơn: tên, ký hiệu, ký hiệu mẫu số, số, thời điểm lập, thời điểm ký số, mã cơ quan thuế, chiết khấu thương mại | NĐ254/2026 Điều 10 | mua-hang/nd254-2026.txt:214-223; chiết khấu thể hiện rõ :606 |
| Phiếu xuất kho kiêm vận chuyển nội bộ, hàng gửi đại lý | NĐ254/2026 | mua-hang/nd254-2026.txt:117, :120, :123 |
| Trả lại hàng: người bán lập hoá đơn điều chỉnh, trừ khi thoả thuận người mua lập | TT91/2026 Điều 10 c.1 | mua-hang/tt91-2026.txt:177 |
| Hộ và doanh nghiệp nộp trực tiếp dùng hoá đơn bán hàng, không dòng thuế GTGT | tổng hợp nội bộ | storage/ui-workflow/loai-cong-ty/luat-ho-sieu-nho.md:630-640, :371 |

Lưu ý: [ban-hang-tron-ven.md](ban-hang-tron-ven.md) mục 4 còn nhắc NĐ123; NĐ254/2026 thay từ 01/7/2026, đặc tả này theo NĐ254.

Chưa tìm được nguyên văn: (a) điều khoản cấm hay cho phép lập hoá đơn sau ngày giao mà vẫn trong hạn (NĐ254 Điều 9 nêu thời điểm lập, chưa thấy mức phạt trong thư mục nguồn); (b) tiêu chí nhóm ngành tính thuế cho từng mặt hàng ngoài bốn nhóm Điều 12.2 Luật GTGT ghi ở loai-cong-ty-plan §3.7. Hai chỗ này ghi "cần xác minh", không đoán.

## 5. Dùng lại và dựng mới

Dùng lại: engine chứng từ (DocumentRegistry, process parts, `takenFrom`, `into`, `lockEntries`, `docLinks`), `server/purchasing/progress.ts` (`weightedPercent`), hoá đơn bán và `InvoiceSpec` (`server/accounting/invoice-types.ts`, `invoice-rules.ts`, `invoice-fields.ts` đã có `SALES_*_FIELDS`), sổ kho (`registerStockVoucherType`, `useStockGlComposer` ở `server/stock/gl.ts`, lô và sê-ri, các phương pháp giá, kiểm kê định kỳ), quy đổi đơn vị (`itemUoms`, `factorOf`), báo cáo công nợ khách của vòng 0, `paymentSource` và màn phiếu thu `/sales/receipts`, ngoại tệ (`ngoai-te.md`), in theo mẫu (`server/print/seeds.ts`), `client/pages/purchasing/links-tab.tsx`, `invoice/sources.tsx`, `return/`, `payables/`, `pay/`.

Dựng mới: loại `quotation`, `salesOrder`, `deliveryNote`; mở rộng hoá đơn bán với `salesOrder`/`deliveryNote`/`updateStock`/`setWarehouse`; luồng kho của hoá đơn bán (khuôn `server/purchasing/invoice-goods.ts`); `server/sales/*` (order, delivery, invoice-chain, invoice-goods, progress, returns, credit, settings); mở rộng `credit-limit.ts`; nhóm Thiết lập `selling`; công tắc `salesQuotes`, `salesOrdering`; thay `salesHook` ở `server/stock/traceability.ts:736` và `VOUCHER_TABLE` :546 (thêm `deliveryNote`, `salesInvoice`); mẫu in 02-VT; màn Công nợ phải thu; Thu tiền gợi ý.

## 6. Thứ tự đợt

| Đợt | Nội dung | Song song |
| --- | --- | --- |
| 0 Nền | công tắc, Thiết lập bán hàng, quyền, đánh số, cột HĐĐT, `taxMode`, hạn mức nợ cơ bản | chạy trước |
| 1 Báo giá và Đơn bán | hai loại, tiến độ, trạng thái, sửa đơn đã duyệt, tạm giữ/đóng, hạn mức | sau 0 |
| 2 Giao hàng | Phiếu giao: sổ kho, bút toán giá vốn, lô/sê-ri, 02-VT | sau 0; chạy cùng 1 được nếu đợt 1 chỉ lấy "Tạo ▾" sau |
| 3 Hoá đơn nối chuỗi | lấy từ đơn/phiếu, kiêm xuất kho, `so/dn required`, hoá đơn không tách thuế, 511/632 | sau 1 và 2 |
| 4 Trả hàng bán | từ phiếu giao và từ hoá đơn, hoá đơn điều chỉnh | song song với 5 sau 3 |
| 5 Công nợ khách và Thu tiền | màn Công nợ phải thu, gợi ý thu, thu trước theo đơn, ngoại tệ | song song với 4 sau 3; màn hình bắt đầu được sau 0 |
| 6 Nhóm ngành thuế và địa điểm kinh doanh | loai-cong-ty-plan §3.7 | độc lập, sau 0; xong trước 3 thì 3 dùng luôn |
| 7 Hàng gửi bán (TK 157) | cờ trên phiếu giao | sau 2 và 3, song song mọi đợt khác |

Mỗi đợt một phiên nửa ngày đến một ngày, kiểm riêng được. Đợt 2 chỉ chạy khi Kho bật.

## 7. Cần điều phối quyết

Tổng hợp ở cuối từng đợt; ba điểm lớn: (1) hoá đơn lập sau ngày giao — đề xuất cảnh báo, không chặn; (2) GTGT trực tiếp ghi thuế theo phương án B (ghi 511 gồm thuế, ghi giảm định kỳ); (3) TK 157 làm ở đợt 7 chứ không chặn chuỗi chính.

## Điều phối đã chốt (19/12/2026)

1. Hoá đơn lập sau ngày giao: chỉ cảnh báo, không chặn. ERPNext cho lập sau; luật (NĐ254/2026 Điều 9) quy định thời điểm lập nhưng phần mềm không thay người dùng quyết chuyện nộp phạt. Cảnh báo nêu rõ ngày giao, ngày lập và điều luật.
2. Thuế GTGT trực tiếp: phương án B. Doanh thu ghi gồm thuế; cuối kỳ ghi Nợ 511 / Có 3331 số thuế phải nộp tính theo tỷ lệ trên doanh thu, đúng cách hạch toán của TT133 và TT99 cho phương pháp trực tiếp. Phiên dựng trích nguyên văn đoạn hạch toán đó (`file:dòng`) trước khi viết bút toán.
3. Hàng gửi bán (TK 157, đợt 7): chưa làm. Nó nằm ngoài phạm vi lõi chủ duyệt ngày 19/12; làm khi có khách cần.
