/** The refusals of the stock core (server/stock/error-reasons.ts) and the permission titles of its tables. */

export const errors = {
  ITEM_UOM_NOT_FOUND:
    'Mặt hàng {{item}} chưa khai hệ số quy đổi cho đơn vị {{uom}}.',
  ITEM_UOM_STOCK: '{{uom}} là đơn vị tồn của mặt hàng, không cần khai quy đổi.',
  ITEM_UOM_DUPLICATE: 'Đơn vị {{uom}} đã có trong bảng quy đổi.',
  ITEM_UOM_FACTOR: 'Hệ số quy đổi phải lớn hơn 0.',
  ITEM_UOM_FRACTION: 'Đơn vị {{uom}} chỉ nhận số nguyên.',
  ITEM_PURCHASE_UOM:
    'Đơn vị mua phải là đơn vị tồn hoặc một đơn vị trong bảng quy đổi.',
  UOM_CONVERSION_SAME: 'Chọn một đơn vị khác.',
  UOM_CONVERSION_DUPLICATE: 'Đã có quy đổi giữa {{from}} và {{to}}.',
  UOM_CONVERSION_NOT_FOUND: 'Quy đổi này không còn nữa.',
  ACCOUNTING_STOCK_NEGATIVE:
    'Không đủ hàng trong kho (đang có / cần): {{detail}}.',
  ACCOUNTING_STOCK_FROZEN: 'Giao dịch kho ở ngày này đã bị đóng băng.',
  ACCOUNTING_STOCK_BACKDATED:
    'Bạn không được tạo hoặc sửa giao dịch kho có ngày trong quá khứ.',
  ACCOUNTING_STOCK_CLOSED:
    'Giao dịch kho ở ngày này đã bị khoá bởi phiếu khoá sổ kho.',
  ACCOUNTING_STOCK_EMPTY: 'Phiếu kho chưa có dòng nào.',
  ACCOUNTING_STOCK_QTY_ZERO: 'Số lượng của dòng kho phải khác 0.',
  ACCOUNTING_STOCK_VALUE_SOURCE:
    'Hàng cần đổi giá trị chưa có trong sổ kho (phiếu nhận chưa xác nhận hoặc đã huỷ).',
  ACCOUNTING_STOCK_NOT_STOCK_ITEM: 'Mặt hàng này không quản lý tồn kho.',
  ACCOUNTING_STOCK_ITEM_EXPIRED: 'Mặt hàng đã quá ngày ngừng sử dụng.',
  ACCOUNTING_STOCK_WAREHOUSE_GROUP:
    'Kho nhóm không chứa hàng; hãy chọn một kho không phải kho nhóm.',
  ACCOUNTING_STOCK_RATE_MISSING: 'Thiếu đơn giá vốn của mặt hàng.',
  ACCOUNTING_STOCK_RECEIPT_PRICE:
    'Mặt hàng {{item}} chưa có đơn giá. Người có quyền xem giá vốn phải điền đơn giá rồi mới xác nhận được phiếu.',
  ACCOUNTING_STOCK_ACCOUNT_MISSING:
    'Chưa đặt tài khoản kho cho mặt hàng hoặc kho.',
  ACCOUNTING_STOCK_UNKNOWN_ITEM: 'Mặt hàng không tồn tại.',
  ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE: 'Kho không tồn tại.',
  ACCOUNTING_STOCK_METHOD_INVALID:
    'Phương pháp tính giá này không được dùng cho mặt hàng theo chế độ kế toán hiện hành.',
  ACCOUNTING_STOCK_METHOD_UNSUPPORTED:
    'Phương pháp tính giá này chưa được hỗ trợ.',
  ACCOUNTING_STOCK_METHOD_LOCKED: 'Đã có số liệu kho nên không đổi được',
  ACCOUNTING_STOCK_METHOD_PER_COMPANY:
    'Cách tính giá chọn một lần cho cả công ty lúc thiết lập; mặt hàng không có cách riêng.',
  ACCOUNTING_STOCK_PERIOD_VALUATION_OFF:
    'Đang tắt "Chốt giá theo kỳ": hãy chọn cách tính giá không cần chốt kỳ (ví dụ bình quân di động hoặc nhập trước xuất trước).',
  ACCOUNTING_STOCK_ITEM_LOCKED:
    'Mặt hàng đã có phát sinh kho thì không đổi được trường này.',
  ACCOUNTING_STOCK_REPOST_PENDING:
    'Hệ thống đang tính lại giá vốn; thử lại khi xong.',
  ACCOUNTING_STOCK_CLOSING_DATE: 'Ngày khoá sổ không hợp lệ.',
  ACCOUNTING_STOCK_CLOSING_STATE:
    'Phiếu khoá sổ kho đang ở trạng thái không cho thao tác này.',
  ACCOUNTING_STOCK_SETTING_INVALID: 'Thiết lập kho này không hợp lệ.',
  ACCOUNTING_STOCK_RETAIL_PRICE_MISSING:
    'Mặt hàng chưa có giá bán (bảng giá hoặc giá chuẩn) để tính giá xuất theo phương pháp giá bán lẻ.',
  ACCOUNTING_STOCK_RETAIL_MARGIN_MISSING:
    'Chưa đặt tỷ lệ chênh lệch giá bán lẻ cho kho và nhóm hàng này ở ngày đó.',
  ACCOUNTING_STOCK_BOOK_RATE_MISSING:
    'Mặt hàng chưa có giá hạch toán hoặc chi phí chuẩn có hiệu lực ở ngày đó.',
  ACCOUNTING_STOCK_RATE_INVALID: 'Giá hoặc tỷ lệ không hợp lệ.',
  ACCOUNTING_STOCK_RATE_NOT_FOUND: 'Giá hoặc tỷ lệ không tồn tại.',
  ACCOUNTING_STOCK_PERIOD_INVALID: 'Kỳ không hợp lệ.',
  ACCOUNTING_STOCK_PERIOD_STATE: 'Kỳ đang ở trạng thái không cho làm việc này.',
  ACCOUNTING_STOCK_PERIOD_PREVIOUS_OPEN: 'Kỳ trước chưa chốt giá.',
  ACCOUNTING_STOCK_PERIOD_RATE: 'Không tính được giá của kỳ.',
  ACCOUNTING_STOCK_PERIOD_KIND_LOCKED:
    'Đã chốt kỳ nên không đổi được kỳ tính giá bình quân.',
  ACCOUNTING_STOCK_PERIOD_INVENTORY_METHOD:
    'Chỉ chốt giá cuối kỳ cho doanh nghiệp hạch toán hàng tồn kho theo kê khai thường xuyên.',
  ACCOUNTING_STOCK_ENTRY_TYPE:
    'Loại phiếu kho thiếu hoặc không dùng được cho phiếu này.',
  ACCOUNTING_STOCK_ENTRY_WAREHOUSE:
    'Kho của dòng không hợp với mục đích phiếu: nhập chỉ có kho nhập, xuất chỉ có kho xuất, chuyển có cả hai.',
  ACCOUNTING_STOCK_ENTRY_SAME_WAREHOUSE:
    'Kho xuất và kho nhập của phiếu chuyển trùng nhau.',
  ACCOUNTING_STOCK_ENTRY_TRANSIT:
    'Phiếu chuyển hai bước phải vào kho loại đang đi đường, và phiếu nhận phải lấy từ kho đó.',
  ACCOUNTING_STOCK_ENTRY_QTY: 'Số lượng của dòng phải lớn hơn 0.',
  ACCOUNTING_STOCK_ENTRY_ACCOUNT:
    'Tài khoản đối ứng không được là tài khoản kho; phiếu đầu kỳ phải dùng tài khoản bảng cân đối.',
  ACCOUNTING_STOCK_ENTRY_COSTS: 'Chi phí bổ sung chỉ dùng cho phiếu nhập kho.',
  ACCOUNTING_STOCK_ENTRY_RECEIPT:
    'Phiếu nhận không khớp phiếu đang đi đường: phải là phiếu đã duyệt, qua kho đang đi đường, và không nhận quá phần còn lại.',
  ACCOUNTING_STOCK_ENTRY_HAS_RECEIPTS:
    'Phiếu này còn phiếu nhận còn hiệu lực: huỷ các phiếu nhận trước.',
  ACCOUNTING_STOCK_ENTRY_TYPE_LOCKED:
    'Loại phiếu chuẩn không xoá được và không đổi được mục đích.',
  ACCOUNTING_STOCK_COUNT_DUPLICATE:
    'Một mặt hàng ở một kho xuất hiện hai lần trong phiếu kiểm kê.',
  ACCOUNTING_STOCK_COUNT_NEGATIVE: 'Số đếm và đơn giá không âm.',
  ACCOUNTING_STOCK_COUNT_OPENING_USED:
    'Tồn đầu kỳ chỉ nhập cho mặt hàng ở kho chưa có phát sinh.',
  ACCOUNTING_STOCK_COUNT_ACCOUNT:
    'Phiếu kiểm kê cần tài khoản cho hàng thiếu và hàng thừa (tồn đầu kỳ cần tài khoản đối ứng).',
  ACCOUNTING_STOCK_COUNT_NO_CHANGE:
    'Không dòng nào khác số sổ nên không có gì để ghi sổ.',
  ACCOUNTING_STOCK_BATCH_REQUIRED:
    'Mặt hàng quản lý theo lô: dòng phải chọn lô.',
  ACCOUNTING_STOCK_BATCH_REQUIRED_named:
    'Dòng {{row}}: {{itemName}} quản lý theo lô, phải chọn lô.',
  ACCOUNTING_STOCK_BATCH_UNKNOWN:
    'Lô này chưa có cho mặt hàng. Lô chỉ được tạo khi nhập.',
  ACCOUNTING_STOCK_BATCH_SHORTAGE:
    'Lô không đủ hàng để xuất ở kho này. Giá đích danh không cho xuất âm theo lô.',
  ACCOUNTING_STOCK_BATCH_RATE:
    'Mỗi lô một giá. Nhập thêm vào lô đã có phải đúng giá của lô, hoặc tạo lô mới.',
  ACCOUNTING_STOCK_BATCH_NOT_TRACKED:
    'Giá đích danh tính theo lô: hãy bật "Quản lý theo lô" cho mặt hàng trước.',
  ACCOUNTING_STOCK_CLOSING_COUNT_MISSING:
    'Còn mặt hàng chưa có phiếu kiểm kê cuối kỳ đã ghi sổ.',
  ACCOUNTING_STOCK_CLOSING_PERIOD: 'Kỳ kết chuyển không hợp lệ.',
  ACCOUNTING_STOCK_CLOSING_NOT_PERIODIC:
    'Chỉ công ty kiểm kê định kỳ mới kết chuyển cuối kỳ.',
  ACCOUNTING_STOCK_CLOSING_BUSY:
    'Còn lệnh tính lại hoặc lệnh kết chuyển khác đang chạy tới cuối kỳ.',
  ACCOUNTING_STOCK_CLOSING_ORDER:
    'Kỳ trước chưa kết chuyển, hoặc kỳ sau đã kết chuyển.',
  ACCOUNTING_STOCK_CLOSING_SPLIT:
    'Bảng chia trị giá xuất theo nơi dùng phải cộng đúng bằng trị giá xuất.',
  ACCOUNTING_STOCK_CLOSING_BALANCE:
    'Tài khoản 611 còn số dư sau kết chuyển, nên không ghi sổ.',
};

export const permissions = {
  stockSettings: 'Thiết lập kho',
  stockSection: 'Kho',
  stockPeriodClosing: 'Kết chuyển cuối kỳ kho',
  stockLedger: 'Sổ kho',
  stockComparison: 'Giá trị kho so với sổ cái',
  stockRepost: 'Lệnh tính lại giá vốn',
  stockClosing: 'Phiếu khoá sổ kho',
  warehouseTypes: 'Loại kho',
  stockValuationPeriods: 'Chốt giá cuối kỳ',
  stockRetailMargins: 'Tỷ lệ chênh lệch giá bán lẻ',
  stockStandardCosts: 'Chi phí chuẩn và giá hạch toán',
};

export const catalogFields = {
  purchaseUom: 'Đơn vị mua mặc định',
  conversionFactor: 'Hệ số quy đổi',
  itemCode: 'Mặt hàng',
  unitCost: 'Giá của lô',
  receiptVoucherType: 'Loại phiếu nhập',
  receiptVoucherNo: 'Số phiếu nhập',
  hasBatchNo: 'Quản lý theo lô',
  isStockItem: 'Quản lý tồn kho',
  valuationMethod: 'Phương pháp tính giá xuất kho',
  valuationRate: 'Đơn giá vốn',
  endOfLife: 'Ngày ngừng sử dụng',
  allowNegativeStock: 'Cho phép tồn âm',
  defaultInventoryAccount: 'Tài khoản kho',
  warehouseType: 'Loại kho',
  defaultInTransitWarehouse: 'Kho đang đi đường mặc định',
  vatMethod: 'Phương pháp tính thuế GTGT',
};

/** The words of the unit conversion tables, spread into `catalogs`. */
export const unitCatalogs = {
  itemUoms: {
    factor: 'Bằng bao nhiêu {{unit}}',
  },
  uomConversions: {
    title: 'Quy đổi đơn vị',
    empty: 'Chưa có quy đổi nào.',
    factorOf: '1 {{from}} bằng bao nhiêu {{to}}',
    newFactor: 'Số lượng bằng 1 đơn vị này',
    otherUnit: 'Đơn vị',
    add: 'Thêm',
    remove: 'Xoá quy đổi {{from}} sang {{to}}',
    failed: 'Không lưu được, hãy thử lại.',
  },
};
