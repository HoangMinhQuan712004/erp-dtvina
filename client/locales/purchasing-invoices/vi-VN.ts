/** Hoá đơn mua nối đơn và phiếu nhận (server/purchasing/invoice-*.ts). */
export const invoiceFields = {
  updateStock: 'Nhập kho luôn',
  setWarehouse: 'Kho nhận',
  progressReceived: 'Đã về',
  awaitingAdjustment: 'Chờ hoá đơn điều chỉnh',
  isSupplierAdjustment: 'Hoá đơn điều chỉnh của người bán',
  goodsCaptured: 'Đã khớp hàng',
  vatDirect: 'Thuế tính vào giá',
  purchaseOrder: 'Đơn mua',
  purchaseOrderItem: 'Dòng đơn mua',
  purchaseReceipt: 'Phiếu nhận',
  purchaseReceiptItem: 'Dòng phiếu nhận',
  warehouse: 'Kho',
  batchNo: 'Số lô',
  documentQty: 'Số theo chứng từ',
  rejectedQty: 'Số không đạt',
  rejectedReason: 'Lý do không đạt',
  surplusQty: 'Số thừa',
  surplusHandling: 'Xử lý hàng thừa',
  missingHandling: 'Xử lý hàng thiếu',
  orderRate: 'Giá trên đơn',
  matchedQty: 'Số khớp phiếu nhận',
  provisionalAmount: 'Giá trị đã nhận',
  provisionalDocAmount: 'Giá trị đã nhận theo tiền hoá đơn',
  missingQty: 'Chưa về',
  waitingAmount: 'Giá trị chưa về',
  awaitingQty: 'Đang chờ giao',
  taxShares: 'Thuế theo dòng',
  stockSpread: 'Chênh lệch giá trị kho',
  returnDocumentNo: 'Số phiếu trả hàng',
  collectedBy: 'Người đến lấy hàng',
  adjustmentBy: 'Hoá đơn cho phần trả lại',
  adjustmentReceivedDate: 'Ngày nhận hoá đơn điều chỉnh',
  offsetAmount: 'Trừ vào hoá đơn gốc',
  returnBooking: 'Số liệu ghi sổ của phiếu trả',
  returnLostVat: 'Thuế của hàng trả đã tính vào chi phí',
  returnAgainstItem: 'Dòng trả',
  returnReason: 'Lý do trả',
  returnShares: 'Số liệu trả theo dòng',
  purchaseKind: 'Loại',
  sellerName: 'Người bán',
  sellerAddress: 'Địa chỉ người bán',
  sellerIdNumber: 'Số căn cước',
  sellerPhone: 'Số điện thoại',
  buyingPlace: 'Nơi thu mua',
  buyerName: 'Người lập bảng kê',
  signerName: 'Người ký duyệt',
  cashWarning: 'Đã nhắc tiền mặt',
  lineNote: 'Ghi chú',
};

export const errors = {
  PURCHASING_PI_RECEIPT_NOT_APPROVED:
    'Phiếu nhận của hoá đơn chưa duyệt hoặc đã huỷ.',
  PURCHASING_PI_RECEIPT_SUPPLIER:
    'Đơn hoặc phiếu nhận {{number}} của nhà cung cấp khác.',
  PURCHASING_PI_CURRENCY: 'Loại tiền phải theo đơn hoặc phiếu nhận {{number}}.',
  PURCHASING_PI_ACCOUNT:
    'Hoá đơn phải ghi nợ nhà cung cấp như phiếu nhận đã ghi.',
  PURCHASING_PI_FULLY_INVOICED: '{{item}}: phiếu nhận đã lập đủ hoá đơn.',
  PURCHASING_PI_RATE_DIFFERS: '{{item}}: giá khác giá trên đơn mua.',
  PURCHASING_PI_PO_REQUIRED: '{{item}}: cần lập đơn mua trước.',
  PURCHASING_PI_PR_REQUIRED: '{{item}}: cần nhận hàng trước.',
  PURCHASING_PI_OVER_ORDER:
    '{{item}}: hoá đơn vượt số còn lại của đơn ({{remaining}}).',
  PURCHASING_PI_MISSING_HANDLING:
    '{{item}}: chọn cách xử lý phần chưa nhận được.',
  PURCHASING_PI_HANDLING: 'Cách xử lý hàng thiếu này không dùng được.',
  PURCHASING_PI_DEFERRED_GOODS:
    '{{item}} đã nhập kho thì không phân bổ chi phí nhiều tháng được. Tắt phân bổ ở dòng này, hoặc bỏ nhập kho.',
  PURCHASING_PI_STOCK_AND_RECEIPT:
    'Hàng của phiếu nhận đã vào kho, không nhập kho thêm.',
  PURCHASING_PI_RECEIVED_LATER:
    'Hàng đã nhận bằng phiếu {{list}}, huỷ phiếu đó trước.',
  PURCHASING_PI_RETURN_LATER: 'Chưa trả được hàng của hoá đơn này.',
  PURCHASING_PI_NOT_APPROVED: 'Hoá đơn chưa duyệt hoặc đã huỷ.',
  PURCHASING_PI_NOTHING_TO_AWAIT: 'Hoá đơn không còn dòng nào chờ điều chỉnh.',
  PURCHASING_PR_NOT_AWAITED: 'Không còn hoá đơn nào chờ số hàng này.',
  PURCHASING_PR_OVER_AWAITED: '{{item}}: hoá đơn chỉ còn chờ {{remaining}}.',
  PURCHASING_BL_OFF: 'Đã tắt bảng kê thu mua.',
  PURCHASING_BL_TAX: 'Bảng kê thu mua không có thuế được khấu trừ.',
  PURCHASING_BL_SELLER: 'Bảng kê cần địa chỉ và số căn cước của người bán.',
  PURCHASING_BL_NAME: 'Nhập tên người bán.',
  PURCHASING_BL_PLACE: 'Chọn nơi thu mua.',
  PURCHASING_BL_FOREIGN: 'Bảng kê thu mua chỉ lập bằng đồng Việt Nam.',
  PURCHASING_BL_SOURCE:
    'Bảng kê thu mua không lập từ đơn mua hay phiếu nhận, và không là hoá đơn trả hàng.',
  PURCHASING_BL_KIND: 'Không đổi loại của chứng từ đã lưu.',
  PURCHASING_BL_RETURN: 'Chưa trả được hàng của bảng kê thu mua.',
  PURCHASING_BL_DENIED: 'Bạn không có quyền xem số căn cước.',
  PURCHASING_BL_IDENTITY: 'Cần quyền xem số căn cước để lập bảng kê.',
};

export const invoiceOptions = {
  purchaseKind: {
    invoice: 'Hoá đơn',
    buyingList: 'Bảng kê thu mua',
  },
  adjustmentBy: {
    supplier: 'Người bán lập hoá đơn điều chỉnh',
    buyer: 'Công ty mình lập hoá đơn trả hàng',
  },
};
