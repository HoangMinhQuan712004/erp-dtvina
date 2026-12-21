/** Chữ giao diện của U-B20-3: đánh giá lại, sửa chữa, vốn hoá tài sản và các nút trên thẻ; xem `en-US.ts`. */

export const assetAdjust = {
  assetTypeNone: 'Tài sản mua mới',
  valueDetails: 'Giá trị',
  valueFailed: 'Chưa đọc được giá trị hiện tại của thẻ.',
  dimensions: 'Chiều kế toán',
};

export const assetAdjustScreen = {
  save: 'Lưu',
};

export const assetValueAdjustmentScreen = {
  new: 'Thêm phiếu đánh giá lại',
  newTitle: 'Phiếu đánh giá lại mới',
  created: 'Đã tạo phiếu đánh giá lại',
  createFailed: 'Chưa tạo được phiếu đánh giá lại',
  infoTab: 'Thông tin',
};

export const assetRepairScreen = {
  new: 'Thêm phiếu sửa chữa',
  newTitle: 'Phiếu sửa chữa mới',
  created: 'Đã tạo phiếu sửa chữa',
  createFailed: 'Chưa tạo được phiếu sửa chữa',
  infoTab: 'Hoá đơn sửa chữa',
  time: 'Thời gian',
  hours: '{{hours}} giờ',
  what: 'Sự cố và việc đã làm',
  capitalize: 'Tính vào nguyên giá',
  addInvoice: 'Thêm hoá đơn mua',
  row: 'Hoá đơn {{index}}',
  pickInvoice: 'Chọn hoá đơn mua',
  searchInvoice: 'Tìm hoá đơn mua',
  noInvoice: 'Không có hoá đơn mua đã duyệt',
};

export const assetCapitalizationScreen = {
  new: 'Thêm phiếu vốn hoá',
  newTitle: 'Phiếu vốn hoá mới',
  created: 'Đã tạo phiếu vốn hoá',
  createFailed: 'Chưa tạo được phiếu vốn hoá',
  infoTab: 'Tài sản và dịch vụ',
  addAsset: 'Thêm tài sản',
  addService: 'Thêm dịch vụ',
  assetRow: 'Tài sản {{index}}',
  serviceRow: 'Dịch vụ {{index}}',
  valueFailed: 'Chưa đọc được giá trị của thẻ này.',
};

/** Bảng vật tư lấy từ kho trên phiếu sửa chữa và phiếu vốn hoá (K57d). */
export const assetStockLines = {
  repairTitle: 'Vật tư đã dùng (lấy từ kho)',
  capitalizationTitle: 'Vật tư lấy từ kho',
  item: 'Mặt hàng',
  warehouse: 'Kho',
  qty: 'Số lượng',
  uom: 'ĐVT',
  rate: 'Đơn giá xuất kho',
  amount: 'Giá trị',
  total: 'Cộng',
  add: 'Thêm vật tư',
  row: 'Vật tư {{index}}',
  pickItem: 'Chọn mặt hàng',
  rateHint: 'Ước tính theo giá chuẩn, giá thật do sổ kho tính khi duyệt.',
  stockTotal: 'Giá trị vật tư',
  invoiceTotal: 'Chi phí hoá đơn',
  repairTotal: 'Tổng chi phí sửa chữa',
  account: 'Tài khoản chi phí',
  costCenter: 'Trung tâm chi phí',
  batch: 'Số lô',
  serial: 'Số sê-ri',
  group: 'Hạch toán và truy vết',
  times: '×',
  receiptCards: 'Đã tạo {{count}} thẻ nháp:',
  assetChip: 'Tài sản cố định',
  notStocked: 'không nhập kho',
  assetGroup: 'Tài sản',
};

/** Menu "Thao tác" của thẻ và dải báo của tài sản gộp còn nháp. */
export const assetAdjustActions = {
  adjust: 'Đánh giá lại',
  repair: 'Sửa chữa',
  capitalize: 'Vốn hoá tài sản',
  capitalizeFirst: 'Vốn hoá tài sản này trước khi duyệt.',
};
