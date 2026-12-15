# Lõi sổ kho (K1a, server)

Đọc file này trước khi đụng sổ kho, tồn kho (bin), tính giá vốn, tính lại, khoá sổ kho hay bút toán kho. Đặc tả: `docs/design/kho-fields/k1-loi.md`, `k1-phuong-phap.md`, `k-thiet-lap.md`. Chưa có màn hình: K1a chỉ có server.

## Bảng (migration `202612160900_stock_core`)

- `stockLedgerEntries` (SLE): sổ chi tiết; mọi con số kho đều từ đây. Khoá duy nhất `(itemCode, warehouse, seq)`. `seq` tăng dưới khoá bin của cặp, nên thứ tự `(postingDatetime, seq)` là tuyệt đối. Dòng huỷ không bị xoá: dòng cũ `isCancelled`, thêm dòng đảo.
- `stockBins`: số dư mỗi cặp (mặt hàng, kho) và là ổ khoá của cặp; `lastSeq` là bộ đếm `seq`. Khoá duy nhất `(itemCode, warehouse)`.
- `repostItemValuations`: lệnh tính lại giá vốn. `dedupeKey` (`item|warehouse`) duy nhất khi còn `Queued`: một lệnh chờ cho mỗi cặp, lệnh thứ hai chỉ kéo ngày bắt đầu sớm lại. Con trỏ `cursor*` cho phép chạy tiếp.
- `stockClosingEntries`: phiếu khoá sổ kho. `stockRepostingSettings` (một hàng `main`): khung giờ cho phép tính lại. `warehouseTypes`: bảng thường, không phải catalog; loại `transit` do mã biết.
- Cột thêm: mặt hàng (`isStockItem`, `valuationMethod`, `valuationRate`, `endOfLife`, `allowNegativeStock`), kho (`account`, `warehouseType`, `defaultInTransitWarehouse`), công ty (`defaultInventoryAccount`, `stockAdjustmentAccount`, `stockReceivedButNotBilled`, `inventoryAccountingMethod`, `enableItemWiseInventoryAccount`, `valuationMethod`...), `stockSettings` (phương pháp, tồn âm, ngày đóng băng, số ngày, hai vai trò), dòng mặc định mặt hàng/nhóm hàng (`defaultInventoryAccount`).

## Dịch vụ (`server/stock/`)

- `ledger.ts` `StockLedgerService.post/cancel`: kiểm đóng băng, ngày khoá, vai trò ghi lùi; kiểm mặt hàng/kho; khoá bin theo thứ tự cố định (chèn `ON CONFLICT DO NOTHING` rồi `FOR UPDATE` tuần tự theo `pairKey` đã sắp) nên hai giao dịch chéo cặp không chết khoá; đánh `seq`; định giá từng cặp; dịch `qty_after_transaction` của các dòng sau; gom mọi chỗ tồn âm thành một lỗi. Ghi lùi ngày hoặc huỷ thì xếp lệnh tính lại bằng `enqueueRepost`.
- `strategy.ts`: `movingAverage` và `fifo`, chuyển từ ERPNext (`get_moving_average_values`, `FIFOValuation`); số kiểm chéo bằng chuỗi nhập/xuất trong `tests/server/stock-valuation.test.ts`. Không có LIFO. Thêm phương pháp mới = thêm một strategy vào danh sách, không sửa chỗ khác.
- `methods.ts`: danh sách tên hợp lệ, cổng theo chế độ và loại hàng (`allowedMethods`, `assertMethodAllowed`). Tên hợp lệ nhưng chưa tính được báo `ACCOUNTING_STOCK_METHOD_UNSUPPORTED`; tên không được phép báo `..._INVALID`. Chỉ lưu được Moving Average và FIFO.
- `item-rules.ts`: cổng phương pháp khi lưu mặt hàng; mặt hàng đã có dòng sổ thì không đổi `valuationMethod`/`isStockItem` (đổi từ đầu niên độ là phiếu của K1b).
- `gl.ts`: bút toán kho tự động khi kê khai thường xuyên (`perpetual`): từ `stockValueDifference` của dòng sổ; tài khoản kho tra theo mặt hàng, kho, kho tổ tiên, công ty; đối ứng do loại chứng từ khai (`useStockGlComposer`) hoặc `stockAdjustmentAccount`. Kê khai định kỳ thì không có bút toán. `registerStockVoucherType` nối bước duyệt/huỷ của một loại chứng từ vào sổ kho và sổ cái. `rewriteStockGl` chỉ ghi lại khi bút toán dự kiến khác bút toán đang có.
- `repost.ts` `RepostService`: nhận việc bằng một `UPDATE ... WHERE status='Queued'` nên hai tiến trình không chạy một lệnh hai lần; chạy theo cụm 1000 dòng (khoá bin, ghi con trỏ, commit mỗi cụm), rồi ghi lại bút toán theo cụm 100 chứng từ; lệnh `In Progress` treo quá 15 phút trả về `Queued`; lỗi tạm (deadlock) xếp lại, lỗi khác thành `Failed` kèm `errorLog`. Khung giờ lấy từ `stockRepostingSettings`.
- `closing.ts`: phiếu khoá sổ (Draft → Completed/Cancelled/Outdated); `complete` bị chặn khi còn lệnh tính lại chưa xong tới ngày đó; sau khi `Completed`, mọi ghi hoặc huỷ trước hoặc đúng ngày khoá bị `ACCOUNTING_STOCK_CLOSED`.
- Provider `server/providers/stock.ts`: đăng ký dịch vụ, nối `onRepostQueued` (chạy lệnh sau commit), việc quét mỗi phút `erp2.stock-repost`, và đối tượng quyền `stock.ledger`, `stock.repost`, `stock.closing`, `stock.warehouseTypes`. Không cấp quyền cho `authenticated:*` hay vai trò thành viên.

## Luật

- Chỉ ghi sổ kho qua `StockLedgerService`; không `INSERT` thẳng vào `stock_ledger_entries`.
- Số lượng/tiền làm tròn bằng `floatPrecision()` và `precisionOf(currency)`; không tự làm tròn chỗ khác.
- Lỗi mới: thêm vào `server/stock/error-reasons.ts`, khoá `accounting.errors.*` ở `client/locales/stock-core/*`, và một test.
- Việc nền phải đúng khi có từ 2 tiến trình: nhận việc bằng `UPDATE` có điều kiện, không dựa vào cờ trong bộ nhớ.
- Test: `tests/server/stock-valuation.test.ts` (thuần), `tests/server/stock-ledger.test.ts` (ứng dụng thật, SQLite), `tests/database/stock-core-migration.test.ts`. Hai người ghi cùng một cặp chỉ chạy song song thật trên PostgreSQL; trên SQLite test chỉ kiểm `seq` không trùng.

## Chưa làm (để bước sau)

Phương pháp ngoài Moving Average/FIFO (K1b, K1c); phiếu "đổi phương pháp từ đầu niên độ"; đánh số phiếu khoá (đang dùng `SCE-<id>`); thông báo lỗi tính lại tới vai trò; màn hình; nhập tồn đầu kỳ và kiểm kê (K2).
