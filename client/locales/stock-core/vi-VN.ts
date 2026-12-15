/** The refusals of the stock core (server/stock/error-reasons.ts) and the permission titles of its tables. */

export const errors = {
  ACCOUNTING_STOCK_NEGATIVE: 'Tồn kho sẽ xuống dưới 0.',
  ACCOUNTING_STOCK_FROZEN: 'Giao dịch kho ở ngày này đã bị đóng băng.',
  ACCOUNTING_STOCK_BACKDATED: 'Bạn không được tạo hoặc sửa giao dịch kho có ngày trong quá khứ.',
  ACCOUNTING_STOCK_CLOSED: 'Giao dịch kho ở ngày này đã bị khoá bởi phiếu khoá sổ kho.',
  ACCOUNTING_STOCK_EMPTY: 'Phiếu kho chưa có dòng nào.',
  ACCOUNTING_STOCK_QTY_ZERO: 'Số lượng của dòng kho phải khác 0.',
  ACCOUNTING_STOCK_NOT_STOCK_ITEM: 'Mặt hàng này không quản lý tồn kho.',
  ACCOUNTING_STOCK_ITEM_EXPIRED: 'Mặt hàng đã quá ngày ngừng sử dụng.',
  ACCOUNTING_STOCK_WAREHOUSE_GROUP: 'Kho nhóm không chứa hàng; hãy chọn một kho không phải kho nhóm.',
  ACCOUNTING_STOCK_RATE_MISSING: 'Thiếu đơn giá vốn của mặt hàng.',
  ACCOUNTING_STOCK_ACCOUNT_MISSING: 'Chưa đặt tài khoản kho cho mặt hàng hoặc kho.',
  ACCOUNTING_STOCK_UNKNOWN_ITEM: 'Mặt hàng không tồn tại.',
  ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE: 'Kho không tồn tại.',
  ACCOUNTING_STOCK_METHOD_INVALID: 'Phương pháp tính giá này không được dùng cho mặt hàng theo chế độ kế toán hiện hành.',
  ACCOUNTING_STOCK_METHOD_UNSUPPORTED: 'Phương pháp tính giá này chưa được hỗ trợ.',
  ACCOUNTING_STOCK_METHOD_LOCKED: 'Mặt hàng đã có phát sinh kho thì không đổi được phương pháp tính giá.',
  ACCOUNTING_STOCK_ITEM_LOCKED: 'Mặt hàng đã có phát sinh kho thì không đổi được trường này.',
  ACCOUNTING_STOCK_REPOST_PENDING: 'Hệ thống đang tính lại giá vốn; thử lại khi xong.',
  ACCOUNTING_STOCK_CLOSING_DATE: 'Ngày khoá sổ không hợp lệ.',
  ACCOUNTING_STOCK_CLOSING_STATE: 'Phiếu khoá sổ kho đang ở trạng thái không cho thao tác này.',
  ACCOUNTING_STOCK_SETTING_INVALID: 'Thiết lập kho này không hợp lệ.',
};

export const permissions = {
  stockLedger: 'Sổ kho',
  stockRepost: 'Lệnh tính lại giá vốn',
  stockClosing: 'Phiếu khoá sổ kho',
  warehouseTypes: 'Loại kho',
};

export const catalogFields = {
  isStockItem: 'Quản lý tồn kho',
  valuationMethod: 'Phương pháp tính giá xuất kho',
  valuationRate: 'Đơn giá vốn',
  endOfLife: 'Ngày ngừng sử dụng',
  allowNegativeStock: 'Cho phép tồn âm',
  defaultInventoryAccount: 'Tài khoản kho',
  warehouseType: 'Loại kho',
};
