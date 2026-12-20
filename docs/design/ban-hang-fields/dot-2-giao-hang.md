# Bán hàng đợt 2 — Phiếu giao hàng

Một loại mới: `deliveryNote` (Phiếu giao hàng, `PGH-{YYYY}-{#####}`, in theo 02-VT). **Ghi sổ kho (xuất kho giao khách) và giá vốn.** Chỉ chạy khi Kho bật (`typesNeeding: ['stock']`). Chạy sau đợt 0, song song được với đợt 1 (phiếu giao lập không đơn); "Tạo ▾" từ đơn bán chỉ hoạt động khi cả hai xong.

Nguồn ERPNext (v15): `stock/doctype/delivery_note/delivery_note.py`, `controllers/selling_controller.py` (`set_incoming_rate`:639), `controllers/status_updater.py`, `controllers/sales_and_purchase_return.py`.

## 1. Đầu phiếu `deliveryNotes`

| fieldname ERPNext | cột erp2 | nhãn | kiểu | bắt buộc | mặc định / nguồn | sửa sau duyệt |
| --- | --- | --- | --- | --- | --- | --- |
| customer, customer_name | `customer`, `customerName` | Khách hàng | | ✓ | | Không |
| posting_date, posting_time | `postingDate`, `postingTime` | Ngày giờ giao | date, time | ✓ | hôm nay | Không (ghi sổ kho theo đó) |
| set_posting_time | `setPostingTime` | Sửa ngày giờ | boolean | | | Không |
| company | `company` | | | ✓ | | Không |
| set_warehouse | `setWarehouse` | Kho xuất | link | ✓ cho hàng tồn kho | đơn bán → thiết lập kho | ✓ trước duyệt |
| currency, conversion_rate, selling_price_list, price_list_currency, plc_conversion_rate | | | | ✓ | như đơn bán | Không |
| tax_category, taxes_and_charges, apply_discount_on, additional_discount_percentage, discount_amount | | | | | | Không |
| customer_address, shipping_address_name, contact_person | | Địa chỉ giao… | | | | ✓ |
| po_no, po_date | `poNo`, `poDate` | Số đơn của khách | | | từ đơn bán | ✓ |
| transporter, transporter_name, driver, driver_name, lr_no, lr_date, vehicle_no | `transporter`, `transporterName`, `driver`, `driverName`, `lrNo`, `lrDate`, `vehicleNo` | Đơn vị vận chuyển, Tài xế, Số vận đơn, Ngày vận đơn, Biển số xe | string | | | ✓ |
| print_without_amount | `printWithoutAmount` | In không thể hiện tiền | boolean | | | ✓ |
| is_return, return_against | `isReturn`, `returnAgainst` | Phiếu trả, Trả theo phiếu | | | đợt 4 | Không |
| per_billed | `progressInvoiced` | Đã lập hoá đơn (%) | decimal(7,2) | | máy | |
| per_returned | `progressReturned` | Đã trả (%) | decimal(7,2) | | máy | |
| status | | | | | derive | |
| `consignment` | `isConsignment` | Gửi bán / ký gửi | boolean | | không; đợt 7 | Không |
| total_*, grand_total, in_words, base_* | | | | | máy | |
| tc_name, terms, remarks | | | | | | ✓ |

Bỏ: `campaign`, `sales_partner`, `commission_rate`, `sales_team`, `installation_status`, `per_installed`, `issue_credit_note` (v15; tạo phiếu trả đi qua nút trả hàng đợt 4), `is_internal_customer`, `represents_company`, `inter_company_reference`, `auto_repeat`, `pick_list`, `packed_items` (bộ sản phẩm; để sau).

## 2. Dòng `deliveryNoteItems`

| cột erp2 | nhãn | kiểu | bắt buộc | ghi chú |
| --- | --- | --- | --- | --- |
| `itemCode`, `itemName`, `description` | | | ✓ | |
| `qty`, `uom`, `conversionFactor`, `stockUom`, `stockQty` | Số lượng, ĐVT | | ✓ | qty > 0 (phiếu trả âm xem đợt 4) |
| `priceListRate`, `discountPercentage`, `discountAmount`, `rate`, `amount`, `netRate`, `netAmount`, `base*` | | | | |
| `warehouse` | Kho xuất | link | ✓ | đầu phiếu |
| `batchNo`, `serialNo` hoặc bảng `deliveryNoteItemSerials` | Lô, Sê-ri | | ✓ khi hàng theo dõi | dùng bộ chọn lô/sê-ri của sổ kho hiện có; hàng theo lô chọn FEFO/FIFO theo phương pháp |
| `againstSalesOrder`, `soDetail` | Theo đơn bán | link | | nguồn "Lấy dòng từ" |
| `againstSalesInvoice`, `siDetail` | (ẩn) | | | khi hoá đơn kiêm xuất kho (đợt 3) |
| `dnDetail` | (ẩn) | | | dòng gốc của phiếu trả |
| `incomingRate` | Giá vốn | decimal(21,9) | | máy: giá vốn lấy từ sổ kho lúc ghi (selling_controller.py `set_incoming_rate`:639); phiếu trả theo giá vốn dòng gốc |
| `expenseAccount`, `costCenter`, `project` | (ẩn khi Kế toán tắt) | link | | giá vốn: TK 632 mặc định, theo mặt hàng |
| `invoicedQty` | Đã lập hoá đơn | decimal | | máy |
| `returnedQty` | Đã trả | decimal | | máy |
| `targetWarehouse` | bỏ | | | chuyển kho nội bộ, ngoài phạm vi |

## 3. Quy trình, tiến độ và trạng thái

`process.from.salesOrder`: `{ fields, lines: { line: 'salesOrderItems', from: 'deliveredQty', quantity: { from: 'qty', to: 'qty' }, takenFrom: 'soDetail', into: 'deliveryNoteItems' } }`; ghi `deliveredQty` của dòng đơn khi duyệt (delivery_note.py `status_updater`:166-212; `overflow_type: delivery`, cho vượt theo `overDeliveryAllowance`, bỏ qua kiểm vượt cho hàng không theo dõi tồn, status_updater.py:236-335). Phiếu giao từ hoá đơn (đợt 3, `siDetail`): ghi `deliveredQty` của dòng hoá đơn với `no_allowance`.

`progressInvoiced(phiếu) = Σ invoicedQty / Σ qty` (cân theo tiền); trạng thái (status_updater.py:89-98):

| Điều kiện | Hiển thị |
| --- | --- |
| nháp | Nháp |
| huỷ | Đã huỷ |
| đóng | Đã đóng |
| `isReturn` | Phiếu trả |
| `progressReturned` = 100 | Đã trả hàng |
| `progressInvoiced` = 0 | Chờ lập hoá đơn |
| 0 < `progressInvoiced` < 100 | Đã lập hoá đơn một phần |
| `progressInvoiced` = 100 | Hoàn thành |

## 4. Luật kiểm

| Mã | HTTP | Khi nào | Nguồn |
| --- | --- | --- | --- |
| `SALES_ORDER_REQUIRED` | 400 | `soRequired` bật, dòng không có đơn bán (trừ phiếu trả) | delivery_note.py `so_required`:292 |
| `SALES_ORDER_ON_HOLD` | 409 | đơn nguồn đóng/tạm giữ | selling_controller.py:609 |
| `SALES_OVER_DELIVERY` | 400 | giao vượt đơn quá `overDeliveryAllowance` (trừ vai trò `overDeliveryRole`) | status_updater.py:236-335 |
| `SALES_WAREHOUSE_REQUIRED` | 400 | | |
| `SALES_STOCK_NEGATIVE` | 409 | thiếu tồn khi không cho âm (mã lỗi kho có sẵn) | `StockLedgerService` |
| `SALES_BATCH_REQUIRED` / `SALES_SERIAL_REQUIRED` | 400 | hàng theo lô/sê-ri thiếu | traceability |
| `SALES_CREDIT_LIMIT_EXCEEDED` | 409 | khi duyệt, nếu chưa lập hoá đơn đủ và không phải phiếu trả | delivery_note.py `check_credit_limit`:711 |
| `SALES_HAS_NEXT_DOC` | 409 | huỷ khi đã có hoá đơn đã duyệt | delivery_note.py `check_next_docstatus`:771 |
| `SALES_PRICE_BELOW_COST` | 400 | bật `validateSellingPrice` | selling_controller.py:400 |
| `SALES_DUPLICATE_ITEM` | 400 | | selling_controller.py:977 |

## 5. Ghi sổ

**Sổ kho**: đăng ký loại phiếu bằng `registerStockVoucherType('deliveryNote', ...)` (`server/stock/gl.ts:710`); mỗi dòng ghi xuất `stockQty` ở kho dòng theo phương pháp giá của công ty (Moving Average, FIFO, K1b; Specific Identification dùng lô/sê-ri chọn tay). Sau khi ghi, `incomingRate` của dòng là giá vốn thật, `Σ giá vốn` là `stockValueDifference`. Sửa `server/stock/traceability.ts`: thay `salesHook: 'deliveryNote'` (:736) bằng bước ghi tồn lô/sê-ri thật và thêm `deliveryNote` (và `salesInvoice` cho đợt 3) vào `VOUCHER_TABLE` (:546). Huỷ phiếu: `StockLedgerService.cancel` và repost các phiếu sau (delivery_note.py `on_submit`:534 `repost_future_sle_and_gle`).

**Bút toán** (qua `useStockGlComposer`, `buildStockGl` ở gl.ts:235-330), kê khai thường xuyên:

| Nợ | Có | Số tiền | Nguồn |
| --- | --- | --- | --- |
| 632 Giá vốn hàng bán | 155/156 (TK kho của mặt hàng) | giá vốn dòng × `stockQty` | TT99 TK 632 :1841-1875; TT133 Điều 62 :4389-4450 |

Phiếu giao **không** ghi doanh thu; doanh thu và 131 do hoá đơn ghi (đợt 3). Điều này theo TT99 TK 511 §1.5.2 (59646-1-20251573-157499.txt:417-422: chưa giao hàng thì không ghi 511) và nguyên tắc ghi nhận giá vốn cùng lúc doanh thu (:1289). Hệ quả: giá vốn ghi lúc giao, doanh thu lúc lập hoá đơn; hai thời điểm này có thể lệch kỳ (giao cuối tháng, lập hoá đơn đầu tháng sau) — ERPNext cũng như vậy; NĐ254 Điều 9 yêu cầu lập hoá đơn lúc giao nên chênh ít (cảnh báo ở đợt 3).

Kiểm kê định kỳ: `buildStockGl` trả `[]` cho phiếu xuất (không bút toán trong kỳ; 632 ghi bởi lệnh "Kết chuyển cuối kỳ"); sổ kho vẫn ghi. Hàng gửi bán: đợt 7.

Tắt Kế toán: sổ kho và bút toán giá vốn vẫn ghi dưới (như Mua hàng phiếu nhận), tài khoản máy tự điền.

## 6. Ví dụ số

Giao 10 cái hàng A, kho X, Moving Average giá vốn 80.000 → xuất kho 10 cái, `stockValueDifference` = −800.000, Nợ 632 / Có 156 = 800.000. Phiếu giao 3 cái trong 10 của đơn bán → `deliveredQty` của dòng đơn = 3; đơn "Chờ giao và lập hoá đơn". Giao tiếp 7 cái → 100% giao. Hàng theo lô: dòng chọn lô L1 (4 cái), L2 (6 cái) → hai dòng sổ kho theo lô.

## 7. Phiếu in 02-VT

Thêm mẫu cạnh `phieu-nhap-kho-01-vt.docx` trong `server/print/seeds.ts`: `phieu-xuat-kho-02-vt.docx` theo TT99 (59631-1-20251563-156499.txt:1166, :1633) và TT133 (tt133full.txt:9341, :11073, hướng dẫn :11123-11145): số, ngày, người nhận, lý do xuất, kho, bảng hàng, thủ kho, kế toán, người nhận. Hiển thị tiền hay không theo `printWithoutAmount`. Thêm tuỳ chọn "Phiếu xuất kho kiêm vận chuyển nội bộ" không thuộc đợt này (nd254-2026.txt:117, :120).

**Hai mẫu in để chọn (chủ dự án 19/12/2026).** Phiếu giao hàng có hai mẫu chuẩn, mỗi mẫu một tệp cho từng chế độ (TT99, TT133), người in chọn ở màn In:
- "Phiếu xuất kho (có giá)": đủ cột 3 Đơn giá, cột 4 Thành tiền, dòng Cộng và "Tổng số tiền (viết bằng chữ)".
- "Phiếu xuất kho (không giá)": cùng Mẫu số 02 - VT, cột 3, 4, dòng Cộng tiền và tổng tiền bằng chữ để trống (giữ khung cột, không xoá cột). Dùng cho liên giao thủ kho và người nhận hàng.

Căn cứ: cả hai thông tư chỉ có MỘT Mẫu 02 - VT, cột 3, 4 do kế toán ghi sau ("Cột 3, 4: Kế toán ghi đơn giá (tùy theo qui định hạch toán của doanh nghiệp)", "Liên 2: Thủ kho giữ … chuyển cho kế toán để kế toán ghi vào cột 3, 4"; TT99 congbao 59634-1-20251565-156699.txt:372-374, :387-388; TT133 tt133full.txt:11139-11141, :11155-11156). Bản không giá là chính mẫu đó khi cột 3, 4 chưa ghi. TT99 Điều 9 khoản 2 còn cho doanh nghiệp sửa, bổ sung biểu mẫu (59631-1-20251563-156499.txt:187-198). Mẫu mặc định chọn sẵn theo cờ `printWithoutAmount` của phiếu (ERPNext Delivery Note `print_without_amount`): bật thì chọn sẵn mẫu không giá.

## 8. Migration

Làm thành năm migration, tiền tố `2026122601xx` (tiền tố `202612240300` cũ sẽ xếp trước các migration đã chạy):

- `202612260100_sales_delivery_notes`: dòng `deliveryNoteItems`, thuế `deliveryNoteTaxes`, `deliveryNoteItemTaxDetails`, các cột còn thiếu của `deliveryNotes`, khoá duy nhất.
- `202612260110_sales_delivery_index_gaps`: quan hệ `…Record`, quan hệ dòng, index cột lọc (trigram trên PostgreSQL).
- `202612260120_sales_delivery_line_indexes`: index cột lọc của dòng và thuế.
- `202612260130_sales_delivery_posting_status`: `postingStatus` (mọi chứng từ ghi sổ đều cần).
- `202612260140_sales_delivery_order_number`: `salesOrderNumber` (danh sách hiện số đơn bán mà không nối bảng).

Không làm bảng `deliveryNoteItemSerials`: số sê-ri là chữ `serialNo` trên dòng. Chưa có màn quét sê-ri.

## 9. Đối chiếu ERPNext (nhánh develop)

`delivery_note.py`: status_updater :168, so_required :290, on_submit :546, on_cancel :584, check_credit_limit :616, check_next_docstatus :656, update_billing_status :681. `selling_controller.py`: validate_selling_price :426, check_sales_order_on_hold_or_close :663, set_incoming_rate :702, validate_for_duplicate_items :1068. `status_updater.py`: get_status :308, validate_qty :357, check_overflow_with_allowance :552, limits_crossed_error :598.

## 10. Đối chiếu thông tư với mẫu in

Nhãn của mẫu 02 - VT khớp văn bản gốc:

- TT99: `59631-1-20251563-156499.txt:1633-1665` (mẫu: "Họ và tên người nhận hàng", "Lý do xuất kho", "Xuất tại kho (ngăn lô)", cột A B C D 1 2 3 4, "Cộng", "Tổng số tiền (viết bằng chữ)", "Số chứng từ gốc kèm theo", chữ ký) và mục lục `:1166`. Hướng dẫn `59634-1-20251565-156699.txt:372-374` (cột 3, 4 do kế toán ghi), `:387-388` (liên 2).
- TT133: `tt133full.txt:9869` (mẫu), `:9341` (mục lục), `:11073`, hướng dẫn `:11115-11145`, liên 2 `:11155-11156`.

## 11. Test

- `tests/server/sales-delivery-core.test.ts`: duyệt (sổ kho, giá vốn, bút toán 632/156, tiến độ đơn), huỷ, giao vượt đơn bị chặn, kiểm kê định kỳ không bút toán, 401, người thiếu nhóm "Giá và chi phí" (tiền ẩn, mẫu có giá bị từ chối, mẫu không giá in được).
- `tests/server/sales-delivery-migrations.test.ts`: xuống rồi lên lại cả năm migration.
- `tests/client/features.test.tsx`: Kho tắt đóng loại phiếu; Kế toán tắt ẩn tài khoản chi phí, trung tâm chi phí, dự án trên dòng.

## 12. Quyết định đã chốt

1. Giá vốn ghi lúc giao hàng (như ERPNext) khi chưa có hoá đơn. Chênh lệch kỳ báo ở đợt 3.
2. Chỉ ghi sổ kho khi hàng theo dõi tồn kho; hàng dịch vụ trên phiếu giao bỏ qua.
3. 02-VT: đơn giá và thành tiền là giá vốn kho (`incomingRate`), không phải giá bán.
4. Nhóm tiền của phiếu giao tên "Giá và chi phí" (khoá `price`, `highRisk`), không cấp cho vai trò nào; thủ kho không thấy tiền, mẫu có giá bị từ chối (`PRICE_GROUP_REQUIRED`).
5. Phiếu giao trả hàng (`isReturn`) để đợt 4.

## 13. Đối chiếu bản dựng với mẫu đã duyệt, theo từng trạng thái (vòng ba, 2026-12-20)

Ảnh bản dựng: `storage/ui-workflow/ban-hang/dot-2/` (`pgh-<màn>-<bat|tat|khonggia>-<độ rộng>.png`, độ rộng 1440, 1165, 1140, 1024, 768, 390). Ảnh mẫu: `storage/ui-workflow/ban-hang/mau/phieu-giao-<trạng thái>[-kt]-<độ rộng>.png`. "Khớp" chỉ ghi sau khi đặt hai ảnh cạnh nhau.

| Trạng thái (mẫu) | Bản dựng | Kết luận | Khác mẫu, và vì sao |
| --- | --- | --- | --- |
| Nháp (`nhap`, `tao`) | `pgh-nhap-*` | Khớp ở 1440 và 390 | Giờ giao viết 24 giờ ("14:00", ô `TimeInput` chung). Ở 390 Kho xuất một hàng riêng để tên kho không bị cắt (luật 22). |
| Thiếu tồn (`thieu-ton`) | `pgh-nhap-*` | Khớp | "thiếu 4" là chip đỏ dưới tên mặt hàng, không nằm trong ô số (luật 22b, màu số). |
| Quét sê-ri (`giao-quet`) | `pgh-quet-*`; `pgh-len-xe-quet-*` ở 390 | Khớp dải cảnh báo; màn quét 390 khớp | Màn camera dùng nút "Camera" của `ScanCamera` (trình duyệt không cho khung xem trước nhúng sẵn). |
| Giao hôm nay (`hom-nay`, 390) | `pgh-hom-nay-bat-390.png` | Khớp | Danh sách thẻ, "Gọi", "Mở phiếu", số phiếu chưa giao / đã giao / chờ hoá đơn từ hôm qua. |
| Hàng lên xe (`giao-mo`, `giao-du`, 390) | `pgh-len-xe-bat-390.png`, `-tick-`, `-du-` | Khớp | Tích lưu ở máy chủ (`loaded`); dòng giữ sê-ri tự tích khi đủ; "Xác nhận đã giao" chỉ bật khi mọi dòng đã lên xe. |
| Danh sách (`list`, `hom-nay`) | `pgh-ds-*` | Khớp | Phiếu đã xác nhận trước, chưa lập hoá đơn trước, ngày mới trước; nháp đứng cuối. Dòng phụ "N ngày chưa lập hoá đơn" có trong mã (cần phiếu cũ hơn một ngày); chưa có ảnh vì dữ liệu mẫu chụp trong ngày. |
| Chi tiết đã xác nhận (`chi-tiet`) | `pgh-xong-*` | Khớp | Không có "Sửa đổi" và "Tạo bản sao", như mẫu `thao-tac` (trang bản ghi dùng chung vẫn có hai thao tác này cho đơn mua, nhận hàng). |
| Đã huỷ (`da-huy`) | `pgh-huy-*` | Khớp | Khung đỏ "Đã huỷ <ngày>, <người huỷ>." đọc từ nhật ký; lý do chỉ hiện khi thao tác huỷ có lý do (hiện không hỏi). |
| Giao đủ đơn | `pgh-du-*`, `don-ban-du-*` | Chưa đặt cạnh mẫu | |
| Chờ lập hoá đơn (`cho-hd`), Một phần hoá đơn, Hoàn thành, Đã đóng, Đã trả, Phiếu trả | Chưa dựng | Đợt 3 và 4 | Cần hoá đơn bán, trả hàng và bước xử lý của phiếu; phiếu xác nhận hiện ở trạng thái "Đã duyệt". |

Ba chế độ ở sáu độ rộng: `bat` (Kế toán bật), `tat` (không chữ kế toán nào, kiểm bằng máy), `khonggia` (vai trò không có nhóm "Giá và chi phí": không cột giá, không bút toán, không công tắc in tiền). Máy chấm giao diện `2026-12-20-giao-hang-7` (8 màn gồm hai màn điện thoại, 4 độ rộng): 0 lỗi chắc chắn, còn 3 "nghi" luật 17 (tiền vốn hiện ở dòng bút toán và nhóm Tiền).

## 14. Bổ sung sau vòng hai và ba

- Đơn bán, khi Sản xuất bật: cột Mặt hàng tối thiểu 14rem, ĐVT `minmax(6rem,max-content)`, cột tiến độ 5.5rem, đầu cột tối đa 2 dòng; thêm cột thì bảng cuộn ngang. Thẻ dòng ở 390 có "Đã ra lệnh / Đã sản xuất" khi lớn hơn 0.
- "Tạo ▾": `registerCreateMenuEntry` nhận thêm `dialog` (component lazy `{ orderId, recordId, record, onClose }`); cách dùng ở `.agents/rules/sales.md`.
- Phiếu in 02-VT: cột "Mã số" rộng hơn, cỡ chữ mã 9 pt, mã một dòng; dòng "Nợ … Có …" trống khi Kế toán tắt (`blankAccountsWhenClosed`, có test); người nhận là người liên hệ, địa chỉ (bộ phận) là tên khách kèm địa chỉ giao. Ảnh: `pdf/tt99-co-gia.png`, `tt99-khong-gia.png`, `tt133-co-gia.png`, `tt133-khong-gia.png`.
- Hàng lên xe: migration `202612260410_sales_delivery_line_loaded` (cột `loaded` của dòng phiếu), `POST /api/sales/deliveryLoad`, `POST /api/sales/deliverySerials`; test `sales-delivery-core` (SQLite và PG).

## 15. Vòng bốn (2026-12-20)

- Màn quét sê-ri 390: `ScanCamera` có thêm `inline` (camera chạy ngay trong khung tối của trang, không nút, không hộp thoại) và `continuous` (quét liền, bỏ mã trùng trong 2,5 giây). Nơi khác giữ cách cũ. Trình duyệt không có camera hay `BarcodeDetector`: khung nói rõ lý do, ô gõ sê-ri vẫn dùng. Dòng "Vừa quét <sê-ri>. Còn N sê-ri." (hoặc "Đủ sê-ri."), ô gõ sê-ri bo góc `rounded-lg`. Ảnh chụp bằng trình duyệt không camera nên khung chỉ hiện dòng lý do; khung camera chạy thật chưa chụp được trên máy này.
- "Giao hôm nay" 390: giờ hẹn và số dòng hàng in đậm; dòng "N phiếu chờ lập hoá đơn từ hôm qua" khi N lớn hơn 0 (dữ liệu thử không có phiếu cũ nên ảnh chụp trả tổng 2 trong trình duyệt); phụ đề có xe và tài xế vì mẫu nháp có nhóm "Vận chuyển" (`vehicleNo`, `driverName`, cũng là trường của ERPNext).
- Chip "Lô …, hạn …" hiện cả ở thẻ dòng của phiếu đã đọc, không chỉ lúc đang soạn.
- Dòng phụ "N ngày chưa lập hoá đơn" có ở cột Trạng thái của bảng và ở thẻ điện thoại; ảnh chụp dời ngày trong câu trả lời của danh sách (chỉ trong trình duyệt), vì phiếu xác nhận không lùi ngày được khi sổ kho đang ghi giờ hiện tại.
- Tài khoản không có nhóm giá: trang tạo phiếu chuyển về danh sách khi không có quyền tạo (không gọi `documents/deliveryNote/draft`, nên hết lỗi 403 trong console); màn lên xe ở chế độ chỉ xem, không có nút quét. Đã xem toàn bộ ảnh `khonggia`.
- Tự soát 11 dòng (cuối `components.md`) trên ảnh `bat`, `tat`, `khonggia` ở 1440 và 390 vòng này, 1165, 1140, 1024, 768 từ vòng ba (không đổi bố cục ở các độ rộng đó): không số bị cắt, số lượng và ĐVT hai cột, màu chữ số bình thường, trạng thái bằng chữ có màu, không cuộn ngang, không lỗi console, không yêu cầu hỏng. Máy kiểm tự động ở vòng ba: 0 lỗi chắc chắn.
