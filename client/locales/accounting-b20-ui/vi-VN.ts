/** Chữ giao diện của U-B20-1: nhóm tài sản, vị trí, hệ số ca, thẻ tài sản, điều chuyển; xem `en-US.ts`. */

/** Danh sách và hộp thêm của ba danh mục (`catalogs.<khoá>`). */
export const catalogWords = {
  assetCategory: {
    title: 'Nhóm tài sản',
    description:
      'Mỗi nhóm có các tài khoản của nhóm và sổ khấu hao mà thẻ tài sản mới sẽ lấy.',
    new: 'Thêm nhóm tài sản',
    newTitle: 'Nhóm tài sản mới',
    emptyTitle: 'Chưa có nhóm tài sản nào',
    emptyText:
      'Thêm nhóm để mặt hàng tài sản cố định có tài khoản và cách khấu hao.',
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
    description:
      'Hệ số của từng ca làm việc, dùng khi khấu hao tài sản theo ca.',
    new: 'Thêm hệ số ca',
    newTitle: 'Hệ số ca mới',
    emptyTitle: 'Chưa có hệ số ca nào',
    emptyText: 'Thêm hệ số ca khi cần khấu hao theo số ca máy chạy.',
  },
};

export const catalogGroups = { accountingAssets: 'Tài sản cố định' };

export const assetUi = {
  pager: { previous: 'Trang trước', next: 'Trang sau', page: 'Trang {{page}}' },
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
  scheduleTab: 'Lịch khấu hao',
  cancelNote:
    'Huỷ thẻ thì các phiếu điều chuyển đã duyệt của thẻ cũng được huỷ. Sổ cái không đổi.',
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
  cancelNote:
    'Huỷ phiếu thì vị trí và người giữ của các thẻ trở lại như phiếu đã duyệt trước đó.',
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
  col: { number: 'Số phiếu', status: 'Trạng thái' },
  draft: 'Phiếu nháp',
  tabEmptyTitle: 'Thẻ chưa có phiếu điều chuyển',
  tabEmptyText:
    'Phiếu điều chuyển ghi lại mỗi lần thẻ đổi vị trí hoặc người giữ.',
  pickAsset: 'Chọn thẻ tài sản',
  searchAsset: 'Tìm theo số thẻ hoặc tên',
  noAsset: 'Không có thẻ tài sản nào phù hợp',
  time: 'Giờ',
  addAsset: 'Thêm tài sản',
  row: 'Tài sản {{index}}',
  pickPurposeFirst: 'Chọn mục đích trước, rồi thêm tài sản.',
};

export const assetActions = {
  menu: 'Thao tác',
  split: 'Tách thẻ',
  move: 'Điều chuyển tài sản',
  scrap: 'Huỷ bỏ tài sản',
  sell: 'Bán tài sản',
  restore: 'Khôi phục tài sản',
  scrapText:
    'Tài sản được khấu hao đến ngày huỷ bỏ, rồi ghi giảm toàn bộ giá trị còn lại vào chi phí thanh lý. Có thể khôi phục lại sau.',
  scrapDate: 'Ngày huỷ bỏ',
  scrapDateRequired: 'Chọn ngày huỷ bỏ.',
  scrapNote: 'Tạo phiếu khấu hao và phiếu huỷ bỏ.',
  scrapConfirm: 'Huỷ bỏ tài sản',
  scrapped: 'Đã huỷ bỏ tài sản',
  scrapFailed: 'Chưa huỷ bỏ được tài sản.',
  restoreText:
    'Khôi phục tài sản đã huỷ bỏ? Phiếu huỷ bỏ bị huỷ và lịch khấu hao được tính lại như trước.',
  restoreConfirm: 'Khôi phục',
  restored: 'Đã khôi phục tài sản',
  restoreFailed: 'Chưa khôi phục được tài sản.',
  splitText:
    'Thẻ này có {{total}} đơn vị. Số lượng nhập dưới đây sẽ chuyển sang một thẻ mới, thẻ này giữ phần còn lại.',
  splitQuantity: 'Số lượng tách ra',
  splitRange: 'Nhập số nguyên từ 1 đến {{total}} trừ 1.',
  splitConfirm: 'Tách thẻ',
  splitDone: 'Đã tách thẻ mới {{number}}',
  splitFailed: 'Chưa tách được thẻ.',
  sellQuantity: 'Số lượng bán',
  sellRange: 'Nhập số nguyên từ 1 đến {{total}}.',
  sellConfirm: 'Bán',
  sellSplitNote:
    'Số lượng bán ít hơn số lượng của thẻ. Khi duyệt hoá đơn, {{rest}} đơn vị còn lại được tách sang một thẻ mới. Không hoàn lại được.',
};

export const assetSchedule = {
  notCalculated: 'Tài sản này không tính khấu hao nên không có lịch.',
  failed: 'Chưa đọc được lịch khấu hao. Hãy mở lại thẻ.',
  emptyTitle: 'Chưa có lịch khấu hao',
  emptyText:
    'Lịch có sau khi thẻ có ngày sẵn sàng sử dụng và dòng sổ khấu hao hợp lệ.',
  state: {
    booked: 'Đã ghi',
    due: 'Đến hạn',
    coming: 'Chưa đến kỳ',
  },
  booked: 'Đã ghi khấu hao kỳ {{date}}',
  nothingBooked: 'Kỳ này đã được ghi hoặc đang được ghi bởi việc khác.',
  bookFailed: 'Chưa ghi được khấu hao.',
  book: 'Ghi khấu hao',
  no: 'Kỳ',
  date: 'Ngày',
  amount: 'Số khấu hao',
  accumulated: 'Khấu hao luỹ kế',
  accumulatedShort: 'Luỹ kế {{value}}',
  left: 'Giá trị còn lại',
  leftShort: 'Còn lại {{value}}',
  shift: 'Ca',
  stateHeader: 'Trạng thái',
  journal: 'Phiếu khấu hao',
  edit: 'Sửa các kỳ',
  preview:
    'Đây là lịch tính thử từ thông tin hiện có. Lịch được lưu khi bạn lưu thẻ.',
  total: 'Cần khấu hao',
  bookedTotal: 'Đã ghi',
  remaining: 'Còn lại',
  pages: 'Các trang của lịch',
  addRow: 'Thêm kỳ',
  cancelEdit: 'Bỏ sửa',
  save: 'Lưu lịch',
  saveFailed: 'Chưa lưu được lịch.',
  removeRow: 'Xoá kỳ {{row}}',
};

export const assetRuns = {
  title: 'Lần chạy khấu hao',
  description:
    'Các kỳ khấu hao mà việc chạy hằng ngày và nút Ghi khấu hao đã lấy, mới nhất trước.',
  sweep: 'Quét ngay',
  sweepConfirm: 'Quét ngay',
  sweepWhich:
    'Ghi khấu hao cho mọi kỳ đến hạn từ hôm nay trở về trước và chưa có phiếu, mỗi kỳ một phiếu. Kỳ nào lỗi hoặc rơi vào kỳ đã khoá thì được ghi lại ở đây, các kỳ khác vẫn đi tiếp.',
  sweepTwice: 'Quét hai lần không ghi trùng phiếu.',
  sweepFailed: 'Chưa quét được. Thử lại sau.',
  swept_one: 'Đã ghi {{count}} phiếu khấu hao',
  swept_other: 'Đã ghi {{count}} phiếu khấu hao',
  sweptOthers: '{{failed}} kỳ lỗi, {{skipped}} kỳ bỏ qua vì kỳ đã khoá.',
  nothingDue: 'Không có kỳ nào đến hạn chưa ghi.',
  filter: 'Lọc theo trạng thái',
  all: 'Tất cả',
  errorGeneric: 'Không ghi được kỳ này. Mở thẻ để xem và ghi lại.',
  loadFailed: 'Chưa đọc được danh sách. Tải lại trang.',
  status: {
    pending: 'Chờ',
    running: 'Đang chạy',
    done: 'Xong',
    failed: 'Lỗi',
    skipped: 'Bỏ qua',
  },
  source: {
    auto: 'Tự động',
    manual: 'Thủ công',
  },
  scheduleDate: 'Ngày kỳ',
  asset: 'Tài sản',
  statusHeader: 'Trạng thái',
  sourceHeader: 'Cách chạy',
  attempts: 'Lần thử',
  entry: 'Phiếu khấu hao',
  error: 'Lý do',
  createdAt: 'Lúc lấy',
  tries_one: '{{count}} lần thử',
  tries_other: '{{count}} lần thử',
  pages: 'Các trang của danh sách',
  emptyTitle: 'Chưa có lần chạy nào',
  emptyText:
    'Việc chạy hằng ngày hoặc nút Ghi khấu hao trên thẻ sẽ để lại dòng ở đây.',
};

export const assetShiftScreen = {
  new: 'Thêm phân ca',
  newTitle: 'Phân ca khấu hao mới',
  created: 'Đã tạo phân ca',
  createFailed: 'Chưa tạo được phân ca',
  infoTab: 'Thông tin',
  cancelNote:
    'Huỷ phiếu thì lịch khấu hao trước đó được khôi phục, nếu chưa có gì thay đổi từ lúc đó.',
  firstSave:
    'Chọn tài sản và sổ rồi lưu nháp. Lịch các kỳ chưa ghi sẽ hiện ra để chọn ca cho từng kỳ.',
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
};

/** Các ô tài sản trên dòng hoá đơn (`accounting.invoice.fields`). */
export const invoiceFields = {
  isFixedAsset: 'Tài sản cố định',
  assetLocation: 'Vị trí tài sản',
  assetCategory: 'Nhóm tài sản',
  asset: 'Thẻ tài sản',
  assetGrossValue: 'Nguyên giá của thẻ',
  assetValueAfterDepreciation: 'Giá trị còn lại của thẻ',
};

/** Hoá đơn mua đã duyệt nói gì về các thẻ nó tạo (thao tác "Tạo thẻ"). */
export const assetInvoice = {
  makeCards: 'Tạo thẻ tài sản',
  cardsMade_one: 'Đã tạo {{count}} thẻ tài sản',
  cardsMade_other: 'Đã tạo {{count}} thẻ tài sản',
  cardsNone: 'Mọi dòng đã có thẻ tài sản.',
  cardsOf: 'Thẻ tài sản tạo từ hoá đơn này:',
  cardsFailed: 'Chưa tạo được thẻ tài sản.',
};
