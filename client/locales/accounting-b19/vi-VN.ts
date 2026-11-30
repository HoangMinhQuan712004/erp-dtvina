/** Từ B19 (phần máy chủ): phân bổ doanh thu và chi phí nhiều kỳ (deferred), chứng từ Chạy phân bổ và các lỗi của nó. */

export const errors = {
  ACCOUNTING_DEFERRED_ACCOUNT_REQUIRED: 'Chọn tài khoản chờ phân bổ (3387 hoặc 242) của dòng, hoặc đặt tài khoản mặc định ở mặt hàng hay công ty.',
  ACCOUNTING_DEFERRED_ACCOUNT_INVALID: 'Tài khoản chờ phân bổ phải là tài khoản chi tiết đang dùng.',
  ACCOUNTING_DEFERRED_DATES_REQUIRED: 'Nhập ngày bắt đầu và ngày kết thúc dịch vụ của dòng phân bổ.',
  ACCOUNTING_DEFERRED_START_AFTER_END: 'Ngày bắt đầu dịch vụ không được sau ngày kết thúc dịch vụ.',
  ACCOUNTING_DEFERRED_END_BEFORE_POSTING: 'Ngày kết thúc dịch vụ không được trước ngày ghi sổ của hoá đơn.',
  ACCOUNTING_DEFERRED_STOP_BEFORE_START: 'Ngày dừng dịch vụ không được trước ngày bắt đầu dịch vụ.',
  ACCOUNTING_DEFERRED_STOP_AFTER_END: 'Ngày dừng dịch vụ không được sau ngày kết thúc dịch vụ.',
  ACCOUNTING_DEFERRED_STOP_CHANGED: 'Ngày dừng dịch vụ đã đặt thì không đổi được nữa.',
  ACCOUNTING_DEFERRED_REPOST_BLOCKED: 'Hoá đơn có dòng phân bổ không ghi sổ lại được.',
  ACCOUNTING_DEFERRED_PROCESS_DATES: 'Ngày kết thúc không được trước ngày bắt đầu.',
  ACCOUNTING_DEFERRED_PROCESS_MANUAL: 'Không lập tay được chạy phân bổ khi đang bật tự ghi kỳ đến hạn. Hãy tắt “Tự ghi các kỳ phân bổ đã đến hạn” ở Thiết lập kế toán rồi thử lại.',
  ACCOUNTING_DEFERRED_PROCESS_FAILED: 'Lần chạy phân bổ chưa ghi được một số dòng; xem danh sách lỗi của lần chạy.',
  ACCOUNTING_DEFERRED_CALLER: 'Không có người để thực hiện lần chạy phân bổ.',
  ACCOUNTING_DEFERRED_SCHEDULE_TYPE: 'Hoá đơn này không có dòng phân bổ.',
  ACCOUNTING_SETTINGS_DEFERRED_BASIS: 'Cách tính bút toán phân bổ phải là theo ngày hoặc theo tháng.',
};

/** The deferred cells of an invoice row (`accounting.invoice.fields`). */
export const invoiceFields = {
  enableDeferredRevenue: 'Phân bổ doanh thu',
  deferredRevenueAccount: 'Tài khoản doanh thu chờ phân bổ',
  enableDeferredExpense: 'Phân bổ chi phí',
  deferredExpenseAccount: 'Tài khoản chi phí chờ phân bổ',
  serviceStartDate: 'Ngày bắt đầu dịch vụ',
  serviceEndDate: 'Ngày kết thúc dịch vụ',
  serviceStopDate: 'Ngày dừng dịch vụ',
};

export const processDeferred = {
  title: 'Chạy phân bổ',
  fields: {
    type: 'Loại',
    startDate: 'Từ ngày',
    endDate: 'Đến ngày',
    postingDate: 'Ngày ghi sổ',
    account: 'Tài khoản chờ phân bổ',
  },
  options: {
    type: {
      income: 'Doanh thu chờ phân bổ',
      expense: 'Chi phí chờ phân bổ',
    },
  },
};

/** The notice of a run that left rows unbooked; merged into `accounting.notices` by the locale index. */
export const notices = {
  deferredFailed: {
    name: 'Chạy phân bổ bị lỗi',
    trigger: 'Một lần chạy phân bổ không ghi được một số dòng hoá đơn',
    recipients: 'Người tạo lần chạy (người của công ty với việc nền hằng giờ)',
    rule: 'Hộp thư, và email nếu người đó có địa chỉ. Các dòng lỗi được thử lại ở lần chạy sau.',
    title: 'Lần chạy phân bổ {{number}} chưa ghi hết các dòng',
    body: 'Lần chạy phân bổ {{type}} {{number}} đến ngày {{endDate}} còn {{count}} dòng chưa ghi:\n{{errors}}',
  },
  variables: {
    endDate: 'Đến ngày của lần chạy',
    count: 'Số dòng lỗi',
    errors: 'Các dòng lỗi và lý do',
  },
};
