/** Từ ngữ F112: Email báo cáo tự động (Frappe `auto_email_report`); bảng ngôn ngữ chính gộp vào. */

export const errors = {
  ACCOUNTING_AER_REPORT: 'Báo cáo này không gửi qua email được.',
  ACCOUNTING_AER_EMAIL_INVALID:
    'Hãy nhập địa chỉ email hợp lệ, mỗi dòng một địa chỉ hoặc cách nhau bằng dấu phẩy.',
  ACCOUNTING_AER_LIMIT:
    'Mỗi người chỉ có tối đa 20 báo cáo gửi qua email. Hãy tắt hoặc xoá bớt một báo cáo.',
  ACCOUNTING_AER_DATE_FIELD:
    'Hãy chọn hai bộ lọc ngày của báo cáo này, và chọn đủ cả hai khi đã đặt kỳ.',
  ACCOUNTING_AER_FILTERS: 'Bộ lọc không hợp lệ với báo cáo này.',
  ACCOUNTING_AER_NOT_FOUND: 'Báo cáo gửi email này không tồn tại.',
  ACCOUNTING_AER_FILE_TOO_LARGE:
    'Tệp báo cáo quá lớn để gửi qua email. Chọn Excel hoặc CSV, hoặc thu hẹp bộ lọc.',
};

export const notices = {
  autoEmailReport: {
    name: 'Báo cáo gửi qua email',
    trigger:
      'Việc nền hằng ngày (hoặc nút Gửi ngay) gửi một Email báo cáo tự động',
    recipients: 'Các địa chỉ của Email báo cáo tự động',
    rule: 'Chỉ qua email. Thư mang bảng báo cáo (định dạng HTML) hoặc tệp báo cáo đính kèm (Excel, CSV, PDF); không gửi khi báo cáo không có dòng nào và "Chỉ gửi khi có dữ liệu" đang bật.',
    title: '{{title}}',
    body: '{{title}}\n{{description}}\n{{date}}',
  },
  variables: {
    title: 'Tên báo cáo gửi qua email',
    description: 'Mô tả của báo cáo đó',
  },
};

export const autoEmail = {
  tab: 'Email báo cáo',
  setup: 'Thiết lập email tự động',
  kind: 'Báo cáo gửi email',
  new: 'Báo cáo gửi email mới',
  note: 'Báo cáo tự gửi tới các địa chỉ này, với bộ lọc bên dưới.',
  intro:
    'Các báo cáo tự gửi qua email: ai nhận, gửi bao lâu một lần và ở dạng nào. Việc nền hằng ngày sẽ gửi; "Gửi ngay" gửi một báo cáo tức thì.',
  add: 'Thêm',
  empty:
    'Chưa có báo cáo nào gửi qua email. Mở một báo cáo và chọn "Thiết lập email tự động" ở trình đơn của nó, hoặc thêm ở đây.',
  loadFailed: 'Không tải được danh sách báo cáo gửi email.',
  on: 'Bật',
  off: 'Tắt',
  lastSent: 'Gửi lần cuối {{date}}',
  sendNow: 'Gửi ngay',
  download: 'Tải xuống',
  edit: 'Sửa',
  delete: 'Xoá',
  deleteTitle: 'Xoá {{name}}?',
  deleteBody:
    'Báo cáo không còn được gửi qua email. Bản thân báo cáo không đổi.',
  sentNow: 'Đã gửi tới {{to}}',
  notSent: {
    noData: 'Báo cáo không có dòng nào nên chưa gửi.',
    notConfigured: 'Chưa cấu hình kênh email cho thông báo.',
    switchedOff:
      'Email của thông báo này đang tắt trong Cài đặt hệ thống › Thông báo.',
  },
  saved: 'Đã lưu',
  save: 'Lưu',
  failed: 'Không lưu được. Hãy kiểm tra các ô rồi thử lại.',
  report: 'Báo cáo',
  emailTo: 'Gửi tới',
  emailToHint: 'Mỗi dòng một địa chỉ, hoặc cách nhau bằng dấu phẩy.',
  frequencyLabel: 'Tần suất',
  formatLabel: 'Định dạng',
  dayOfWeek: 'Thứ trong tuần',
  frequency: {
    daily: 'Hằng ngày',
    weekdays: 'Các ngày trong tuần (thứ Hai đến thứ Sáu)',
    weekly: 'Hằng tuần',
    monthly: 'Hằng tháng',
  },
  format: { html: 'HTML', xlsx: 'Excel', csv: 'CSV', pdf: 'PDF' },
  day: {
    monday: 'Thứ Hai',
    tuesday: 'Thứ Ba',
    wednesday: 'Thứ Tư',
    thursday: 'Thứ Năm',
    friday: 'Thứ Sáu',
    saturday: 'Thứ Bảy',
    sunday: 'Chủ nhật',
  },
  dynamic: 'Ngày chạy theo hôm nay',
  fromDateField: 'Bộ lọc từ ngày',
  toDateField: 'Bộ lọc đến ngày',
  period: 'Kỳ',
  firstDay: 'Bắt đầu từ ngày đầu của kỳ',
  periods: {
    daily: 'Ngày',
    weekly: 'Tuần',
    monthly: 'Tháng',
    quarterly: 'Quý',
    halfYearly: 'Nửa năm',
    yearly: 'Năm',
  },
  dateFilter: {
    from: 'Từ ngày',
    to: 'Đến ngày',
    periodStartDate: 'Đầu kỳ',
    periodEndDate: 'Cuối kỳ',
  },
  reports: {
    generalLedger: 'Sổ cái chi tiết',
    partyLedger: 'Sổ chi tiết công nợ',
    trialBalance: 'Bảng cân đối số phát sinh',
    agingDetail: 'Công nợ theo tuổi nợ (chi tiết)',
    agingSummary: 'Công nợ theo tuổi nợ (tổng hợp)',
    taxStatement: 'Bảng kê thuế',
    ledgerCheck: 'Kiểm tra sổ cái',
    balanceSheet: 'Bảng cân đối kế toán',
    profitAndLoss: 'Báo cáo lãi lỗ',
    cashFlow: 'Báo cáo lưu chuyển tiền tệ',
    tt99b01: 'Thông tư 99 - B01',
    tt99b02: 'Thông tư 99 - B02',
    tt99b03: 'Thông tư 99 - B03',
    grossNet: 'Lãi gộp và lãi ròng',
    financialStatement: 'Báo cáo tài chính theo mẫu',
    dayBook: 'Nhật ký chứng từ',
    voucherBalance: 'Cân đối chứng từ',
    invalidEntries: 'Bút toán không hợp lệ',
    partySummary: 'Tổng hợp công nợ đối tác',
    profitability: 'Lợi nhuận theo phân tích',
    dimensionBalance: 'Số dư theo chiều phân tích',
    ratios: 'Các chỉ số tài chính',
    vatReturn: 'Tờ khai thuế GTGT',
    budgetVariance: 'Chênh lệch ngân sách',
    bankReconciliation: 'Đối chiếu ngân hàng',
    assetRegister: 'Sổ tài sản cố định',
    assetDepreciationLedger: 'Sổ khấu hao tài sản',
    assetBalances: 'Số dư tài sản',
  },
  filters: 'Bộ lọc',
  filtersHint:
    'Viết dạng JSON. Mở từ màn hình báo cáo thì bộ lọc đang chọn được mang theo.',
  filtersJson: 'Hãy viết bộ lọc dạng một đối tượng JSON.',
  description: 'Mô tả',
  sendIfData: 'Chỉ gửi khi có dữ liệu',
  enabled: 'Bật',
};
