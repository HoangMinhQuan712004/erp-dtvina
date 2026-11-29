/** Lời Việt của phiếu kế toán trên khung chứng từ chung (docs/design/accounting-ui.md, "Làm lại 2", việc D). */

export const messages = {
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
  kindsOther: 'Khác',
  kindsOtherLabel: 'Loại phiếu khác',
  kinds: {
    journalEntry: 'Phiếu kế toán',
    bankEntry: 'Ngân hàng',
    cashEntry: 'Tiền mặt',
    openingEntry: 'Số dư đầu kỳ',
    writeOffEntry: 'Xoá nợ',
  },
  linesTitle: 'Các dòng bút toán',
  columns: {
    account: 'Tài khoản',
    party: 'Đối tượng',
    debit: 'Nợ',
    credit: 'Có',
  },
  rowLabel: 'Dòng {{number}}',
  addLine: 'Thêm dòng',
  partyNone: 'Không áp dụng',
  partyFor: {
    customer: 'Chọn khách hàng',
    supplier: 'Chọn nhà cung cấp',
  },
  reference: {
    noun: 'chứng từ',
    needAccount: 'Chọn tài khoản của dòng trước',
    needType: 'Chọn loại chứng từ trước',
  },
  needAccount: 'Chọn tài khoản trước',
  moreTitle: 'Thông tin thêm',
  moreSummary: {
    bill: 'Hoá đơn {{no}}',
    opening: 'Đầu kỳ',
    reversal: 'Phiếu đảo',
    custom: 'Diễn giải tự viết',
    none: 'Chưa có',
  },
  chequeTitle: 'Chứng từ ngân hàng',
  view: {
    cancelled: 'Phiếu đã huỷ',
    yes: 'Có',
    bankRef: '{{no}}, ngày {{date}}',
    paidTo: 'Chi cho hoặc thu từ',
    lineCount: '{{count}} dòng',
  },
  balanceGone: 'Phiếu chưa có dòng nào.',
  errors: {
    rows: 'Dòng {{row}}, {{field}}: {{message}}',
  },
  createFailed: 'Chưa lưu được phiếu kế toán.',
};
