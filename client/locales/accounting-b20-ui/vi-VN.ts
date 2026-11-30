/** Chữ giao diện của U-B20-1: nhóm tài sản, vị trí, hệ số ca, thẻ tài sản, điều chuyển; xem `en-US.ts`. */

/** Danh sách và hộp thêm của ba danh mục (`catalogs.<khoá>`). */
export const catalogWords = {
  assetCategory: {
    title: 'Nhóm tài sản',
    description: 'Mỗi nhóm có các tài khoản của nhóm và sổ khấu hao mà thẻ tài sản mới sẽ lấy.',
    new: 'Thêm nhóm tài sản',
    newTitle: 'Nhóm tài sản mới',
    emptyTitle: 'Chưa có nhóm tài sản nào',
    emptyText: 'Thêm nhóm để mặt hàng tài sản cố định có tài khoản và cách khấu hao.',
  },
  location: {
    title: 'Vị trí',
    description: 'Nơi đặt tài sản, xếp thành cây: nhà, tầng, phòng.',
    new: 'Thêm vị trí',
    newTitle: 'Vị trí mới',
    emptyTitle: 'Chưa có vị trí nào',
    emptyText: 'Thêm vị trí để biết mỗi tài sản đang ở đâu.',
  },
  assetShiftFactor: {
    title: 'Hệ số ca',
    description: 'Hệ số của từng ca làm việc, dùng khi khấu hao tài sản theo ca.',
    new: 'Thêm hệ số ca',
    newTitle: 'Hệ số ca mới',
    emptyTitle: 'Chưa có hệ số ca nào',
    emptyText: 'Thêm hệ số ca khi cần khấu hao theo số ca máy chạy.',
  },
};

export const catalogGroups = { accountingAssets: 'Tài sản cố định' };

export const assetUi = {
  defaultBook: 'Sổ mặc định',
  existingAsset: 'Tài sản có sẵn, đã dùng từ trước',
  purchase: 'Mua và đưa vào dùng',
  depreciation: 'Khấu hao',
  more: 'Thông tin khác',
  insurance: 'Bảo hiểm',
  person: 'Người dùng',
  pickPerson: 'Chọn người dùng',
  clearPerson: 'Bỏ người đã chọn',
  cols: {
    count: 'Số lần',
    frequency: 'Mỗi kỳ',
    start: 'Bắt đầu từ',
  },
  bookSummary: '{{count}} lần, mỗi {{months}} tháng',
};

export const assetScreen = {
  new: 'Thêm thẻ tài sản',
  newTitle: 'Thẻ tài sản mới',
  created: 'Đã tạo thẻ tài sản',
  createFailed: 'Chưa tạo được thẻ tài sản',
  infoTab: 'Thông tin',
  movementsTab: 'Điều chuyển',
  cancelNote: 'Huỷ thẻ thì các phiếu điều chuyển đã duyệt của thẻ cũng được huỷ. Sổ cái không đổi.',
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
  receiptMissing: {
    title: 'Thẻ chưa có phiếu điều chuyển đã duyệt',
    text: 'Phiếu nhận vào lẽ ra được lập khi duyệt thẻ nhưng chưa lập được. Vị trí và người giữ hiện lấy từ chính thẻ. Lập một phiếu điều chuyển để ghi lại lịch sử.',
    action: 'Lập phiếu điều chuyển',
  },
};

export const assetMovementScreen = {
  new: 'Thêm điều chuyển',
  newTitle: 'Điều chuyển tài sản mới',
  created: 'Đã tạo phiếu điều chuyển',
  createFailed: 'Chưa tạo được phiếu điều chuyển',
  infoTab: 'Thông tin',
  cancelNote: 'Huỷ phiếu thì vị trí và người giữ của các thẻ trở lại như phiếu đã duyệt trước đó.',
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
  col: { number: 'Số phiếu', status: 'Trạng thái' },
  draft: 'Phiếu nháp',
  tabEmptyTitle: 'Thẻ chưa có phiếu điều chuyển',
  tabEmptyText: 'Phiếu điều chuyển ghi lại mỗi lần thẻ đổi vị trí hoặc người giữ.',
  pickAsset: 'Chọn thẻ tài sản',
  searchAsset: 'Tìm theo số thẻ hoặc tên',
  noAsset: 'Không có thẻ tài sản nào phù hợp',
  time: 'Giờ',
  addAsset: 'Thêm tài sản',
  row: 'Tài sản {{index}}',
  pickPurposeFirst: 'Chọn mục đích trước, rồi thêm tài sản.',
};
