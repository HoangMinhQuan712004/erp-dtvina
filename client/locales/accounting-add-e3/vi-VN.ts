/** add-e3: các nút của thẻ tài sản mở phiếu kế toán và sổ cái, và câu hỏi khi yêu cầu thanh toán từ hoá đơn. */

export const assetActions = {
  depreciationEntry: 'Phiếu khấu hao',
  accountingLedger: 'Sổ cái',
  depreciationEntryFailed: 'Không mở được phiếu khấu hao.',
};

export const paymentRequestSchedule = {
  kind: 'Yêu cầu thanh toán',
  title: 'Chọn lịch thanh toán',
  confirm: 'Tạo yêu cầu thanh toán',
  pickOne: 'Chọn ít nhất một dòng.',
  noTerm: 'Dòng lịch thanh toán',
  failed: 'Không tạo được yêu cầu thanh toán.',
};

export const settingsGroups = { paymentRequest: 'Yêu cầu thanh toán' };
