/** Lời tiếng Việt của B12 (phần máy chủ): nhóm thuế và luật thuế, công cụ ghi lại sổ, gộp tài khoản; xem `en-US.ts`. */

export const errors = {
  ACCOUNTING_TAX_CATEGORY_NAME_TAKEN: 'Đã có nhóm thuế mang tên này.',
  ACCOUNTING_TAX_RULE_TEMPLATE_REQUIRED:
    'Chọn mẫu thuế và phí mà luật này sẽ chọn.',
  ACCOUNTING_TAX_RULE_DATES: 'Ngày kết thúc không được trước ngày bắt đầu.',
  ACCOUNTING_TAX_RULE_CONFLICT:
    'Có luật thuế khác cùng điều kiện và cùng độ ưu tiên. Đổi độ ưu tiên hoặc một điều kiện.',
  ACCOUNTING_TAX_TEMPLATE_CATEGORY_USED:
    'Đã có mẫu khác cùng loại dùng cho nhóm thuế này. Mỗi nhóm thuế chỉ có một mẫu.',
  ACCOUNTING_TAX_PARTY_NOT_FOUND: 'Khách hàng hoặc nhà cung cấp không tồn tại.',
  ACCOUNTING_REPOST_NO_VOUCHERS: 'Thêm ít nhất một chứng từ cần ghi lại sổ.',
  ACCOUNTING_REPOST_TOO_MANY: 'Mỗi lần ghi lại sổ tối đa 50 chứng từ.',
  ACCOUNTING_REPOST_TYPE_NOT_ALLOWED:
    'Loại chứng từ này chưa được phép ghi lại sổ. Thêm nó vào danh sách loại được phép trong Cài đặt kế toán.',
  ACCOUNTING_REPOST_DUPLICATE: 'Một chứng từ bị liệt kê hai lần.',
  ACCOUNTING_REPOST_VOUCHER_NOT_FOUND: 'Chứng từ không tồn tại.',
  ACCOUNTING_REPOST_VOUCHER_NOT_APPROVED:
    'Chỉ chứng từ đã duyệt mới ghi lại sổ được.',
  ACCOUNTING_REPOST_PERIOD_CLOSED:
    'Có chứng từ nằm trong năm tài chính đã đóng.',
  ACCOUNTING_REPOST_IN_PROGRESS:
    'Đang ghi lại sổ. Đợi đến khi xong.',
  ACCOUNTING_REPOST_FINISHED:
    'Lần ghi lại sổ này đã hoàn tất hoặc đã huỷ, không chạy lại được.',
  ACCOUNTING_REPOST_NOT_APPROVED: 'Duyệt phiếu ghi lại sổ trước khi chạy.',
  ACCOUNTING_REPOST_PAYMENT_TYPE:
    'Chỉ hoá đơn bán, hoá đơn mua, phiếu kế toán và phiếu thanh toán mới có dòng sổ công nợ; mọi chứng từ phải đúng loại đã chọn.',
  ACCOUNTING_MERGE_ACCOUNT_LOCKED:
    'Không đổi được tài khoản đích sau khi đã lưu.',
  ACCOUNTING_MERGE_BALANCE:
    'Sau khi gộp, số dư sẽ nằm sai bên so với cài đặt “Số dư phải là” (Balance must be) của tài khoản đích.',
  ACCOUNTING_MERGE_CLOSING_RUNNING:
    'Đang xử lý một phiếu kết chuyển cuối kỳ. Đợi xong rồi mới gộp tài khoản.',
  ACCOUNTING_MERGE_IN_PROGRESS:
    'Đang gộp, hoặc đã gộp xong, không còn gì để gộp.',
  ACCOUNTING_MERGE_NOT_IDLE:
    'Hệ thống đang được dùng: có bút toán ghi trong 5 phút qua. Thử lại sau.',
  ACCOUNTING_MERGE_ROW_DUPLICATE: 'Một tài khoản bị liệt kê hai lần.',
  ACCOUNTING_MERGE_ROW_TARGET:
    'Chỉ gộp được tài khoản cùng cờ nhóm, cùng loại gốc và, với tài khoản chi tiết, cùng loại tài khoản.',
  ACCOUNTING_MERGE_SAME_ACCOUNT: 'Không gộp một tài khoản vào chính nó.',
};

export const catalogTypes = {
  taxCategory: 'Nhóm thuế (Tax Category)',
  taxRule: 'Luật thuế (Tax Rule)',
  ledgerMerge: 'Gộp tài khoản (Ledger Merge)',
};

export const catalogFields = {
  salesTaxTemplate: 'Mẫu thuế và phí bán hàng',
  purchaseTaxTemplate: 'Mẫu thuế và phí mua hàng',
  taxCategory: 'Nhóm thuế',
  customer: 'Khách hàng',
  supplier: 'Nhà cung cấp',
  fromDate: 'Từ ngày',
  toDate: 'Đến ngày',
  priority: 'Độ ưu tiên',
  accountName: 'Tên tài khoản',
  merged: 'Đã gộp',
  error: 'Lỗi',
  mergeStartedAt: 'Bắt đầu lúc',
  ledgerMergeStatus: 'Trạng thái',
};

export const catalogLines = {
  mergeAccounts: 'Tài khoản cần gộp',
};

export const catalogOptions = {
  taxType: { sales: 'Bán hàng', purchase: 'Mua hàng' },
  ledgerMergeStatus: {
    pending: 'Chờ chạy',
    success: 'Thành công',
    partialSuccess: 'Thành công một phần',
    error: 'Lỗi',
  },
};

const rowFields = {
  voucherType: 'Loại chứng từ',
  voucherNo: 'Chứng từ',
  voucherNumber: 'Số chứng từ',
  status: 'Trạng thái',
  traceback: 'Lỗi',
};
const rowOptions = {
  pending: 'Chờ chạy',
  running: 'Đang chạy',
  reposted: 'Đã ghi lại',
  skipped: 'Bỏ qua',
  failed: 'Lỗi',
};

export const repostAccountingLedger = {
  title: 'Ghi lại sổ cái (Repost Accounting Ledger)',
  lines: { vouchers: 'Chứng từ' },
  fields: {
    deleteCancelledEntries: 'Xoá các bút toán đã huỷ',
    repostStatus: 'Trạng thái',
    errorLog: 'Nhật ký lỗi',
    ...rowFields,
  },
  options: {
    repostStatus: {
      queued: 'Đang chờ',
      inProgress: 'Đang chạy',
      partiallyReposted: 'Ghi lại một phần',
      completed: 'Hoàn tất',
      failed: 'Lỗi',
      cancelled: 'Đã huỷ',
    },
    status: rowOptions,
  },
  followUps: { runRepost: 'Ghi lại sổ các chứng từ' },
};

export const repostPaymentLedger = {
  title: 'Ghi lại sổ công nợ (Repost Payment Ledger)',
  lines: { repostVouchers: 'Chứng từ' },
  fields: {
    postingDate: 'Ngày hạch toán',
    voucherType: 'Loại chứng từ',
    addManually: 'Tự thêm chứng từ',
    repostStatus: 'Trạng thái',
    repostErrorLog: 'Nhật ký lỗi',
    voucherNo: 'Chứng từ',
    voucherNumber: 'Số chứng từ',
    status: 'Trạng thái',
    traceback: 'Lỗi',
  },
  options: {
    voucherType: {
      salesInvoice: 'Hoá đơn bán hàng',
      purchaseInvoice: 'Hoá đơn mua hàng',
      journalEntry: 'Phiếu kế toán',
      paymentEntry: 'Phiếu thanh toán',
    },
    repostStatus: {
      queued: 'Đang chờ',
      completed: 'Hoàn tất',
      failed: 'Lỗi',
    },
    status: rowOptions,
  },
  followUps: { runRepost: 'Ghi lại sổ công nợ' },
};

/** Hai màn danh mục mới (Nhóm thuế, Luật thuế): chữ của danh sách, ngăn thêm và trang trống (U11-B12). */
export const catalogScreens = {
  taxCategory: {
    title: 'Nhóm thuế',
    description:
      'Nhóm để phân loại khách hàng và nhà cung cấp theo cách tính thuế (trong nước, xuất khẩu, miễn thuế…). Luật thuế dựa vào nhóm này để chọn mẫu thuế.',
    new: 'Thêm nhóm thuế',
    newTitle: 'Nhóm thuế mới',
    emptyTitle: 'Chưa có nhóm thuế',
    emptyText: 'Thêm nhóm thuế, rồi gán cho khách hàng, nhà cung cấp hoặc hoá đơn.',
  },
  taxRule: {
    title: 'Luật thuế',
    description:
      'Điều kiện để hoá đơn tự chọn mẫu thuế và phí: theo khách hoặc nhóm khách, nhà cung cấp hoặc nhóm nhà cung cấp, nhóm thuế, mặt hàng và khoảng ngày. Luật khớp nhiều điều kiện nhất, rồi độ ưu tiên cao hơn thì thắng.',
    new: 'Thêm luật thuế',
    newTitle: 'Luật thuế mới',
    emptyTitle: 'Chưa có luật thuế',
    emptyText:
      'Hoá đơn chưa tự chọn mẫu thuế. Thêm luật để mẫu thuế tự vào bảng thuế khi chọn khách hoặc nhà cung cấp.',
  },
};

/** Phiếu ghi lại sổ cái và ghi lại sổ công nợ (U11-B12). */
export const repostScreen = {
  types: {
    salesInvoice: 'Hoá đơn bán',
    purchaseInvoice: 'Hoá đơn mua',
    journalEntry: 'Phiếu kế toán',
    paymentEntry: 'Phiếu thu chi',
  },
  new: 'Thêm phiếu ghi lại sổ',
  newTitle: 'Phiếu ghi lại sổ mới',
  created: 'Đã lưu phiếu {{number}}.',
  createFailed: 'Chưa lưu được phiếu ghi lại sổ.',
  infoTab: 'Thông tin',
  cancelNote:
    'Huỷ phiếu chỉ dừng việc ghi lại. Các chứng từ đã được ghi lại vẫn giữ nguyên.',
  save: 'Lưu',
  saveApprove: 'Lưu và duyệt',
  vouchers: 'Chứng từ',
  add: 'Thêm chứng từ',
  row: 'Chứng từ {{row}}',
  max: 'Mỗi lần ghi lại tối đa {{max}} chứng từ.',
  type: 'Loại chứng từ',
  voucher: 'Chứng từ',
  voucherNoun: 'chứng từ',
  state: 'Trạng thái',
  pickTypeFirst: 'Chọn loại chứng từ trước',
  noTypes:
    'Chưa có loại chứng từ nào được phép ghi lại sổ. Thêm loại ở Cài đặt kế toán, mục "Loại chứng từ được ghi lại sổ".',
  autoNote:
    'Khi lưu, chứng từ được lấy tự động: mọi chứng từ đã duyệt của loại này từ ngày hạch toán trở đi. Bật "Tự thêm chứng từ" để tự chọn.',
  autoCount: 'Đã lấy {{count}} chứng từ.',
  progress: {
    title: 'Tiến độ ghi lại sổ',
    run: 'Chạy',
    retry: 'Thử lại',
    queued: 'Đang chờ',
    running: 'Đang chạy',
    completed: 'Hoàn tất',
    failed: 'Lỗi',
    partial: 'Ghi lại một phần',
    cancelled: 'Đã huỷ',
    rowsFailed: '{{count}} chứng từ bị lỗi',
    startFailed: 'Chưa chạy được. Thử lại sau.',
  },
  setting: {
    none: 'Chưa chọn loại nào',
    add: 'Thêm loại chứng từ',
    remove: 'Bỏ {{name}}',
  },
};

/** Gộp tài khoản (U11-B12). */
export const ledgerMergeScreen = {
  new: 'Thêm phiếu gộp tài khoản',
  newTitle: 'Gộp tài khoản mới',
  created: 'Đã lưu phiếu gộp tài khoản.',
  createFailed: 'Chưa lưu được phiếu gộp tài khoản.',
  infoTab: 'Thông tin',
  save: 'Lưu',
  rootType: 'Loại gốc',
  accountNoun: 'tài khoản',
  targetNote: 'Chỉ tài khoản thuộc loại {{root}}',
  rowNote: 'Cùng loại, cùng nhóm hoặc chi tiết với tài khoản đích',
  kind: 'Loại tài khoản',
  kindGroup: 'Tài khoản nhóm',
  kindLedger: 'Tài khoản chi tiết',
  accounts: 'Tài khoản gộp vào',
  mergeAccount: 'Tài khoản gộp vào',
  state: 'Trạng thái',
  add: 'Thêm tài khoản',
  row: 'Tài khoản {{row}}',
  pickTargetFirst: 'Chọn tài khoản đích trước',
  rowState: { pending: 'Chờ gộp', merged: 'Đã gộp', failed: 'Lỗi' },
  progress: {
    title: 'Tiến độ gộp',
    start: 'Bắt đầu gộp',
    retry: 'Thử lại',
    waiting: 'Chờ chạy',
    running: 'Đang gộp',
    success: 'Thành công',
    partialSuccess: 'Thành công một phần',
    error: 'Lỗi',
    summary: 'Đã gộp {{merged}} trên {{total}} tài khoản. Các tài khoản lỗi giữ lý do ở dòng của nó; sửa rồi thử lại.',
    startFailed: 'Chưa chạy được. Thử lại sau.',
  },
  confirm: {
    eyebrow: 'Gộp tài khoản',
    title: 'Gộp {{count}} tài khoản vào {{account}}?',
    description:
      'Mọi bút toán, số dư và cài đặt đang dùng các tài khoản này được chuyển sang tài khoản đích, rồi tài khoản gộp bị xoá.',
    note: 'Không đảo ngược được',
    confirm: 'Gộp tài khoản',
  },
};

/** Dòng báo trên hoá đơn khi luật thuế chọn một mẫu mà bảng thuế đã được sửa tay (U11-B12). */
export const taxOffer = {
  text: 'Luật thuế chọn mẫu "{{name}}", nhưng bảng thuế đã sửa tay nên được giữ nguyên.',
  use: 'Dùng mẫu {{name}}',
};
