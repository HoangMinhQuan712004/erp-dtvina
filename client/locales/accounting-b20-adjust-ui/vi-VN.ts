/** Chữ giao diện của U-B20-3: đánh giá lại, sửa chữa, vốn hoá tài sản và các nút trên thẻ; xem `en-US.ts`. */

export const assetAdjust = {
  assetTypeNone: 'Tài sản mua mới',
  valueDetails: 'Giá trị',
  valueFailed: 'Chưa đọc được giá trị hiện tại của thẻ.',
  dimensions: 'Chiều kế toán',
};

export const assetAdjustScreen = {
  save: 'Lưu',
  saveApprove: 'Lưu và duyệt',
};

export const assetValueAdjustmentScreen = {
  new: 'Thêm phiếu đánh giá lại',
  newTitle: 'Phiếu đánh giá lại mới',
  created: 'Đã tạo phiếu đánh giá lại',
  createFailed: 'Chưa tạo được phiếu đánh giá lại',
  infoTab: 'Thông tin',
  cancelNote:
    'Huỷ phiếu đưa giá trị và lịch khấu hao của thẻ về như trước khi đánh giá lại.',
};

export const assetRepairScreen = {
  new: 'Thêm phiếu sửa chữa',
  newTitle: 'Phiếu sửa chữa mới',
  created: 'Đã tạo phiếu sửa chữa',
  createFailed: 'Chưa tạo được phiếu sửa chữa',
  infoTab: 'Thông tin',
  cancelNote:
    'Huỷ phiếu trừ lại chi phí đã tính vào nguyên giá và tính lại lịch khấu hao.',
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
  infoTab: 'Thông tin',
  cancelNote:
    'Huỷ phiếu trả lại các thẻ đã dùng và rút giá trị khỏi tài sản gộp.',
  addAsset: 'Thêm tài sản',
  addService: 'Thêm dịch vụ',
  assetRow: 'Tài sản {{index}}',
  serviceRow: 'Dịch vụ {{index}}',
  valueFailed: 'Chưa đọc được giá trị của thẻ này.',
};

/** Menu "Thao tác" của thẻ và dải báo của tài sản gộp còn nháp. */
export const assetAdjustActions = {
  adjust: 'Đánh giá lại',
  repair: 'Sửa chữa',
  capitalize: 'Vốn hoá tài sản',
  capitalizeFirst: 'Vốn hoá tài sản này trước khi duyệt.',
};
