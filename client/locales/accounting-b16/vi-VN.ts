/** Từ ngữ B16 phần 1 (phía máy chủ): nhóm tài khoản và khuôn báo cáo tài chính. */

export const errors = {
  ACCOUNTING_NOTE_FORM:
    'Mẫu thuyết minh này không phải của bộ báo cáo mà năm tài chính đã chọn lập (siêu nhỏ: B09-DNSN; không hoạt động liên tục: B09-DNNKLT; còn lại: B09-DNN), hoặc công ty chưa dùng Thông tư 133.',
  ACCOUNTING_NOTE_LOCKED:
    'Năm tài chính và mẫu của bản thuyết minh đã lập thì không đổi được.',
  ACCOUNTING_NOTE_FINAL: 'Bản thuyết minh đã chốt. Hãy mở lại trước khi sửa.',
  ACCOUNTING_NOTE_STALE:
    'Bản thuyết minh đã được người khác sửa. Hãy tải lại rồi sửa tiếp.',
  ACCOUNTING_NOTE_CELL: 'Ô này không nhập tay được, hoặc số nhập không hợp lệ.',
  ACCOUNTING_ACCOUNT_CATEGORY_IN_USE:
    'Nhóm này đang được tài khoản hoặc dòng khuôn dùng. Hãy đổi chúng trước.',
  ACCOUNTING_REPORT_TEMPLATE_CODE_INVALID:
    'Mã tham chiếu chỉ gồm chữ, số và dấu gạch dưới, và không bắt đầu bằng số.',
  ACCOUNTING_REPORT_TEMPLATE_CODE_RESERVED:
    'Mã tham chiếu này trùng tên trong ngôn ngữ công thức. Hãy chọn mã khác.',
  ACCOUNTING_REPORT_TEMPLATE_CODE_DUPLICATE:
    'Mã tham chiếu đã được dòng khác của khuôn này dùng.',
  ACCOUNTING_REPORT_TEMPLATE_REQUIRED:
    'Dòng này cần nhập giá trị ở trường được nêu.',
  ACCOUNTING_REPORT_TEMPLATE_FILTER:
    'Không đọc được bộ lọc tài khoản của dòng này.',
  ACCOUNTING_REPORT_TEMPLATE_FORMULA: 'Không đọc được công thức của dòng này.',
  ACCOUNTING_REPORT_TEMPLATE_FORMULA_NAME:
    'Công thức nhắc tới một dòng không có trong khuôn này.',
  ACCOUNTING_REPORT_TEMPLATE_CYCLE:
    'Các công thức tham chiếu lẫn nhau thành vòng.',
  ACCOUNTING_REPORT_TEMPLATE_SOURCE_UNKNOWN:
    'Nguồn tuỳ biến của dòng này chưa được đăng ký.',
  ACCOUNTING_REPORT_TEMPLATE_SOURCE_PARAMS:
    'Tham số của nguồn tuỳ biến không hợp lệ.',
  ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND: 'Không tìm thấy khuôn báo cáo.',
  ACCOUNTING_REPORT_TEMPLATE_DISABLED: 'Khuôn báo cáo đang tắt.',
  ACCOUNTING_REPORT_TEMPLATE_DIVIDE_BY_ZERO:
    'Một công thức chia cho 0. Hãy kiểm tra dòng được nêu.',
  ACCOUNTING_REPORT_RUN_NOT_FOUND: 'Không tìm thấy lần chạy báo cáo.',
  ACCOUNTING_REPORT_UNASSIGNED_ACCOUNTS:
    'Có tài khoản có số dư mà chưa gán nhóm TT99. Hãy gán trong Cài đặt kế toán.',
};

export const catalogTypes = {
  accountCategory: 'Nhóm tài khoản báo cáo',
  financialReportTemplate: 'Khuôn báo cáo tài chính',
};

/** `accounting.fields` of the account catalog. */
export const accountFields = {
  accountCategory: 'Nhóm báo cáo',
};

/** `accounting.financialReport`: the fields, options and lines of the two catalogs. */
export const financialReport = {
  fields: {
    description: 'Mô tả',
    rootType: 'Loại gốc',
    reportType: 'Loại báo cáo',
    columnLayout: 'Kiểu cột',
    compareDefault: 'So sánh với',
    negativeStyle: 'Số âm',
    rows: 'Các dòng',
    referenceCode: 'Mã tham chiếu',
    displayName: 'Tên hiển thị',
    indentationLevel: 'Mức thụt',
    dataSource: 'Nguồn dữ liệu',
    balanceType: 'Loại số dư',
    boldText: 'In đậm',
    italicText: 'In nghiêng',
    hiddenCalculation: 'Dòng tính ẩn',
    hideWhenEmpty: 'Ẩn khi trống',
    reverseSign: 'Đảo dấu',
    calculationFormula: 'Công thức',
    includeInCharts: 'Hiện trong biểu đồ',
    color: 'Màu',
    fieldtype: 'Kiểu giá trị',
    advancedFiltering: 'Lọc nâng cao',
  },
  options: {
    rootType: {
      asset: 'Tài sản',
      liability: 'Nợ phải trả',
      equity: 'Vốn chủ sở hữu',
      income: 'Thu nhập',
      expense: 'Chi phí',
    },
    reportType: {
      profitAndLoss: 'Lãi lỗ',
      balanceSheet: 'Bảng cân đối kế toán',
      cashFlow: 'Lưu chuyển tiền tệ',
      customFinancialStatement: 'Báo cáo tài chính tuỳ biến',
    },
    columnLayout: {
      period: 'Theo kỳ',
      asAt: 'Tại một ngày',
    },
    compareDefault: {
      none: 'Không',
      openingOfYear: 'Đầu năm',
      priorYear: 'Cùng kỳ năm trước',
      previousPeriod: 'Kỳ trước',
    },
    negativeStyle: {
      minus: '-1.000',
      parentheses: '(1.000)',
    },
    dataSource: {
      accountData: 'Dữ liệu tài khoản',
      calculatedAmount: 'Số tính toán',
      customSource: 'Nguồn tuỳ biến',
      blankLine: 'Dòng trống',
      columnBreak: 'Ngắt cột',
      sectionBreak: 'Ngắt phần',
    },
    balanceType: {
      openingBalance: 'Số dư đầu kỳ',
      closingBalance: 'Số dư cuối kỳ',
      periodMovement: 'Phát sinh trong kỳ',
    },
    fieldtype: {
      currency: 'Tiền tệ',
      float: 'Số thực',
      int: 'Số nguyên',
      percent: 'Phần trăm',
    },
  },
  lines: {
    rows: 'Các dòng',
  },
};
