# Kiểm kê màn hình demo DT Vina ERP

Nguồn: đọc mã `erp-dt-vina` (không chạy demo, không mở hợp đồng). `file:line` tính trong `js/` (CSS: `css/app.css`). Thứ tự nạp theo index.html: file nạp sau ghi đè SCHEMA/Calc/view của file trước; báo cáo mô tả bản đang hiệu lực. "Hôm nay" của demo = 2026-12-16 (profile.js).

## Khung chung và Dashboard

### Dashboard (route `dashboard/<tab>`; ẩn: `finance`, `stockreport`) — dashboard.js
5 tab (dashboard.js:838-851); lọc Từ ngày..Đến ngày dùng chung, mặc định 6 tháng (:72-82); delta = (kỳ này − kỳ trước)/kỳ trước. Bấm cột/ô mở bản ghi hoặc danh sách.

| Tab | Khối | Công thức |
|---|---|---|
| Kinh doanh (`kinhdoanh`) | 6 KPI: Doanh thu kỳ, Số đơn, Giá trị TB, Sản lượng bán, Biên LN gộp, Công nợ phải thu; cột DT + LN gộp theo tháng; donut DT theo nhóm SP; top 8 khách; bảng đơn sắp giao (12, trễ n ngày); heatmap SP x tháng | DT = Σqty×price chưa VAT theo `order.date`, bỏ Hủy. Giá vốn = `Calc.order().cost`, nếu ≤0 dùng qty×(productCost hoặc price×0,68) (:163-175). Biên = (1−cost/rev)×100 (:272). Phải thu đơn = max(0, total − paid); paid = Σ`receipts.orderId`, chỉ khi không có phiếu mới dùng `order.paid` (:179-180) |
| Tài chính | KPI Tổng thu, Tổng chi, Dòng tiền thuần, Phiếu chi chờ; DT thuần, LN gộp, LN sau thuế, Phải thu; cột thu chi + số dư; donut chi theo loại; KQKD lũy kế + theo tháng; heatmap chi; phải thu theo khách (% hạn mức); phải trả theo NCC; dự phóng dòng tiền 10 tuần; phiếu chi chờ | Thu = Σreceipts; chi = Σpayments `Đã chi`. LN gộp = DT − giá vốn đơn (theo ngày đặt); CP bán hàng = chi 'Vận chuyển'; CP QL = `OPT.mgmtCats` + 'Sửa chữa, bảo trì'; thuế TNDN = max(0,LNTT×0,2) (:373-380). Số dư cuối tháng = `lists.openingCash` + Σthu − Σchi lũy kế (:400-405) |
| Kho | 6 KPI (tổng tồn, 3 nhóm vật tư, TP tồn, mã dưới định mức); donut theo nhóm; cột nhập/xuất NVL theo tháng; bảng NVL dưới định mức; bảng TP; heatmap tồn/định mức | Giá trị = qty×price (NVL), qty×(cost hoặc productCost) (TP) (:599); dưới định mức: minQty>0 && qty<minQty; nhập/xuất = Σqty×price dòng `kind:'mat'` của `vouchers` (:618) |
| Sản xuất | KPI lệnh xong/chạy/chờ, sản lượng, tỉ lệ đạt, số lỗi; sản lượng theo tháng, theo SP; tỉ lệ lỗi theo bước; lệnh trễ; heatmap tổ x tháng; lỗi theo loại | Tỉ lệ đạt = Σstep.goodQty/Σstep.totalQty (:700); lỗi bước = (total−good)/total; sản lượng tổ từ `Calc.workerOutput` (master.js) |
| Nhân sự, lương (ngoài phạm vi HR) | 5 KPI, quỹ lương, cơ cấu, ngày công, top công nhân, vi phạm | `Calc.payroll` |

**Công nợ phải trả** (:200-222): mỗi NCC: `openingDebt` − chi 'Mua nguyên liệu' không gắn PO; cộng mỗi PO `Đã nhận hàng` **và** `Đã gửi`: total − max(po.paid, Σchi 'Đã chi' đúng poId+supplierId); cộng gia công ngoài đã nhận chưa chi. Hạn = (receivedDate/eta/date) + paymentTerm (30).
**Dự phóng** (:224-250, :474+): thu = đơn còn nợ, hạn = (deliveryDate|date)+paymentTerm khách; chi = công nợ phải trả + chi định kỳ (loại chi có đủ 3 tháng gần nhất, trung bình làm tròn 100k, trừ mua NVL) + phiếu chi chưa chi; cột "Quá hạn" + tuần ISO; chênh lệch và ròng lũy kế.

## CRM

### Phạm vi CRM
Route: `customers`, `salescal` (bản ghi `salesacts`), `products`, `costings`, `quotes`, `contracts`, `orders`. `pricetiers` chỉ có SCHEMA (schema.js:267), KHÔNG có route/menu: không phải màn hình.
Schema hiệu lực: crm-a.js (customers, products), costing.js (costings), crm-b.js (quotes; vá contracts/orders của schema.js), schema.js:301-320 (contracts, orders), schema.js:482 (salesacts). Các bản cùng tên trong schema.js đã bị ghi đè.
Khung chung: danh sách = tìm kiếm + lọc + lọc Từ/Đến ngày (nếu entity có trường ngày) + dòng tổng hợp + Import/Export Excel; bấm dòng mở drawer (tab, nút Sửa, Xóa). Xóa chỉ `confirm`, không chặn/không cascade. Không có phân quyền.
Ký hiệu: `*` bắt buộc; (c) tính toán.

### customers: Khách hàng (crm-a.js:228, 265)
| Mục | Nội dung |
|---|---|
| Cột | Mã; Tên (+tên tắt, người liên hệ); Nhóm; Khu vực; NV kinh doanh (+liên hệ gần nhất); Doanh thu lũy kế (c); Công nợ (c); Đánh giá; Trạng thái |
| Lọc | Nhóm, Khu vực, NV kinh doanh, Trạng thái. Tổng hợp: số KH, đang giao dịch, doanh thu, công nợ |
| Trường | id (KH-001); name* text; short; group* select; region select; taxCode; contact; phone; email; address; sales select; creditLimit money; paymentTerm number(ngày, mặc định 30); rating 1-5; status select; since date; note textarea |
| Trạng thái | Đang giao dịch / Tiềm năng / Ngừng giao dịch (sửa tay, không luồng) |
| Drawer | Thông tin; Nhật ký làm việc; Đơn hàng; Báo giá; Hợp đồng (mỗi tab có nút thêm, điền sẵn customerId); Công nợ. KPI: doanh thu, phải thu, hạn mức, số đơn, số báo giá |

| Công thức | Định nghĩa | file:line |
|---|---|---|
| Doanh thu lũy kế | Σ `order.sub` (chưa VAT) của mọi đơn khác `Hủy`, kể cả `Mới` chưa giao | schema.js:202 |
| Công nợ phải thu | Σ (`order.total` − `order.paid`) mọi đơn khác `Hủy` (không cần giao hàng/hóa đơn) | schema.js:203 |
| Hạn thanh toán từng đơn | `(deliveryDate \|\| date) + (paymentTerm \|\| 30)`; còn ≤0 `Đã thu đủ`, quá ngày `Quá hạn`, còn lại `Trong hạn` | crm-a.js:292-297 |
| Hạn mức còn lại | `creditLimit − tổng phải thu` (0 = "Không giới hạn"); chỉ hiển thị, không chặn đơn | tab Công nợ, crm-a.js |

### salescal / salesacts: Lịch làm việc kinh doanh (sales-cal.js:630; schema.js:482)
| Mục | Nội dung |
|---|---|
| Chế độ | Tháng (ngày qua chỉ đếm "đã xong / chưa cập nhật", ngày tới tối đa 3 thẻ); Tuần (cột ngày, dải Sáng/Chiều tại mốc 12:00); Danh sách |
| Lọc | chip NV kinh doanh bật/tắt; Loại việc; riêng Danh sách: Trạng thái, khoảng ngày, tìm kiếm |
| Cột (Danh sách) | Mã; Ngày; Giờ; Khách; NV; Loại; Nội dung; Phút; Trạng thái. Tổng: số mục, đã thực hiện, kế hoạch, tổng giờ |
| Trường | NK-001; customerId* ref; sales* select; type* select; status* select; date* date; time select (07:00-19:00, bước 30'); duration number (≥5); location; content* textarea; result textarea; nextStep; nextDate date; quoteId, orderId ref (lọc theo khách); attachment (chỉ là tên tệp dạng text) |
| Loại việc | theo profile.js:259: Gọi điện, Gặp mặt, Gửi email, Gửi báo giá, Trao đổi bản vẽ, Khảo sát tại nhà máy, Chăm sóc sau bán, Khác |
| Trạng thái | `Kế hoạch` → `Đã thực hiện` (nút "Đánh dấu đã thực hiện", bắt buộc kết quả + ngày; sales-cal.js:324-360); `Hủy` chỉ sửa tay. `Kế hoạch` và date < hôm nay = "Chưa cập nhật" (suy ra) |
| Hành động | Ghi kết quả có ô "Tự tạo lịch hẹn" → tạo NK mới ở nextDate, loại đoán theo regex từ nextStep (sales-cal.js:363); "Tạo lịch hẹn tiếp theo" (368; mặc định +7 ngày, tránh CN); bấm ô ngày để tạo |
| Liên hệ gần nhất | max(date) của mục `Đã thực hiện` ≤ hôm nay; >30 ngày tô đỏ. Tab khách: số lần 30 ngày, lần gặp trực tiếp (`Gặp mặt`, `Khảo sát tại nhà máy`), lịch hẹn kế |

Badge menu: số mục `Kế hoạch` trong hôm nay (master.js navConfig).

### products: Sản phẩm (crm-a.js:239, 456)
| Mục | Nội dung |
|---|---|
| Cột | Ảnh; Mã; Tên (+mã vạch); Nhóm; Quy cách (chỉ khi khác 1); ĐVT; BOM; Chi phí NVL (c); Giá thành (c); Trạng thái |
| Lọc | Nhóm, Trạng thái, ĐVT |
| Trường | SP-001; name*; avatar image; group*; unit*; status; created date; bomId ref; processId ref (form bắt buộc); measure number (kg/đơn vị, `volume=measure×1000`); barcode; shelfLife (bảo hành, tháng); spec; storage; note; (c) unitCost, bomCost |
| Trạng thái | Đang sản xuất / Mẫu thử (mặc định) / Ngừng sản xuất: sửa tay |
| Drawer | Thông tin (đổi ảnh); BOM (gọi/đổi/sửa); Giá thành (mở/tạo bảng tính giá) |
| Hành động | Gọi BOM: BOM đang thuộc SP khác thì NHÂN BẢN thành BOM mới v1; 1 SP 1 BOM (crm-a.js:488). Tạo BOM, tạo bảng tính giá từ đây |
| Công thức | `bomCost = Σ qty × (1+scrap%) × materials.price` (giá kho hiện tại, crm-a.js:211); `productCost` = bảng tính giá `Đã duyệt` mới nhất, không có thì bảng mới nhất, không có bảng thì bomCost (costing.js:76-82) |

Biến thể màu/cỡ (SKU) có code trong crm-a.js nhưng tắt vì profile không có `variants`. Dữ liệu `drawing, rev, material, tolerance, roughness, hardness, surface` (data-dtv.js:33) KHÔNG nằm trong SCHEMA.products: không xem/sửa được trên màn, chỉ lên bản in/tem.

### costings: Tính giá thành (costing.js:83, 122)
| Mục | Nội dung |
|---|---|
| Cột | Mã; Tên (+người lập); Sản phẩm; Ngày tính; Nguyên liệu; Nhân công; Khấu hao; Quản lý; Giá thành/đv; Tổng lô; Trạng thái |
| Lọc | Trạng thái, Sản phẩm. Tổng: số bảng, đã duyệt, giá thành BQ, tỷ trọng NL |
| Trường | TG-001; name*; productId* ref; date; lot number (mặc định 2000); status; owner select; note; 5 mảng dòng: `mat`, `add` {matId,name,unit,qty,price}, `depr` {machineId,basis,qty,price}, `labor`, `mgmt` {name,basis,qty,price} |
| Trạng thái | `Nháp` → `Đã duyệt` (nút Duyệt; bảng đã duyệt khác của cùng SP bị trả về Nháp, costing.js:265). Không khóa sửa sau duyệt |
| Công thức | mỗi nhóm = Σ qty×price; `nvl=mat+add`; `cost=nvl+labor+depr+mgmt` (cho 1 đơn vị); `lotTotal=cost×lot` (costing.js:71-75). Không có % lãi/giá bán ở màn này |
| Hành động | Tạo từ sản phẩm (nạp "BOM và quy trình" hoặc trống); Nhân bản; thêm dòng từ kho; Lấy từ BOM; Gợi ý theo quy trình/phân bổ (ghi đè sau confirm); sửa trực tiếp, lưu ngay |

Công thức gợi ý (data-crm.js, L = measure kg):
| Dòng | Công thức | line |
|---|---|---|
| NVL | qty = định mức×(1+hao hụt), price = giá kho; chia `mat`/`add` theo nhóm vật tư | 88-95 |
| Khấu hao theo Sản lượng | price = nguyên giá / (năm KH×12×26×công suất ngày) (không trừ thu hồi) | 78-82 |
| Khấu hao theo Giờ máy | price = (nguyên giá−thu hồi)/(năm KH×12×26×giờ/ngày); qty = sản lượng quy đổi/(công suất/giờ mỗi ngày) | 78-86 |
| Máy được gợi ý | máy đầu tiên đúng loại đang `Hoạt động` cho mỗi công đoạn, không trùng | 104-111 |
| Nhân công | khoán: qty = đơn vị quy đổi theo stepdef.unit, price = pieceRate; thêm "tổ trưởng, KCS" = round100(500+600L) | 98-103 |
| Quản lý | điện round100(900+1500L); nước (150+250L); mặt bằng (600+1200L); khác = 4,5% NVL | 113-120 |

### quotes: Báo giá (crm-b.js:180, 280)
| Mục | Nội dung |
|---|---|
| Cột | Mã; Tiêu đề (+số SP); Khách; Ngày; Hiệu lực (đỏ nếu hết); % lãi; Tiền hàng; Tổng; Lãi gộp dự kiến; Trạng thái |
| Lọc | Trạng thái, Khách. Tổng: số, tiền hàng, tổng, lãi gộp, số/tỷ lệ chấp nhận |
| Trường | BG-001; title*; customerId*; date*; validUntil (+15); status; margin % (30); discount %; vat 0/8/10% (10%); sales; payment text; delivery text; note; items[] {productId, qty, cost (snapshot), price}; (c) sub, vatAmt, total |
| Trạng thái | `Nháp` →(Gửi khách: chỉ đổi trạng thái, crm-b.js:477) `Đã gửi` →(Tạo hợp đồng/đơn hàng tự đặt) `Chấp nhận`; `Từ chối`, `Hết hạn` chỉ chọn tay. "Đã hết hiệu lực" = validUntil<hôm nay và chưa Chấp nhận/Từ chối (158) |
| Drawer | Bảng kê (sửa SL, giá, % lãi, chiết khấu, VAT, thêm/xóa dòng, đọc tiền bằng chữ); Thông tin (+HĐ, đơn sinh ra) |
| Nút | In; Gửi khách; Tạo hợp đồng; Tạo đơn hàng |

| Công thức | Định nghĩa | file:line |
|---|---|---|
| Đơn giá gợi ý | round100(cost×(1+margin%)); đổi % lãi ghi đè mọi giá | crm-b.js:160, 237, quoteItemsMount |
| sub / disc | Σ qty×price / round(sub×discount%) | crm-b.js:163-165 |
| pre / vat / total | sub−disc+shipping / round(pre×vat) / pre+vat | 165-166 |
| cost / lãi gộp | Σ qty×(item.cost ?? productCost) / sub−disc−cost | 161, 167 |

Chuyển đổi:
- Tạo hợp đồng (crm-b.js:445-454): HD mới `Nháp`, value = quote.total, deposit 30%, hạn +6 tháng, terms ghép từ payment/delivery; KHÔNG sao chép items (tham chiếu quoteId); quote → `Chấp nhận`. Cảnh báo nếu đã có HĐ.
- Tạo đơn (456-464): đơn `Mới`, price = round(price×(1−discount%)), planned 0, deliveryDate = hôm nay + số đầu trong `delivery` (mặc định 15), gắn HĐ đầu tiên của báo giá nếu có; không cảnh báo trùng; bỏ shipping.

### contracts: Hợp đồng (schema.js:301; crm-b.js:488)
| Mục | Nội dung |
|---|---|
| Cột | Mã; Tên; Khách; Báo giá; Ngày ký; Hiệu lực đến; Giá trị; Đã thu; Còn lại; Trạng thái |
| Lọc | Trạng thái, Khách, Thu tiền (Còn phải thu/Đã thu đủ). Tổng: số, giá trị, đã thu, còn thu, tỷ lệ |
| Trường | HD-001; title*; customerId*; quoteId; signDate; status; startDate; endDate (+6 tháng); vat; value money (gồm VAT); deposit % (30); paid money; sales; terms textarea; items[] ẩn; receipts[] {date,amount,method,note}; (c) remain=value−paid |
| Trạng thái | Nháp / Đã ký / Đang thực hiện / Hoàn thành / Thanh lý. Tự động duy nhất: tạo đơn từ HĐ khi `Nháp`/`Đã ký` → `Đang thực hiện` (crm-b.js:568-577) |
| Drawer | Thông tin (+In); Hạng mục (lấy từ báo giá, chỉ đọc); Đơn hàng (+% đẩy SX); Thanh toán |
| Thanh toán | đợt 1 = round(value×deposit%), đợt 2 = phần còn; hạn 1 = signDate, hạn 2 = ngày giao muộn nhất của đơn +30 (cố định) hoặc endDate (538-549). "Ghi nhận thu tiền" chỉ cộng contract.paid + receipts[] của HĐ: KHÔNG tạo phiếu thu, không vào đơn/sổ quỹ (551-566) |
| Tạo đơn hàng | items = items báo giá (price CHƯA trừ chiết khấu), delivery = số trong quote.delivery hoặc 30 ngày; báo lỗi nếu không có báo giá (568-577) |

Form "Tạo hợp đồng" trực tiếp: chọn báo giá tự nạp items (đã trừ chiết khấu), VAT, điều khoản; có items thì value = Σ qty×price + VAT (crm-b.js:210-253).

### orders: Đơn hàng (schema.js:312; crm-b.js:710)
| Mục | Nội dung |
|---|---|
| Cột | Mã; Tên; Khách; Ngày đặt; Ngày giao (+Quá hạn/Đến hạn/Sắp đến hạn ≤3 ngày); Tổng; Đã đẩy SX %; Trạng thái; nút Đẩy SX, In |
| Lọc | Trạng thái, Khách, Kế hoạch (Chưa/Một phần/Đủ), Hạn giao. Tổng: số, chưa VAT, gồm VAT, đã thu, còn nợ, % đẩy SX |
| Trường | DH-001; title*; customerId*; contractId; quoteId; date*; deliveryDate* (+30); status; vat; sales; paid money; address; note; items[] {productId, qty, price, planned} |
| Trạng thái | `Mới` →(đẩy SX, crm-b.js:671) `Đang sản xuất` →(phiếu xuất TP chưa đủ) `Đã giao một phần` →(đủ) `Hoàn thành` (inventory.js:461); xóa phiếu xuất thì tính lại, không còn giao → `Đang sản xuất` (inventory.js:611). `Hủy` chỉ sửa tay |
| Drawer | Sản phẩm (bảng đẩy SX); Thông tin; Lệnh sản xuất; Giao hàng (đặt/đã giao/còn/% + phiếu XTP, CHỈ ĐỌC) |
| Công thức | sub = Σ qty×price; vat = round(sub×(vat\|\|10%)); total = sub+vat; cost = Σ qty×(productCost \|\| price×0,75); còn nợ = total−paid (crm-b.js:169-175) |

**Đơn → sản xuất** (crm-b.js:659-672): chọn dòng/SL ≤ qty−planned (không chọn = đẩy hết), mức ưu tiên; mỗi dòng 1 lệnh qua `UI.createWorkOrder` (production.js:253-260: `Chờ sản xuất`, bắt đầu mai, hạn hôm nay+10, sinh công đoạn và NVL); cộng items.planned. Không có bước Kế hoạch SX ở giữa. Không ghi kho.

**Xuất hàng cho đơn** (màn Thành phẩm, inventory.js:403-465): phiếu `Xuất thành phẩm` (XTP-), chọn đơn → tự kéo dòng min(còn phải giao, tồn) từ bản ghi `finished` ĐẦU TIÊN của sản phẩm; chặn vượt tồn (không chặn vượt SL đặt); `Stock.post` trừ finished.qty, giá = finished.cost. Đã giao = Σ dòng phiếu XTP theo orderId+productId (392-401). Không có chứng từ giao hàng riêng; biên bản giao là bản in.

**Tiền của đơn**: phiếu thu có orderId cộng/trừ `order.paid` khi lưu/sửa/xóa (dtv-core.js:90-102; dữ liệu mẫu đồng bộ tại data-dtv.js:62-63). Form phiếu thu gợi ý số tiền = tổng đơn − Σ phiếu thu (finance.js:84). `paid` cũng sửa tay được trong form đơn.

### In, Excel
| Bản in (window.print) | Nguồn |
|---|---|
| Bảng báo giá | crm-b.js:423 |
| Hợp đồng mua bán (VN, 6 điều; bảng hàng lấy từ báo giá) | crm-b.js:579 |
| Sales contract (EN), nút hiện theo regex nhóm/tên khách | dtv-menu.js:26-30 |
| Đơn đặt hàng (có đã thu, còn lại) | crm-b.js:769 |
| Biên bản giao hàng (BBGH-n theo số đơn; SL giao theo phiếu XTP) | dtv-menu.js:23 |

Excel (excel.js): Export = đúng bảng đang lọc. Import/tải mẫu theo SCHEMA.fields: khớp cột theo nhãn, có mã thì cập nhật, trống thì thêm; kiểm select/ref/số/ngày, xem trước. Bỏ qua trường ẩn/computed/image: items báo giá/đơn/HĐ, dòng bảng tính giá KHÔNG nhập/xuất được; import bỏ qua ràng buộc processId/BOM. salescal chế độ Tháng/Tuần không xuất được (không có bảng).

## Sản xuất

### Sản xuất: tổng quan
Menu: `plans`, `workorders`, `gantt`, `outsourcing`, `prodcost`, `design`, `boms`; `workeroutput` nằm ở Nhân sự (master.js:114-120,143; dtv-menu.js:8). Trang phụ `wo/<id>`.
File:line là file trong `js/`. "Kế hoạch sản xuất" KHÔNG có thực thể riêng: chỉ là danh sách `workorders` ở trạng thái `Chờ sản xuất` (production.js:869-903). `SCHEMA.plans` và `Calc.planMaterials` (schema.js:186-199) là mã cũ, không có dữ liệu `plans`; `Calc.matNeed` bị purchase.js:53 ghi đè (tính trên lệnh `Chờ sản xuất`).

Thực thể: `stepdefs` (bước) -> `processes` (quy trình = mảng id bước) -> `products.processId` + `boms` -> `workorders` (nhúng `steps[]`, `mats[]`, `returns[]`) -> `vouchers`, `qcs`, `outsourcing`.
Lịch làm việc 07:30-17:00, chạy cả Chủ nhật (production.js:209-210; data-dtv.js WorkCal). "Hiện tại" của Gantt = `Dt.today` 14:00 (gantt.js:6).

### Lệnh sản xuất: bản ghi, trạng thái, sinh lệnh
| key | Nhãn | Kiểu | BB | Ghi chú |
|---|---|---|---|---|
| id | Mã (LSX-###) | text | tự | |
| productId | Sản phẩm | ref | x | |
| qty | Số lượng lệnh | number | x | |
| orderId / processId | Đơn hàng / Quy trình | ref | | đơn trống = sản xuất tồn kho |
| status | Trạng thái | select | | Chờ sản xuất, Đang sản xuất, Tạm dừng, Hoàn thành |
| priority | Ưu tiên | select | | Cao, Trung bình, Thấp |
| startDate, dueDate, plannedHours | Bắt đầu, Hạn, Giờ KH | date, number | | |
| leader, shift | Phụ trách chính (id NV), Ca | | | |
| batchNo, expiry, pressTemp | Số lô, Hạn dùng, Nhiệt độ tôi | | | lô `L<yymmdd>-<2 số cuối>` |
| goodQty, defectQty, progress | SL đạt, SL hỏng, Tiến độ (tính) | number | | |
| steps[] | defId, workerIds[], machineIds[], planStart/End, planMin, status, startedAt, finishedAt, totalQty, goodQty, defectQty, byWorker[{empId,total,good,defect}], baseStart/End | | | bước: Chưa bắt đầu / Đang chạy / Hoàn thành |
| mats[] | matId, planQty, actual, returned | | | |
| issued, received, startedAt, finishedAt | cờ | | | |

Sinh lệnh `UI.createWorkOrder` (production.js:253-261): startDate = hôm nay+1, dueDate = hôm nay+10, Chờ sản xuất, sinh bước theo quy trình + `mats` theo BOM. Hai đường gọi: popup "Tạo lệnh mới" (production.js:847-867) và đơn hàng "đẩy sản xuất" (crm-b.js:657-672: mỗi dòng đơn 1 lệnh, qty <= `qty - planned`, cộng `item.planned`, đơn `Mới` -> `Đang sản xuất`). `buildWorkOrder` (crm-b.js:644-656) chỉ là dự phòng.

Công thức:
| Giá trị | Công thức | file:line |
|---|---|---|
| SL của bước | theo đơn vị sản phẩm: qty; đơn vị `kg` nguyên liệu: round(qty × Σ định mức phôi chính); bán thành phẩm: round(qty × `product.measure`) | production.js:196-199 |
| Phút KH bước | `fixedMin` hoặc max(30, round(stdMin × SL / 100)) | production.js:203 |
| Xếp lịch tự động (trong lệnh) | nối tiếp từ startDate 07:30, nghỉ 15 phút giữa bước; plannedHours = Σphút/60 (1 số lẻ); không xét tải máy | production.js:212-216 |
| NVL kế hoạch | qty × định mức × (1 + hao hụt%), 3 số lẻ | production.js:231 |
| Phút thực tế | finishedAt (hoặc hiện tại) − startedAt, phút đồng hồ, KHÔNG trừ giờ nghỉ | production.js:232 |
| Tiến độ | Hoàn thành=100; (số bước xong + 0,5 × bước đang chạy)/tổng | production.js:233 |
| Lỗi của lệnh | w.defectQty = Σ defectQty các bước "ra thành phẩm" đã xong | production.js:602 (finish), 557 |
| Bước vượt giờ | thực tế > planMin × 1,1 | production.js:239 |
| Còn lại | dueDate − hôm nay (âm = Trễ); "Sắp hạn" 0..3 ngày | production.js:907-908, 934 |

Chuyển trạng thái:
| Từ -> Đến | Hành động | Điều kiện | file:line |
|---|---|---|---|
| Chờ SX -> Đang SX | Phát hành | phải có quy trình; bước chưa gắn người chỉ hỏi xác nhận; không kiểm NVL | production.js:782-788 |
| Đang SX -> Tạm dừng -> Đang SX | Tạm dừng / Tiếp tục | | production.js:763-779 |
| bất kỳ (trừ Hoàn thành) -> Đang SX | Bắt đầu một bước | không bắt tuần tự bước; lệnh Tạm dừng cũng bị chuyển | production.js:595-597 |
| bước Đang chạy/chưa -> Hoàn thành | Hoàn thành bước | tự điền total = SL KH, defect=0, good=total−defect | production.js:598-606 |
| bước Hoàn thành -> Đang chạy | Mở lại | | production.js:607 |
| -> Hoàn thành (lệnh) | Nhập thành phẩm, ô "Đóng lệnh" (mặc định tích) | không kiểm các bước đã xong, không cần KCS | production.js:745-761 |

### Màn `plans` (Kế hoạch sản xuất)
- Cột: chọn, Mã lệnh, Sản phẩm (+số lô), Đơn hàng, SL, Quy trình (bấm để đổi), Gắn người (x/n bước), Bắt đầu, Hạn, Giờ KH, Ưu tiên, nút Phát hành. Lọc: khoảng ngày (startDate), Ưu tiên, tìm mã/SP/đơn. Tổng: số lệnh chờ, sản lượng, tổng kg, giờ KH, số đã chọn.
- Nút: Kế hoạch nguyên liệu, Tạo lệnh mới (SP, SL mặc định 1000, đơn, ngày, ưu tiên, ghi chú, quy trình).
- Đổi quy trình sinh lại toàn bộ bước (xác nhận nếu đã làm) nhưng KHÔNG sinh lại `mats` (production.js:412-422).
- Drawer lệnh chờ: tab "Cài đặt người làm": startDate, dueDate, leader, priority; bảng bước (người, máy, giờ KH, phút); "Tự gắn người theo tổ" (2 người, KCS 1; máy đầu tiên đúng loại ưu tiên `Hoạt động`, production.js:494), "Tự xếp lịch", sửa giờ tay, cảnh báo "Khác tổ".

**Thiếu NVL -> đề xuất mua** (`Calc.matPlan`, production.js:798-808): nhu cầu = Σ BOM × qty của lệnh được chọn chưa `issued`; đang đặt = Σ(qty − received) PO không thuộc {Đã nhận hàng, Hoàn thành, Hủy, Nháp}; thiếu = max(0, nhu cầu + tồn tối thiểu − tồn − đang đặt); đề xuất làm tròn lên theo quy cách/số nguyên. `UI.matPreq` (809-813) tạo `preqs` DX-### `Chờ duyệt`, cần hàng hôm nay+5, lines {matId, qty, price}, lưu `workorderIds`. Không giữ chỗ tồn.

### Màn `workorders`, `wo/<id>`, drawer lệnh
- Danh sách (lệnh khác Chờ SX): Mã, Sản phẩm, Đơn hàng, SL, Quy trình + bước hiện tại, Tiến độ, Thời hạn, Còn lại, Trạng thái. Lọc: khoảng ngày, Trạng thái, Ưu tiên, Cảnh báo (Quá hạn/Sắp hạn). Kanban 3 cột (Đang SX, Tạm dừng, Hoàn thành chỉ hiện 12), thẻ: mã, ưu tiên, SP, bước hiện tại, thanh tiến độ, SL, đơn, còn lại. Kanban không kéo thả.
- Nút đầu drawer/trang: Phát hành | Tạm dừng/Tiếp tục, Lấy NVL ("Lấy bù NVL"), Hoàn nhập NVL, Nhập thành phẩm, Tạo phiếu KCS, Toàn màn hình, In tem QR (dtv-menu.js: tem lệnh + 1 tem mỗi bước).
- Tab drawer: Thực hiện, Nguyên vật liệu, Thẻ kho, Phiếu KCS, Gia công ngoài, Thông tin chung. Trang `wo/<id>`: thẻ đầu (6 ô: Đơn, Quy trình, Số lô, Tổ trưởng, Thời gian, Tiến độ) + chuỗi pill bước + thẻ bước + card NVL + card Thẻ kho.

**Thẻ bước (wo-flow.js:4-30; nội dung production.js:498-515)**: hàng ngang cuộn, mỗi thẻ rộng 272px, bo 6px, viền trên 3px (xám chưa làm; xanh lá xong; xanh dương + quầng khi chạy), nối bằng đường + mũi tên (xanh lá sau bước xong). Trong thẻ từ trên xuống: ô số thứ tự; tên, tổ, "KH SL đơn vị · phút", giờ KH, giờ bắt đầu/xong, giờ thực tế (đỏ nếu vượt); chip Người làm (avatar, tối đa 3 + "+n") và Máy (cam nếu máy không `Hoạt động`), nút "Đổi"; 3 ô Tổng SL / SL đạt / SL lỗi (đỏ nếu lỗi >1%; khóa khi đã ghi theo người); nút "Sản lượng theo người"; nút Bắt đầu, Hoàn thành (hoặc pill + Mở lại), Phiếu KCS. Dưới dãy thẻ: bảng "Thống kê sản lượng" (ma trận công nhân × bước, hoặc theo bước, tỉ lệ lỗi).
- Nhập SL: total, defect -> good = total − defect; nhập good -> defect = total − good (production.js:588-592). "Theo người": tổng các dòng ghi đè total/good/defect của bước; gợi ý chia đều (production.js:523-562).

### Chuỗi kho của lệnh (vouchers, `Stock.post` schema.js)
`Stock.post` (schema.js, khối `window.Stock`): phiếu `Đã ghi sổ` ngay, cộng/trừ `qty` tồn tức thì; không duyệt, KHÔNG chặn tồn âm.
| Hành động | Phiếu | Tác động | file:line |
|---|---|---|---|
| Lấy NVL | `Xuất NVL` PX-, liên kết workorderId, orderId | materials.qty −; mats.actual +=; issued=true. Mặc định SL = planQty | production.js:732-743 |
| Hoàn nhập NVL | `Hoàn nhập NVL` HN- | materials.qty +; giá = giá xuất bình quân của lệnh; chặn > đã xuất − đã hoàn; `returns[]`, mats.returned/actual; không đổi lastIn (trừ NVL con) | production.js:688-730 |
| Nhập thành phẩm | `Nhập thành phẩm` NTP- | finished.qty + (tạo mã TP nếu chưa có); giá phiếu = giá thành bảng tính giá; received=true, goodQty=q; mặc định q = goodQty bước thành phẩm cuối | production.js:745-761 |
| Bước sản xuất, gia công ngoài | không có phiếu | bán thành phẩm không ghi kho | |

- Tab NVL: Định mức lệnh, Tồn, Đã xuất, Đã hoàn, Dùng thực tế = xuất − hoàn, Chênh lệch so định mức theo SL đạt (= planQty × goodQty / qty), đỏ nếu vượt % hao hụt BOM (mặc định 2%) (production.js:620-647).
- Gợi ý hoàn nhập = dùng − định mức theo SL đạt (production.js:693).
- Thẻ kho của lệnh: tổng NVL xuất, hoàn, thực tế, TP đã nhập; lọc Xuất/Hoàn/TP.
- Lệnh hoàn thành KHÔNG cập nhật trạng thái đơn hàng; giao hàng thuộc phân hệ kho.

### Màn `gantt` (Lịch sản xuất)
- 4 chế độ: Quy trình (chấm bước theo lệnh), Thời gian (thanh lệnh mở ra thanh bước, cột Hạn giao), Theo máy (có khối Bảo trì), Theo công nhân. Tỉ lệ 1 tuần/2 tuần/1 tháng. Lọc: tìm, trạng thái (Đang làm, Sắp làm, Trễ hạn, Đã xong 30 ngày), khách. Tổng: lệnh chưa xong, đang làm, sắp làm, trễ, trùng lịch máy.
- Công thức: lịch hiệu lực (xong: giờ thật; đang chạy: còn lại = độ dài × (1 − min(0,97; totalQty/qty))) gantt.js:49-53; dự kiến xong gantt.js:57; trễ = dự kiến xong > dueDate 17:00 (58-59); % = Σ(phút bước × phần xong)/Σphút (80) — KHÁC tiến độ ở danh sách lệnh; trùng máy (63).
- Thao tác: kéo bước `Chưa bắt đầu` (bám nửa ngày; bước sau lùi theo), kéo sang máy cùng loại để đổi máy, lưu `baseStart/End`, Hoàn tác 30 lần (bộ nhớ phiên) (135-152). "Xếp lại lịch" (154-170): năng lực máy hữu hạn, ưu tiên (không Tạm dừng, hạn, mức ưu tiên), né bảo trì, chia nhiều máy nếu bước > 1,5 ngày; xem so sánh rồi Áp dụng. Không xét năng lực người. In = window.print.

### Màn `outsourcing` (Gia công ngoài, GC-###)
| key | Nhãn | Kiểu | BB |
|---|---|---|---|
| workorderId | Lệnh sản xuất | ref | x |
| defId | Thay cho bước | ref stepdefs | |
| supplierId | Đơn vị gia công (nhóm `Gia công ngoài`) | ref | x |
| service / unit / qty / price | Nội dung / Đơn vị / SL gửi / Đơn giá chưa VAT | text, number, money | service, qty, price |
| sentDate / dueDate / by | Ngày gửi / Hẹn trả / Người giao nhận | date, text | ngày |
| receivedDate, receivedQty, rejectQty, status, paymentId, note | Nhận, không đạt, trạng thái, phiếu chi | | |
- Cột: Phiếu, Nội dung (+SP), Lệnh, Đơn vị, Gửi, Đã nhận, Hẹn trả, Trễ/còn lại, Giá trị, Trạng thái. Lọc: ngày gửi, Đơn vị, Trạng thái, Cảnh báo (Trễ hẹn, Chưa thanh toán). Tổng: ở ngoài, trễ, % trả đúng hẹn, giá trị gửi, chưa thanh toán.
- VAT cố định 8% (outsource.js:5). Giá trị phiếu = qty × price × 1,08 (8); phải trả = (receivedQty − rejectQty) × price × 1,08 (7). Trễ = max(0, (ngày nhận hoặc hôm nay) − dueDate) (9). Công nợ NCC cộng thêm phiếu `Đã nhận đủ` chưa có paymentId (15) — phiếu nhận một phần không vào nợ.
- Trạng thái: Đang gia công -> Nhận một phần -> Đã nhận đủ (khi Σ nhận >= qty) qua "Nhận hàng" nhiều đợt (27-39). Có hàng không đạt -> tự tạo phiếu lỗi `defects` (chi phí = SL × đơn giá) (36).
- "Tạo phiếu chi": mở form `payments` (category Gia công ngoài, Chờ duyệt, người duyệt theo hạn mức), gán paymentId (40-44). Xóa phiếu chi thì gỡ paymentId (dtv-core.js DB.remove).
- "In phiếu" giao nhận (45-51). Tab "So sánh tự làm và thuê ngoài": tự làm = pieceRate × qty + giờ (stdMin/100 × qty / 60) × đơn giá giờ máy; đơn giá giờ máy = làm tròn nghìn(khấu hao tháng/(giờ/ngày × 26) + 25.000) (69-76).
- KHÔNG ghi phiếu kho, KHÔNG đổi trạng thái/SL bước của lệnh.

### Màn `prodcost` (Giá thành sản xuất)
- Lọc kỳ (mặc định Quý này). 3 chế độ: Tổng hợp (5 KPI, bảng chứng từ 4 nhóm, biểu đồ cột thực tế vs kế hoạch/đơn vị, bảng phân bổ SP), Theo sản phẩm (mở ra từng lệnh + lọc SP), Theo đơn hàng (doanh thu, thực tế, kế hoạch, lãi gộp, chênh lệch). Chỉ đọc, không Excel/in riêng.
| Khoản | Công thức / nguồn | file:line |
|---|---|---|
| NVL | Σ(+Xuất NVL, +Xuất bù, −Hoàn nhập) qty × giá phiếu trong kỳ; lệnh xong không có phiếu: Σ(actual hoặc planQty) × giá hiện tại | prodcost.js:117-124 |
| Nhân công trực tiếp | Σ lương khoán (`workerOutput`) theo lệnh | 126-129 |
| Nhân công chung | lương ngày công của MỌI công nhân (`Calc.payroll().base` hoặc baseSalary/26 × ngày công) × phần tháng trong kỳ | 130-137 |
| Khấu hao | Σ `deprMonth(máy, tháng)` × phần tháng | 139 |
| Quản lý | phiếu chi `Đã chi`/`Đã duyệt` thuộc Tiền điện, Tiền nước, Thuê mặt bằng, Chi phí quản lý khác | 141-143 |
| Phân bổ SP | nhân công chung & khấu hao theo kg (SL đạt × measure), quản lý theo doanh thu đơn đặt trong kỳ; hoặc tỉ lệ cố định (Thiết lập) | 150-178 |
| Giá thành thực tế/đv | tổng / SL đạt các lệnh hoàn thành trong kỳ; kế hoạch = `Calc.productCost` (bảng tính giá) | 172-175 |
| Giá thành lệnh | NVL + khoán + phần chung SP × (SL đạt lệnh / Σ SL đạt SP); lệnh dở chỉ tính trực tiếp | 229-244 |
| Theo đơn | doanh thu = tổng chưa VAT; kế hoạch = Σ qty × giá thành KH; lãi gộp = DT − thực tế, chỉ khi mọi lệnh xong | 269-285 |
Ngày hoàn thành lệnh = max(steps.finishedAt) (104). KHÔNG gồm gia công ngoài, bảo trì, hàng hỏng, công cụ.

### Màn `design` (Thiết kế sản xuất), 2 tab
**Bước** (`stepdefs`, CD-##): name* (Tên bước), dept* (Tổ), machineType (Loại máy, trống = Thủ công), unit* (Đơn vị sản lượng), stdMin (Phút chuẩn/100), pieceRate (Đơn giá khoán/đv), desc. Cột: Mã, Tên, Tổ, Loại máy, Đơn vị, Phút, Đơn giá, Số quy trình dùng, sửa/xóa. Lọc Tổ, Đơn vị. Xóa bị chặn nếu đang dùng.
**Quy trình** (`processes`, QT-###): name*, group (Nhóm SP), status (Đang áp dụng, Nháp, Ngừng áp dụng; đổi tự do), note, steps (>=1, kéo thả/lên xuống). Cột: Mã, Quy trình, Chuỗi bước, Số bước, SP dùng, Trạng thái. Sửa quy trình không ảnh hưởng lệnh đã sinh. (production.js:296-397)

### Màn `boms` (Định mức BOM, BOM-###; crm-a.js:353-448)
- Trường: name*, productId, version (text, v1), status (Đang áp dụng, Nháp, Ngừng áp dụng), effective, note, lines[{matId, qty, scrap%, note}].
- Cột: Mã, Tên, Sản phẩm, Phiên bản, Số dòng, 1 cột tiền cho mỗi nhóm vật tư, Tổng/1 đv, Hiệu lực, Trạng thái. Lọc: trạng thái, gắn sản phẩm. Tổng: số, đang áp dụng, chưa gắn, chi phí bình quân.
- **Giá BOM = Σ qty × (1 + scrap/100) × giá kho hiện tại** (crm-a.js:211; schema.js `bomCost`).
- Một SP một BOM (`products.bomId`); gắn BOM mới thì gỡ BOM cũ (crm-a.js:432-434). Xóa BOM gỡ bomId. "Phiên bản" chỉ là chữ, không có lịch sử; lệnh chốt `mats` lúc tạo.
- Sản phẩm kiểu `Bộ` gộp BOM chi tiết (schema.js:93-100), nhưng seed/màn sản xuất không dùng.

### Màn `workeroutput` (Sản lượng công nhân; prodcost.js:181-199, 326-335)
- Kỳ mặc định Tháng này. 4 KPI: số công nhân, lượt bước xong, SL thành phẩm (kèm kg), tổng tiền khoán. Bảng: Công nhân, Tổ, Số bước, SL theo từng đơn vị, Tiền khoán; mở dòng: lệnh, SP, bước, ngày, SL, đơn giá, thành tiền. Chỉ đọc; không lọc khác, không nút.
- Công thức (master.js:78-94): chỉ bước `Hoàn thành`, theo ngày finishedAt; SL mỗi người = goodQty / số người (CHIA ĐỀU); tiền = SL × đơn giá (ưu tiên đơn giá theo SP `payCfg.prodRates`, không có thì `stepdefs.pieceRate`); cờ ca đêm `s.shift`.

### Excel/in
In: tem QR lệnh + bước (dtv-menu.js), phiếu gia công ngoài, Gantt. Không có import Excel trong các màn này; xuất Excel (nếu có) do excel.js dùng chung (phần khác kiểm tra). Phiếu lệnh sản xuất giấy: không thấy.

## Máy móc

### `machines` — Danh sách máy (machines.js:191-289; tab thêm từ equip.js:33)
- Cột: Mã, Tên (hãng+model), Loại, Công suất/ngày, Nguyên giá, Phương pháp KH, KH tháng này, Còn lại, Bảo trì mở, Trạng thái. Lọc: Loại, Trạng thái, Khấu hao, khoảng ngày mua; tìm mã/tên/hãng/model/serial. Summary: số máy, nguyên giá, KH tháng, lũy kế, còn lại, CP bảo trì.
- Trường (* bắt buộc): `name`* text, `type`* select, `status`, `location`, `code` (mã tem, equip.js), `brand/model/serial` text, `year` số, `hoursPerDay`, `capacity`, `capUnit`, `totalUnits`, `purchaseDate`* date, `cost`* money, `lifeYears`* số, `salvage` money, `deprMethod` (Đường thẳng/Số dư giảm dần/Theo sản lượng), `note`. Lưu: `totalUnits = capacity×300×lifeYears` nếu trống (:155).
- Trạng thái: Hoạt động, Chờ việc, Bảo trì, Hỏng (sửa tay; phiếu bảo trì tự đổi, :172-179).
- Drawer: KPI (6); tab Thông tin, Bảo trì (thêm phiếu), Khấu hao (đổi phương pháp xem, "Áp dụng" ghi `deprMethod`; bảng theo năm/tháng), "OEE, linh kiện" (90 ngày). Nút: In tem QR (dtv-menu.js), Sửa, Xóa.

**Khấu hao** (machines.js:60-134), Y=lifeYears, N=12Y, base=cost−salvage:
- Đường thẳng: base/N mỗi tháng (:102).
- Số dư giảm dần: hệ số 1,5 (Y≤4), 2 (≤6), 2,5 (>6) (:60); mỗi năm ddb=val×k/Y, sl=(val−salvage)/số năm còn lại; ddb<sl thì chuyển sang sl; tháng = năm/12 (:104-109).
- Theo sản lượng: đơn giá = base/totalUnits (:95); tháng có dữ liệu LSX: sản lượng = Σstep.goodQty (hoặc totalQty)/số máy, quy đổi `toCapUnit` (:64-70); tháng khác ước tính capacity×25; tháng cuối ép về salvage (:110-113).
- `Calc.machine`: monthly = tháng hiện tại, accum/remain = lũy kế đến tháng này (:129-134). Đơn giá giờ máy = round1000(monthly/(hoursPerDay×26)+25000) (outsource.js:76).

**OEE** (equip.js:8-14, dùng cho tab máy, không tính màn `equip`): run = phút ca làm (07:30-17:00) của bước có máy giao với kỳ; down = Σ`maintenance.downtime`×60 (theo reportDate); std = phút kế hoạch × phần trong kỳ × tỉ lệ hoàn thành. **A=run/(run+down); P=min(1,std/run); Q=max(0,1−defect/total); OEE=A×P×Q**. Tải máy = run/(ngày×6/7×phút/ngày), tối đa 100%.

### `maintenance` — Bảo trì, sửa chữa (machines.js:291-350)
- Cột: Mã, Nội dung, Máy, Loại, Ngày báo, Hạn (tag Quá hạn / Sắp đến hạn ≤1 ngày, :181), Checklist %, Chi phí, Trạng thái. Lọc: Trạng thái, Loại, Máy, ngày báo. Summary: số phiếu, mở, quá hạn, đột xuất, CP nhân công, vật tư, tổng, giờ dừng.
- Trường: `title`*, `machineId`* ref, `type`* (Bảo trì định kỳ/Sửa chữa đột xuất), `status`, `tech` ref employees, `reportDate`*, `dueDate` (+3), `doneDate`, `downtime` giờ, `laborCost`, `partsCost` money, `issue` textarea, `tasks[]` {text,done}.
- Chuyển: Mới → [Bắt đầu xử lý] Đang xử lý (máy → Bảo trì) → [Hoàn thành] Hoàn thành (ghi doneDate; máy → Hoạt động nếu không còn phiếu Đang xử lý); Mới → Hoàn thành được; cảnh báo nếu checklist còn việc (:172-179, mountHead). Sửa tay trạng thái qua form không kích hoạt đổi trạng thái máy.
- total = partsCost+laborCost; tiến độ = việc xong/tổng (:136). Không tạo phiếu chi, không tạo phiếu kho. Phiếu chưa xong chiếm chỗ trên Gantt (gantt.js:64).

### `parts` — Linh kiện máy (equip.js:34-46)
- Tab "Danh sách": Mã, Linh kiện+quy cách, Dùng cho (máy), Tồn (đỏ nếu < min), Đơn giá, Thay gần nhất, Dự kiến thay, Hạn thay. Lọc: Máy, Hạn thay, "Dưới tối thiểu". Summary: số mã, giá trị tồn, quá hạn, sắp đến, dưới min. Tab "Thay thế, nhập kho": `partlogs` (Phiếu, Ngày, Loại, Linh kiện, SL, Máy, Phiếu BT, Ghi chú), lọc Loại.
- Trường: `name`*, `code`, `spec`, `unit`, `machineType`, `machineIds` (ẩn, tự gán theo loại máy), `supplierId`, `qty`, `minQty`, `price`, `location`, `lifeMonths` (12), `lastReplaced`, `note`.
- nextReplace = lastReplaced + lifeMonths; trạng thái: <0 ngày "Quá hạn thay", ≤30 "Sắp đến hạn", còn lại "Còn hạn" (equip.js:37).
- [Thay cho máy]: qty−=n (chặn vượt tồn), lastReplaced=ngày, cộng n×price vào `maintenance.partsCost` nếu chọn phiếu; [Nhập kho]: giá bình quân = round((qty×price+n×giá)/(qty+n)), qty+=n. Cả hai ghi `partlogs` (LKX-); **không** ghi `vouchers`, không NCC/PO/phiếu chi (equip.js:41).

## Chất lượng

### `qcs` — Phiếu KCS (qc.js:45-207)
- Cột: Phiếu, Lệnh, Sản phẩm+lô, Bước, Ngày, Người kiểm, SL mẫu, Đạt, Không đạt, Tiêu chí lệch, Kết quả (+"Đã báo lỗi"), [Báo lỗi]. Lọc: Kết quả, Bước, Báo lỗi, ngày. Summary: số, đạt, không đạt, tỉ lệ mẫu đạt, chưa báo lỗi.
- Trường: `workorderId`* (lệnh khác "Chờ sản xuất"), `defId`, `date`*, `inspector`, `sampleQty` (30), `failQty`, `passQty`=max(0,sample−fail), `result` = mọi tiêu chí ok **và** fail=0 ? Đạt : Không đạt (qc.js:116), `criteria[]` {name,std,actual,ok}, `note`, `hasDefect`. Tiêu chí mẫu từ `profile.lists.qcCriteria` theo số bước (+`@measure`).
- Nút: tạo (cũng từ LSX, từng bước, production.js:613/779), sửa, xóa; lưu "Không đạt" hỏi báo lỗi ngay. Drawer: Tiêu chí, Lỗi đã báo, Thông tin. Không cập nhật SL lệnh, không chặn bước, không động kho.

### `defects` — Lỗi sản xuất (qc.js:64-245; thêm trường losses.js:7-8)
- Cột: Mã, Tên lỗi (+nguyên nhân), Loại, SL hoặc số ngày, Lệnh, SP, Ngày, Mức độ, Thiệt hại, Trạng thái. Lọc: Loại, Mức độ, Trạng thái, ngày. Summary: số lỗi, chưa xong, SP lỗi, ngày quá hạn, thiệt hại.
- Trường: `name`*, `type`* (profile: Lỗi bề mặt / Quá hạn / Sai kích thước, dung sai / Biến dạng, sai độ cứng), `qcId`, `workorderId`, `productId`, `date`, `qty`+`unit` hoặc `overdueDays` (loại Quá hạn), `severity` (Nhẹ/Trung bình/Nghiêm trọng), `status`, `cost` (nhập tay), `cause`, `action`; thêm `defId`, `dept`, `m4` (5 nhóm), `handling` (Làm lại / Hủy, bù phôi / Nhận nhân nhượng / Trả lại đơn vị gia công).
- Trạng thái: Mới / Đang xử lý / Đã xử lý, đổi tự do mọi chiều (nút trên drawer, qc.js:161,235). Popup báo lỗi (qc.js:130-157) không có 4 trường thêm (chỉ có ở form chung; nút Sửa mở popup này). Nhận hàng gia công ngoài có hàng hỏng tự tạo lỗi, cost=r×đơn giá (outsource.js:37). "Hủy, bù phôi" không tạo phiếu xuất bù.

### `qcreport` — Báo cáo lỗi KCS (losses.js:12-24)
Lọc kỳ (6 tháng). KPI: số vụ (chưa xong), SL lỗi, tỉ lệ lỗi = tq/(made+tq) với made=Σ(good+defect) lệnh đã xong (losses.js:15-17), chi phí lỗi. Khối: Pareto top 9 loại **theo tên lỗi** (đỏ khi lũy kế trước đó <80%), 4M, bộ phận, khách (qua lệnh→đơn, trống = "Nội bộ"), chi phí 6 tháng, bảng phiếu lỗi (lọc Mức độ). Bấm cột/dòng để lọc; nút "Mở danh sách lỗi".

### `losses` — Báo cáo thiệt hại (losses.js:26-50), suy diễn lúc chạy, không lưu
Bỏ khoản <10.000; làm tròn 1.000.
| Nguồn | Số tiền | Dòng |
|---|---|---|
| Lỗi chất lượng / Gia công ngoài hỏng | `defect.cost` | :30 |
| Giao trễ | min(8%, ngày trễ×0,5%) × doanh thu chưa VAT; hạn = promiseDate hoặc deliveryDate; chưa xong tính đến hôm nay | :27,31 |
| Vượt định mức vật tư (lệnh xong) | (actual−returned−planQty×1,02) × material.price | :32 |
| Làm quá giờ (quá ≥1 giờ) | giờ (actual − plan×1,1) × (Σlương/208 + Σ đơn giá giờ máy) | :33 |
| Dừng máy (không phải định kỳ) | downtime×(giờ máy+45.000)+partsCost+laborCost | :34 |
| Gia công ngoài hỏng | rejectQty×(price+productCost×0,6) | :35 |
| Phôi dư tồn lâu | DC tồn >60 ngày: qty×price (stores.js:88), ghi ngày hôm nay | :36 |
KPI: tổng, % doanh thu, tháng này/trước, khoản lớn nhất; 3 biểu đồ (nguồn, bộ phận, tháng xếp chồng); bảng có link chứng từ gốc. Lọc: Nguồn, Bộ phận, kỳ 3 tháng.

## Kho, Mua hàng, Tài chính

### Kho, Mua hàng, Tài chính

Ký hiệu: `*` = bắt buộc; đường dẫn tương đối `js/`. Mọi danh sách dùng `UI.table` có ô tìm, sắp xếp cột, lọc Từ ngày đến ngày (nếu entity có trường ngày), Export Excel dòng đang lọc; Import Excel/tải file mẫu cho entity có SCHEMA (excel.js:195-212). Import chỉ `DB.save`, không ghi kho (excel.js:183-185), bỏ qua dòng hàng `lines` (excel.js:76-78).

### 1. Lõi ghi kho `Stock.post` (schema.js:221-240)

| Bước | Ghi gì |
|---|---|
| Tạo phiếu | `vouchers{id theo loại (PN-/PX-/HN-/XB-/NTP-/XTP-, 4 số), type, date, partner, keeper, workorderId, poId, orderId, note, status:'Đã ghi sổ', lines[{kind:mat/fg, itemId, qty, price}]}` |
| Dấu | `+` cho Nhập NVL, Hoàn nhập NVL, Nhập thành phẩm; `-` cho Xuất NVL, Xuất bù NVL, Xuất thành phẩm (schema.js:221,230) |
| Đơn giá dòng trống | fg lấy `finished.cost`, mat lấy `materials.price` (schema.js:233) |
| Giá bình quân (chỉ mat, khi nhập, price>0) | `price = round((qty_cũ*price_cũ + qty_nhập*price_nhập)/(qty_cũ+qty_nhập))` (schema.js:234). Giá chưa VAT |
| Tồn | `qty = round3(qty ± line.qty)`; nhập thì `lastIn = date` (schema.js:235) |

Không kiểm tra tồn âm trong `post`. `finished.cost` không bao giờ được tính lại khi nhập.

Nơi gọi: nhập NVL tay (inventory.js:288), xuất TP (inventory.js:456), nhận PO (purchase.js:397), hoàn nhập / xuất NVL / nhập TP theo lệnh (production.js:723, 741, 758). Không nơi nào tạo phiếu `Xuất bù NVL`. Phiếu mẫu dựng thẳng, không qua `post` (data-wh.js:2,95-97).

### 2. Vào kho và ra kho

| Luồng | Chính xác |
|---|---|
| PO vào kho | `receivePO(p)` (purchase.js:392-399): nút khi PO `Nháp`/`Đã gửi`; confirm; `Stock.post({type:'Nhập NVL', poId, supplierId, partner, keeper, lines: mọi dòng qty>0, price=giá PO})`; PO -> `Đã nhận hàng`, `receivedDate = ngày phiếu`. Chỉ nhận đủ 100% một lần, không nhận một phần, không sửa SL lúc nhận. Không tạo công nợ riêng: nợ suy từ trạng thái PO |
| Nhập không qua PO | "Nhập kho" / "Tạo phiếu nhập NVL" (inventory.js:258-295): NCC*, ngày*, thủ kho, ghi chú, dòng {NVL, SL>0, giá}. Không gắn `poId`, không tạo nợ |
| NVL ra cho lệnh | "Xuất kho NVL" (production.js:736-743): SL mặc định = định mức kế hoạch; `Xuất NVL` gắn workorderId, orderId; `w.issued=true`; cho phép xuất quá tồn |
| Hoàn nhập | production.js:~712-729: SL <= đã xuất - đã hoàn; giá = bình quân đã xuất; ghi `w.mats`, `w.returns` |
| TP vào kho | "Nhập kho thành phẩm" (production.js:745-762): SL mặc định = goodQty bước cuối hoặc qty-defect; chưa có mã TP thì tạo `TP-`; `Nhập thành phẩm`; `w.received=true`, `w.goodQty=q`, tuỳ chọn đóng lệnh `Hoàn thành` |
| TP ra cho đơn hàng | `openFgExport` (inventory.js:403-465), từ màn finished (nút chính), vouchers, hồ sơ TP. Chọn đơn (trừ Hủy/Hoàn thành) tự kéo: còn giao = `qty đơn - Σ qty phiếu XTP cùng orderId theo productId` (inventory.js:392-396, 439-446), dòng = min(còn giao, tồn), chỉ lấy bản ghi TP đầu tiên của sản phẩm. Khách hàng*, không vượt tồn (chặn). Giá dòng = giá vốn. Sau ghi sổ: mọi dòng đơn đã đủ -> `Hoàn thành`, ngược lại -> `Đã giao một phần` (inventory.js:397-401, 461). Cho xuất không gắn đơn |
| Biên bản giao hàng | Chỉ là bản in từ đơn hàng, SL giao = Σ phiếu XTP; chưa xuất thì in SL đặt (dtv-menu.js, hàm `delivery`). Không phải chứng từ lưu |
| Xóa phiếu kho | Đảo tồn (không đảo giá bình quân); PO hết phiếu nhập -> về `Đã gửi`; đơn hàng tính lại `Hoàn thành/Đã giao một phần/Đang sản xuất` (inventory.js:607-611). Phiếu không sửa được (`noEdit`) |

### 3. Màn Kho

| Route, tiêu đề | Cột | Lọc | Form (key: nhãn, kiểu) | Nút, hành động, in |
|---|---|---|---|---|
| `materials` "Vật tư, phôi" | Mã, Tên, Quy cách, Số lượng, Giá nhập, Giá trị tồn, Lưu kho, Hạn dùng lô, Cần mua | chip Nhóm; Loại; Tình trạng tồn (Dưới định mức/Đủ/Cần mua thêm/Lưu kho >90 ngày/Sắp hết hạn); NCC | name* text, group* select, family* select, spec, unit* select, price money, qty number, minQty, location, lastIn date, supplierId ref, note | Tạo mới; Nhập kho; hồ sơ: Tạo đề xuất mua, tab Thẻ kho, Dùng trong BOM, Nhu cầu lệnh chờ |
| `consumables` "Vật liệu tiêu hao" (= materials nhóm "Dao cụ, tiêu hao", stores.js:19-29) | Mã, Vật liệu, Tồn, Định mức, Dùng TB tháng, Còn đủ dùng, Đơn giá, Giá trị tồn, Tình trạng | Tình trạng tồn; NCC | form materials | Tạo mới |
| `finished` "Thành phẩm" | Mã, Sản phẩm, Quy cách, Tồn, Quy đổi, Giá vốn, Giá trị, Lưu kho, Vị trí | Nhóm SP; Tình trạng (Còn/Hết/Dưới an toàn/>90 ngày) | productId* ref, location, qty, cost money, lastIn, minQty, note | Thêm thành phẩm; Tạo phiếu xuất; Xuất kho; tem QR; tab Thẻ kho, Lệnh đã nhập |
| `wip` "Bán thành phẩm" (chỉ đọc) | Lệnh, Sản phẩm, Đã xong bước, Chờ bước, SL chờ, Vị trí, Chờ, Giá trị dở dang, Tình trạng | Tổ nhận tiếp; Tình trạng | không | click mở lệnh |
| `tools` "Công cụ dụng cụ" tab Danh sách, Cấp phát/thu hồi | Mã, Dụng cụ, Tổng, Đang dùng, Trong kho, Hạn hiệu chuẩn, Vị trí, Giá trị, Tình trạng; phiếu: Phiếu, Ngày, Loại, Dụng cụ, SL, Người, Lệnh, Ghi chú | Nhóm, Tình trạng; Loại phiếu | name*, group, spec, unit, location, total, minQty, price, lifeMonths, calibDue date, note | Cấp phát, Thu hồi, Nhập mới, Báo hỏng, Ghi hiệu chuẩn (stores.js:58-70) |
| `dcs` "Kho DC, phôi dư" tab Phôi, Nhập/dùng lại/bán | Mã, Phôi, Từ lệnh, Ngày nhập, Tuổi tồn, Còn lại, Giá trị, Vị trí, Dùng được cho, Phân loại | Vật liệu; Phân loại; Gợi ý; Loại phiếu | name*, form (Tấm lẻ/Đầu phôi tròn/Khối lẻ/Phoi vụn), size, quality (Dùng lại được/Chỉ bán phế liệu), matId ref, workorderId ref, date, location, qty0, qty, price | Dùng lại cho lệnh; Bán phế liệu (tự tạo phiếu thu `Thu khác`, Tiền mặt, stores.js:97); tem QR |
| `vouchers` "Thẻ kho" chế độ Danh sách phiếu / Sổ theo mặt hàng | Số phiếu, Loại, Ngày, Đối tượng, Chứng từ gốc, Số dòng, Tổng giá trị; sổ: Ngày, Phiếu, Loại, Diễn giải, Chứng từ gốc, Nhập, Xuất, Tồn | Loại phiếu, Tháng, Nhóm (NVL/TP) | xem, không sửa | Tạo phiếu nhập NVL, phiếu xuất TP; In phiếu (4 chữ ký) |

Trạng thái kho (chỉ dẫn xuất): dụng cụ `Quá hạn hiệu chuẩn` > `Sắp hiệu chuẩn`(<=30 ngày) > `Dưới định mức` > `Đủ dùng` (stores.js:49); DC `Đã hết` khi qty<=0; phiếu chỉ `Đã ghi sổ`.

| Giá trị tính | Công thức |
|---|---|
| Giá trị tồn | `qty*price` (NVL), `qty*cost` (TP) |
| Dưới định mức | `minQty>0 && qty<minQty` (inventory.js:254) |
| Hạn dùng lô NVL | `lastIn + N tháng`; N: "Phôi kim loại" 12, "Bao gói" không hạn, nhóm khác 24 (inventory.js:17-18; profile.js:9) |
| Thẻ kho | `tồn đầu = tồn hiện tại - Σnhập + Σxuất` trên toàn bộ phiếu (inventory.js:199-212) |
| Tiêu hao TB tháng; còn đủ | `Σ(xuất NVL - hoàn nhập, 90 ngày)/3`; `round(qty/tb*30)` ngày (stores.js:20-22) |
| WIP | chỉ lệnh chưa xong: `SL = goodQty bước xong cuối - totalQty bước kế`; `giá trị = round(SL*productCost*(0.45+0.5*(k+1)/số bước))` (stores.js:33-35) |
| Dụng cụ | `đang dùng = max(0, Σcấp - Σthu hồi - Σhỏng (không nằm trong kho))`; `còn = total - đang dùng` (stores.js:47-48) |
| DC | giá ghi nhận = `round(price NVL*0.6, nghìn)`; giá bán phế gợi ý = `giá*0.45` làm tròn 500; dùng lại/bán chỉ trừ `dcs.qty` + ghi `dclogs`, không tạo phiếu kho, không cộng chi phí lệnh (stores.js:96-97) |

### 4. Mua hàng

| Route, tiêu đề | Cột | Lọc | Form |
|---|---|---|---|
| `preqs` "Đề xuất mua hàng" | Mã, Nội dung, Ngày, Người đề xuất, Bộ phận, Ngày cần, Giá trị ước tính, Trạng thái, PO, nút | Trạng thái, Bộ phận, Người đề xuất | title*, date*, requester, dept, needDate, reason; lines{matId, qty, price}; "Lấy NVL cần mua" |
| `pos` "PO mua hàng" | Mã, Nội dung, NCC, Đề xuất, Ngày đặt, Ngày về, Tiền hàng, Tổng, Đã trả, Trạng thái (+Quá hạn) | Trạng thái, NCC, Tháng | title*, supplierId*, reqId, date*, eta, status, vat (0/5/8/10%), paid, note; lines sửa khi Nháp/Đã gửi; "Kéo từ nguyên vật liệu" |
| `suppliers` "Nhà cung cấp" | Mã, Tên, Nhóm, Liên hệ, ĐT, PO gần nhất, Số PO, Tổng mua, Đã trả, Công nợ, Đánh giá | Nhóm; Công nợ (Còn/Quá hạn/Không); kỳ theo ngày PO | name*, group*, taxCode, contact, phone, email, address, paymentTerm, openingDebt, rating, note; tab PO, Công nợ, NVL cung cấp |

| Chuyển trạng thái | Điều kiện, tác dụng |
|---|---|
| (mới) -> `Chờ duyệt` | form, hoặc `UI.matPreq` (needDate = hôm nay+5) (production.js:809-813) |
| `Chờ duyệt` -> `Đã duyệt` / `Từ chối` | approver ghi cứng (purchase.js:230-231) |
| `Đã duyệt` -> `Đã lên PO` | `makePO` (purchase.js:232-246): tách 1 PO cho mỗi NCC chính của NVL, PO `Nháp`, vat 5%, eta = needDate (>hôm nay) hoặc +7; lưu `poId`, `poIds` |
| PO `Nháp` -> `Đã gửi` | "Gửi NCC", chỉ đổi trạng thái + `sentDate`, không gửi email (purchase.js:391) |
| PO `Nháp/Đã gửi` -> `Đã nhận hàng` | `receivePO` (mục 2) |
| PO -> `Hủy` | chỉ qua form Sửa |
| PO thanh toán | "Ghi nhận thanh toán" (purchase.js:401-418): `po.paid += tiền`, thêm `po.payments[]`; KHÔNG tạo phiếu chi, không duyệt, không vào sổ quỹ |

Công thức: `sub = Σ qty*price`, `vat = round(sub*rate)` (mặc định 10% nếu trống), `total = sub+vat` (schema.js:200). PO quá hạn về = `Nháp/Đã gửi && eta<hôm nay` (purchase.js:125). In: "ĐƠN ĐẶT HÀNG".

Thiếu hàng (cột "Cần mua"): `need = Σ lệnh 'Chờ sản xuất' (BOM qty*(1+scrap%)*w.qty)`; `buy = max(0, need + minQty - tồn - đang đặt)`; đang đặt = Σ SL PO `Đã gửi` (purchase.js:52-59, schema.js:191,199). Màn kế hoạch nguyên liệu dùng công thức khác (production.js:798-806: bỏ lệnh đã xuất, đang đặt = mọi PO khác Đã nhận/Hoàn thành/Hủy/Nháp, làm tròn theo quy cách bao gói).

### 5. Tài chính

| Route, tiêu đề | Cột | Lọc | Form |
|---|---|---|---|
| `receipts` "Phiếu thu" (mặc định tháng hiện tại) + 4 KPI | Số phiếu, Ngày, Loại thu, Người nộp, Chứng từ gốc, Diễn giải, Số tiền, Trạng thái | Loại, Tháng, Hình thức | date*, category* (Thu tiền bán hàng/Thu đặt cọc/Thu khác), customerId, orderId, partner, amount*, method* (Tiền mặt/Chuyển khoản), status (chỉ `Đã thu`), note |
| `payments` "Phiếu chi" + 4 KPI | như trên + Người duyệt | Loại chi, Tháng, Trạng thái | date*, category* (Tiền điện/nước/Thuê mặt bằng/CP quản lý khác/Mua nguyên liệu/Gia công ngoài/Lương/Sửa chữa/Vận chuyển/Trả góp máy/Thuế phí), partner*, supplierId, poId, amount*, method*, status, approver, note |
| `debts` "Công nợ" tab Phải thu / Phải trả + KPI, biểu đồ tuổi nợ | Đối tác, Chưa đến hạn, Quá 1-30, 31-60, >60, Tổng nợ, Hạn gần nhất | Có khoản quá hạn/Chưa | popup chứng từ, nút Thu tiền/Trả tiền (mở phiếu điền sẵn); In đối chiếu công nợ (phải thu) (cashbook.js:13-30) |
| `cashbook` "Sổ quỹ, dòng tiền" tab Sổ quỹ / Dòng tiền tháng / Dự báo 8 tuần | Ngày, Phiếu, Đối tượng, Hình thức, Thu, Chi, Tồn quỹ; bảng 6 tháng theo khoản mục; bảng 8 tuần | Thu/chi, Khoản mục, Hình thức | không |

Phiếu chi: `Chờ duyệt` -> "Duyệt" -> `Đã duyệt` -> "Chi tiền" -> `Đã chi` (finance.js:224-225). Người duyệt theo hạn mức: <=5 tr KTT, <=50 tr PGĐ, >50 tr GĐ (dtv-core.js:103-108). In phiếu thu/chi A5 mẫu 01-TT/02-TT, số tiền bằng chữ (finance.js:110-145).
Tự điền: thu chọn đơn -> khách + `amount = tổng đơn - Σ phiếu thu` (finance.js:81-84); chi chọn PO -> NCC, `amount = tổng PO` (không trừ đã trả), loại Mua nguyên liệu (finance.js:94-97).

Hạch toán (dtv-core.js:89-101): lưu phiếu thu -> `order.paid += amount`; lưu phiếu chi `Đã chi` -> `po.paid +=` và thêm `po.payments`; sửa/xóa thì trừ lại (dùng `rec.applied`).

| Số | Công thức |
|---|---|
| Phải thu (debts, cashbook) | theo đơn khác `Hủy` (kể cả `Mới` chưa giao): `max(0, tổng gồm VAT - đã thu)`; đã thu = Σ phiếu thu có orderId, nếu không có phiếu nào thì `order.paid` (dashboard.js:179-180). Bỏ khoản <=1000đ. Hạn = `(deliveryDate || date) + (customer.paymentTerm || 30)` (dashboard.js:224-227) |
| Phải thu (hồ sơ khách) | `Σ (total - order.paid)`, không chặn âm (schema.js:203) |
| Phải trả (màn suppliers) | `openingDebt + Σ PO 'Đã nhận hàng' (total - paid)` (schema.js:201) + (outsource.js:15) Σ gia công ngoài `Đã nhận đủ`, chưa có paymentId, `round(max(0, nhận - lỗi)*giá*1.08)` (outsource.js:7,13,15). Hạn trong tab = ngày nhận + paymentTerm (purchase.js:127,508) |
| Phải trả (debts) | (dashboard.js:200-222) nợ đầu kỳ - phiếu chi đã chi loại Mua nguyên liệu không gắn PO (hạn = hôm nay+term); PO `Đã nhận hàng` VÀ `Đã gửi`: `total - max(po.paid, Σ phiếu chi đã chi của PO)`, hạn = (receivedDate, hoặc eta/hôm nay) + term; gia công ngoài hạn = ngày nhận+term |
| Tồn quỹ | `OPEN (PROFILE.lists.openingCash = 1.150.000.000) + Σ mọi phiếu thu - Σ phiếu chi 'Đã chi'`, lũy kế theo ngày phiếu, cùng ngày thu trước (cashbook.js:5, 32-34). Một quỹ chung tiền mặt + ngân hàng |
| Dự báo 8 tuần (cashbook.js:50-55) | đầu = tồn quỹ; tuần từ thứ Hai tuần hiện tại; thu = phải thu theo hạn; chi = phải trả (cả PO đang về) + chi định kỳ + phiếu chi chưa chi (trừ phiếu gắn PO đã tính); khoản quá hạn dồn về hôm nay; `tồn tuần = tồn trước + thu - chi` |
| Chi định kỳ (dashboard.js:231-249) | loại chi (trừ Mua nguyên liệu) có đủ trong 3 tháng trọn gần nhất; tiền = TB 3 tháng làm tròn 100.000; ngày = ngày quen của tháng liền trước; tháng đã có phiếu loại đó thì bỏ |

## Hệ thống, Excel/in, giao diện

### `settings` — Hệ thống (settings.js; chỉ tab và phân quyền)
Tab (settings.js:291): Tổ chức, Người dùng, **Phân quyền**, Phân bổ chi phí, Công thức lương, Mã chứng từ, Nhật ký hệ thống.
Phân quyền (:212-229): ma trận vai trò × 10 phân hệ (Dashboard, CRM, Sản xuất, Máy móc, KCS, Kho, Mua hàng, Nhân sự, Tài chính, Hệ thống) × 6 quyền (Xem, Thêm, Sửa, Xóa, Duyệt, Xuất). 8 vai trò mẫu: Quản trị, Giám đốc, Kinh doanh, Kế toán, Kho, Sản xuất, KCS, Nhân sự. Bấm tên hàng/cột bật tắt cả; chọn quyền khác tự bật Xem; tự lưu. Không thêm/sửa vai trò trong tab này (chưa thấy). **Không nơi nào khác kiểm tra quyền** (không có current user; chân sidebar cố định "Quản trị viên", core.js boot).

### Excel, in (dùng chung)
- excel.js tự gắn "Import file"/"Export file" vào mọi `.list-toolbar` ngoài drawer/popup. Export = đúng dòng đang lọc/sắp xếp từ DOM (kèm tfoot). File mẫu từ SCHEMA (bỏ computed/hidden/tags/image; 2 dòng ví dụ + sheet Hướng dẫn). Import: khớp nhãn hoặc key, mã có → cập nhật, trống → thêm, mã lạ → lỗi; ref theo mã/tên; xem trước; ghi qua `DB.save` (không chạy nghiệp vụ như đổi trạng thái máy, trừ hook DB.save của phiếu thu/chi). Màn không có SCHEMA chỉ xuất.
- In: modal A4 `.cb2-print` + `window.print` (crm-b.js:93-99, dtv-core.js `print/docHead/sign`); tem QR 62×36mm 3 cột (máy, lệnh, thành phẩm). `qcs/defects/parts/maintenance` không có bản in riêng.

### Hệ thống thị giác
| Token | Giá trị (css/app.css:1-9) |
|---|---|
| Nền / thẻ | `--bg #f5f5f7`, `--card #fff` |
| Chữ | `--text #1d1d1f`, `--text2 #6e6e73`, `--text3 #8e8e93` |
| Đường kẻ / hover | rgba(0,0,0,.09) / .055; `#f6f8fb` |
| Màu | accent `#0071e3` (soft .10), green `#34c759`, orange `#ff9500`, red `#ff3b30`, purple `#af52de`, teal `#30b0c7`, indigo `#5856d6`, yellow `#ffcc00` |
| Bo góc | thẻ 14; nút/input 8 (sm 7); pill 999; modal 18; drawer 18 trái; bảng trong 12 |
| Đổ bóng | `0 1px 2px /.04, 0 6px 20px /.035` |
| Font | -apple-system, SF Pro, Inter (Google Fonts 400-700), Segoe UI; nền 13px/1.45 |
| Sidebar | 252px, mờ kính; brand-mark đen 32px; nhóm con thụt 21px; active nền accent; badge đếm |

- **Trang**: topbar sticky (tiêu đề 26px/700; phụ đề bị ẩn bởi daterange.js; hành động bên phải), content padding 6/30/48. Tab cấp trang = segmented `.seg`; tab trong drawer = gạch chân 2px + đếm.
- **KPI card**: ô icon 26px màu nhạt + nhãn (tối đa 2 dòng), giá trị 24px/700 tabular, dòng phụ 12px; lưới g2-g6, g21.
- **Bảng** (`UI.table`): một card = toolbar 1 dòng (kỳ, tìm, lọc dạng nút, Import/Export, "Tạo mới") + dải summary `.ls` + bảng header dính (#fafafa, 11.5px), hàng 40px (compact 36), footer "n bản ghi". Cột tự chia rộng, kéo giãn, nhớ localStorage (table-ui.js); sắp xếp 3 trạng thái. Nhãn nút chính bị CSS ép thành "Tạo mới" (daterange.js).
- **Modal vs drawer vs trang**: tạo/sửa = modal giữa (md 720 / lg 960 / xl 1120, max 88vh, lưới 3 cột, chia nhóm, nền blur); xem chi tiết = drawer phải xếp chồng min(1100px,94vw), lùi 36px mỗi lớp, header (crumb, tiêu đề, pill, hành động, dải KPI, tab) + lưới trường 3 cột; Esc đóng. Danh sách/báo cáo = trang. Xác nhận = `window.confirm`; toast đen giữa dưới. Mọi `<select>` thay bằng menu tự vẽ có tìm (combo.js, select-ui.js).
- **Thẻ bước LSX** (production.js CSS `.pr-st` + wo-flow.js): hàng ngang cuộn, thẻ 272px bo 6, viền trên 3px (xám chưa làm, xanh lá `done`, accent + vầng `run`), số thứ tự vuông bo 5, nối bằng đường + mũi tên; trong thẻ: tên/tổ, người/máy, số lượng, nút. Kanban `.pr-card` 4 cột.
- **Biểu đồ** (chart-theme.js, ghi đè mọi `UI.chart`): Chart.js 4.4.1; dãy `#0a7cff #ff9500 #30b0c7 #ffbf00 #ff6482 #34c759 #5e5ce6 #ff453a`; cột nền trong .32 + viền cùng màu, không bo, ≤20px (ngang 11); đường 2.25 + vùng chuyển sắc; lưới ngang mờ, trục giá trị nét đứt; legend trên phải; tooltip trắng; donut cutout 76% + legend HTML bên phải, số ở giữa; heatmap pha nhạt 50% chữ đen; không animation. Thanh tiến độ HTML vuông, màu nhạt (wo-flow.js).
- **Mobile**: gần như không có. Chỉ media query desktop: 1400/1380/1366/1300/1200 (giảm cột lưới, thu toolbar), 1100/1000/900 (vài lưới riêng). Sidebar 252px không thu, không hamburger; drawer 94vw; bảng cuộn ngang.

## (1) Luồng đầu cuối

```
Khách hàng --> Sản phẩm --(BOM, quy trình)--> Bảng tính giá [Nháp -> Đã duyệt]
                  |
                  v
Báo giá [Nháp -> Đã gửi -> Chấp nhận]
   |--"Tạo hợp đồng"--> Hợp đồng [Nháp -> Đang thực hiện]   thu tiền HĐ: chỉ cộng contract.paid (không vào sổ quỹ)
   |                         |
   |--"Tạo đơn hàng"---------+--"Tạo đơn hàng"--> Đơn hàng [Mới]  ==> công nợ phải thu phát sinh NGAY
                                                     | "Đẩy sản xuất": 1 lệnh / dòng (không có kế hoạch trung gian)
                                                     v                        đơn -> Đang sản xuất
                          Lệnh SX [Chờ SX]  (màn "Kế hoạch SX" = danh sách này; cũng tạo tay được)
                             |-- Kế hoạch nguyên liệu: thiếu --> Đề xuất mua [Chờ duyệt -> Đã duyệt]
                             |                                       | makePO: 1 PO / NCC
                             |                                       v
                             |                      PO [Nháp -> Đã gửi] --receivePO (đủ 100%)--> +tồn NVL (PN-, giá BQ)
                             |                                       |                           công nợ phải trả
                             | "Phát hành" -> Đang SX
                             |-- "Lấy NVL" ---------------> -tồn NVL (PX-)
                             |-- "Hoàn nhập" -------------> +tồn NVL (HN-)
                             |-- bước: người, máy, SL đạt/lỗi --> lương khoán, giá thành SX, OEE (không ghi kho)
                             |-- gia công ngoài (không ghi kho) --> công nợ / phiếu chi; hàng hỏng -> phiếu lỗi
                             |-- KCS --> lỗi --> báo cáo lỗi, thiệt hại (không chặn, không ghi kho)
                             '-- "Nhập thành phẩm" (1 lần) ---> +tồn TP (NTP-), lệnh -> Hoàn thành
                                                     |
                 Phiếu "Xuất thành phẩm" (XTP-, chọn đơn) : -tồn TP, đơn -> Đã giao một phần / Hoàn thành
                             (biên bản giao hàng chỉ là bản in; không có hóa đơn)

Phiếu thu (gắn đơn) --> order.paid + --> sổ quỹ
Phiếu chi [Chờ duyệt -> Đã duyệt -> Đã chi] (gắn PO) --> po.paid + --> sổ quỹ
"Ghi nhận thanh toán" trên PO --> po.paid + (KHÔNG vào sổ quỹ)
Tồn quỹ = đầu kỳ cứng + thu - chi đã chi  -->  dự báo 8 tuần = + phải thu/phải trả theo hạn + chi định kỳ
```

Công nợ (không có hóa đơn/phiếu nhập mua): phải thu = đơn khác `Hủy` (tổng gồm VAT - đã thu); phải trả = PO theo trạng thái + nợ đầu kỳ + gia công ngoài (công thức ở mục Mua hàng, Tài chính).

## (2) Điểm giả, không nhất quán

### CRM

| # | Vấn đề | file:line |
|---|---|---|
| 1 | "Gửi khách" chỉ đổi trạng thái + toast, không gửi gì | crm-b.js:477 |
| 2 | Popup đẩy SX ghi hạn lệnh = ngày giao −3; buildWorkOrder dùng −2; thực tế chạy createWorkOrder: hôm nay+10 (buildWorkOrder là code chết) | pushPopup, crm-b.js:645; production.js:255 |
| 3 | Đơn từ HĐ không trừ chiết khấu, đơn từ báo giá/form thì trừ → tổng đơn lệch giá trị HĐ | crm-b.js:456-464 vs 568-577 |
| 4 | HĐ có items riêng khi tạo bằng form nhưng tab Hạng mục, bản in, "Tạo đơn hàng" đều đọc items của báo giá; bản in Điều 1 (tổng theo báo giá) có thể khác value ở Điều 2 | crm-b.js:253, 568, 579 |
| 5 | contract.paid, order.paid, phiếu thu là 3 sổ tách rời; dữ liệu mẫu HĐ lấy paid trước khi order.paid bị tính lại từ phiếu thu | crm-b.js:551; data-crm.js:223-226; data-dtv.js:62 |
| 6 | Công nợ/doanh thu tính cả đơn `Mới` chưa giao | schema.js:202-203 |
| 7 | Phụ cấp tổ trưởng/KCS, điện, nước, mặt bằng, 4,5% là hằng số trong code | data-crm.js:101, 116-119 |
| 8 | Xóa đơn không xóa lệnh SX; xóa lệnh không hoàn `items.planned`; xóa KH/SP/báo giá để lại ref mồ côi | core.js Drawer; crm-b.js:671 |
| 9 | Nút Sửa của báo giá/HĐ/đơn không có bảng dòng: đơn và HĐ không sửa được hàng sau khi tạo; báo giá `Chấp nhận` vẫn sửa được | crm-b.js:280, 710 |
| 10 | `shipping` được tính nhưng không có trường nhập; lọc nhóm khách `Xuất khẩu` (VAT 0%) không bao giờ khớp nhóm của profile | crm-b.js:165, 189 |
| 11 | Tạo HĐ/đơn từ báo giá `Từ chối`/hết hạn vẫn được và đổi thành `Chấp nhận` | crm-b.js:445-462 |
| 12 | Panel "Sắp tới" của lịch (sideHtml) không được vẽ (không có `[data-scs]`); nhật ký mẫu sinh lúc chạy; đính kèm chỉ là tên tệp | sales-cal.js (render, seedActs) |
| 13 | Điều khoản phạt 0,5%/ngày trần 8%, bảo hành 12 tháng, hạn đợt 2 +30 ngày viết cứng, không theo paymentTerm/shelfLife | dtv-menu.js:28; crm-b.js:538 |
| 14 | Giá vốn đơn dùng productCost hiện tại (fallback 75% giá), báo giá dùng cost snapshot | crm-b.js:161, 174 |
| 15 | Biên bản giao hàng khi chưa có phiếu xuất vẫn in SL giao = SL đặt | dtv-menu.js:23-24 |

### Sản xuất

| Vấn đề | file:line |
|---|---|
| "Lấy bù NVL" vẫn mở SL = đủ định mức và ghi loại `Xuất NVL` (không bao giờ tạo `Xuất bù NVL`): dễ xuất gấp đôi | production.js:779, 732-742 |
| Không kiểm tồn khi xuất, tồn có thể âm | production.js:737-741 |
| Nhập thành phẩm chỉ 1 lần: bỏ tích "Đóng lệnh" thì không nhập phần còn lại được | production.js:779, 759 |
| Sản lượng/lương khoán bỏ qua `byWorker` (chia đều), trong khi thẻ bước và KPI HR dùng `byWorker` | master.js:82-86 vs production.js:523; hr-kpi.js:10 |
| Nhân công giá thành = lương khoán + toàn bộ lương ngày công công nhân: có thể tính trùng | prodcost.js:126-137 |
| Gia công ngoài không vào giá thành (category không thuộc mgmtCats, collect không đọc outsourcing) | prodcost.js:141 |
| Lệnh đẩy từ đơn hàng lấy hạn = hôm nay+10, không theo ngày giao | crm-b.js:665; production.js:255 |
| 3 cách tính % tiến độ (lệnh: 50% bước chạy; Gantt: theo phút; `woPartProgress` cũ) | production.js:233; gantt.js:80; schema.js |
| Popup tạo lệnh cho chọn mọi SP, nhãn schema ghi "Bộ sản phẩm"/lọc kind `Bộ` (mã cũ) | production.js:849-851; schema.js SCHEMA.workorders |
| Đổi quy trình không sinh lại `mats` | production.js:421 |
| "Cần mua" ở kho (mọi lệnh `Chờ sản xuất`, đang đặt chỉ PO `Đã gửi`) khác "Kế hoạch nguyên liệu" (lệnh được chọn chưa xuất, đang đặt = mọi PO trừ Nháp/Hủy/đã nhận) | purchase.js:53-59, schema.js:191 vs production.js:798-808 |
| Tabs `data-pc-tab` không tồn tại (mã chết trong prodcost) | prodcost.js:303-322 |
| `byWorker`, lịch, gia công ngoài trong dữ liệu mẫu là suy ra bằng mã, không phải số liệu thật | data-prod.js:105; data-dtv.js:64-93 |

### Kho, Mua hàng, Tài chính

- purchase.js:230-231 người duyệt đề xuất ghi cứng 'Lưu Văn Danh' (không có trong danh sách nhân viên profile.js); không có phân quyền.
- purchase.js:415 thanh toán PO trực tiếp không sinh phiếu chi: sổ quỹ và dự báo không thấy; lịch sử `po.payments` cũng không bị gỡ khi xóa/sửa phiếu chi (dtv-core.js:92).
- crm-b.js:564 thu tiền trên hợp đồng ghi `contract.paid/receipts[]` riêng, không phải phiếu thu, không vào công nợ đơn hàng và sổ quỹ.
- Phiếu thu chỉ gắn khách (không orderId) không giảm công nợ; phiếu thu gắn đơn làm lệch nếu đơn đã có `paid` nhập tay.
- Bốn công thức nợ khác nhau (schema.js:201/203, dashboard.js:179-227, crm thu hợp đồng): màn NCC không tính PO đang giao, không trừ phiếu chi không gắn PO; màn Công nợ thì có.
- outsource.js:42 gắn `paymentId` ngay khi phiếu chi còn `Chờ duyệt`, nợ gia công biến mất trước khi trả.
- Form Sửa cho đặt thẳng status/paid của PO, status phiếu chi, qty/giá NVL, qty TP: đổi số mà không có phiếu kho (purchase.js:41-44, inventory.js:22-37). Xóa PO không đảo tồn kho.
- production.js:741 xuất NVL không chặn vượt tồn; `Xuất bù NVL` có loại nhưng không có nút.
- production.js:802 đọc `l.received` trên dòng PO nhưng không nơi nào ghi.
- VAT mặc định PO: form 5% (purchase.js:49), tính toán 10% khi trống (schema.js:200); gia công ngoài cố định 8% (outsource.js:6).
- schema.js còn định nghĩa phiếu/kho linh kiện và SCHEMA cũ bị inventory.js, purchase.js ghi đè; dùng bản ghi đè.
- Hạn thu dùng ngày giao dự kiến của đơn, không phải ngày xuất kho thật (dashboard.js:226) dù tooltip nói "ngày giao" (cashbook.js:30).
- Tồn quỹ đầu kỳ ghi cứng trong hồ sơ, không có màn sửa; dashboard có mặc định khác 1,5 tỷ (dashboard.js:404).

### Dashboard, Máy, Chất lượng, Hệ thống

- Phân quyền, người dùng, IP nhật ký chỉ là dữ liệu mẫu; không áp quyền (settings.js:92-117). Email mới mặc định `@luudanh.vn` (settings.js:198), sót từ dự án khác.
- Ba cách tính giá vốn đơn: price×0,68 khi giá vốn ≤0 (dashboard.js:163-166), price×0,75 khi không có giá thành (crm-b.js:174, bản đang hiệu lực; bản 0,8 trong schema.js đã bị ghi đè), còn lại productCost. Công nợ phải thu: dashboard theo receipts, `Calc.customerDebt` theo `order.paid` (schema.js).
- Phải trả: dashboard gồm PO `Đã gửi` (chưa nhận) + gia công; `Calc.supplierDebt` chỉ PO `Đã nhận hàng` + gia công chưa có phiếu chi (schema.js:201, outsource.js:15), không xét phiếu chi không gắn PO.
- `Calc.opProfitTotal/opProfitByMonth/cashBalanceAt` được gọi (dashboard.js:377,402,438) nhưng không định nghĩa ở đâu → luôn chạy nhánh dự phòng. Số dư đầu mặc định khác nhau 1,5 tỷ (dashboard.js:404) và 1,15 tỷ (cashbook.js:5), profile đè 1,15.
- KPI "lỗi chưa đóng" loại cả trạng thái 'Đóng' không tồn tại (dashboard.js tab sản xuất).
- Tỉ lệ lỗi qcreport cộng lỗi hai lần vào mẫu số (losses.js:15-17).
- Hằng số cứng: thuế 20%; phạt trễ 0,5%/8%; +25.000 giờ máy; +45.000 dừng máy; 208 giờ; 0,6×giá thành; DC 60 ngày; "25 ngày"/"300 ngày"; giờ hiện tại 14:00 (equip.js:9,11); hạn mức duyệt chi 5/50 triệu (dtv-core.js).
- Giao trễ: đơn Hoàn thành dùng `deliveryDate` làm ngày giao thực; không có promiseDate thì trễ luôn = 0 (losses.js:31).
- `actual` của tiêu chí KCS không so với `std`; "Đạt" là tick tay (qc.js:116). Xóa lỗi không bỏ cờ `hasDefect` (qc.js:153).
- Linh kiện nhập/xuất ngoài `vouchers`/`Stock.post` dù có loại phiếu 'Nhập/Xuất linh kiện' (schema.js) không màn nào ở đây dùng. `partsCost` vừa nhập tay vừa cộng từ thay linh kiện.
- SCHEMA máy/bảo trì/parts trong schema.js (có `oee`, `parts[]`, `hourRate`) bị machines.js/equip.js ghi đè; tài liệu theo bản ghi đè.

## (3) Chưa xác định

**CRM**

- Không chạy demo: hiển thị thực tế, thứ tự nút do các lớp vá (cb2-grp) chưa kiểm bằng mắt.
- Demo không nêu quy tắc duyệt báo giá/đơn, giới hạn công nợ, hay ai được duyệt giá thành.

**Sản xuất**

- Ai được phép phát hành/xuất kho: demo không có phân quyền ở các màn này.
- OEE không được dùng/tính trong các màn sản xuất (xem phân hệ Máy).
- Nội dung `Calc.payroll`, `deprMonth`, `costing` (phân hệ khác); chưa chạy demo nên mô tả giao diện suy từ CSS/HTML.

**Kho, Mua hàng, Tài chính**

- Chưa chạy demo: hành vi suy từ mã.
- Giá vốn TP nên cập nhật theo quy tắc nào (demo giữ nguyên lúc tạo mã).
- Ai được duyệt/chi thực tế (chỉ có nhãn hạn mức); tài khoản ngân hàng/quỹ tách hay gộp.
- Quyền theo màn (thuộc settings.js, ngoài phạm vi).

**Dashboard, Máy, Chất lượng, Hệ thống**

- Tab "Công thức lương", "Phân bổ chi phí", "Tổ chức", "Mã chứng từ" không đọc nội dung (ngoài yêu cầu).
- Chưa chạy demo: thứ tự ghi đè CSS/giao diện thực tế suy từ mã.
- Công thức biểu đồ tab Nhân sự và `Calc.payroll` chưa đọc (HR ngoài phạm vi).

