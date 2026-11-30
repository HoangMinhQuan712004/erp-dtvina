/** B18 words (screen part): the budget's screens, its report and the notices on a voucher; the server's field words are `accounting-b18`. */

/** Màn Ngân sách (`accounting.budgetScreen`). */
export const budgetScreen = {
  new: 'Thêm ngân sách',
  newTitle: 'Ngân sách mới',
  created: 'Đã tạo ngân sách',
  createFailed: 'Chưa tạo được ngân sách',
  infoTab: 'Thông tin',
  distributionTab: 'Kỳ phân bổ',
  cancelNote: 'Huỷ ngân sách thì ngân sách thôi kiểm chi tiêu. Sổ cái không đổi.',
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
  control: 'Khi vượt ngân sách',
  actionAnnual: 'Vượt ngân sách năm',
  actionMonthly: 'Vượt ngân sách tháng luỹ kế',
  actionStop: 'Dừng',
  actionWarn: 'Cảnh báo',
  actionIgnore: 'Bỏ qua',
  groups: {
    materialRequest: 'Yêu cầu vật tư',
    purchaseOrder: 'Đơn mua hàng',
    actual: 'Chi phí thực tế',
    cumulative: 'Chi phí cộng dồn',
  },
  cumulativeNote: 'Gộp đơn mua, yêu cầu vật tư và chi phí thực tế.',
  needStock: 'Cần phân hệ Kho',
  revisionOf: 'Bản sửa đổi của',
  revisedTo: 'Đã sửa thành',
  openBudget: 'Mở {{number}}',
  revise: 'Sửa đổi',
  reviseTitle: 'Sửa đổi ngân sách này?',
  reviseText: 'Ngân sách hiện tại sẽ bị huỷ và một bản nháp mới được tạo để bạn chỉnh.',
  reviseConfirm: 'Sửa đổi',
  reviseKeep: 'Giữ nguyên',
  revised: 'Đã tạo bản sửa đổi nháp',
  reviseFailed: 'Chưa sửa đổi được ngân sách',
  afterApprovalTitle: 'Sửa hành động sau khi duyệt',
  afterApprovalHint: 'Sau khi duyệt chỉ đổi được các hành động. Muốn đổi số tiền hay kỳ thì sửa đổi ngân sách.',
  afterApprovalSave: 'Lưu hành động',
  afterApprovalSaved: 'Đã lưu hành động',
  afterApprovalFailed: 'Chưa lưu được hành động',
  distribution: {
    title: 'Các kỳ của ngân sách',
    emptyTitle: 'Chưa có kỳ nào',
    emptyText: 'Các kỳ được tạo khi bạn lưu ngân sách.',
    equalNote: 'Đang chia đều giữa các kỳ. Tắt "Chia đều theo kỳ" để sửa từng kỳ.',
    manualNote: 'Sửa số tiền hoặc phần trăm của từng kỳ; ô còn lại tự tính.',
    start: 'Từ ngày',
    end: 'Đến ngày',
    amount: 'Số tiền',
    percent: 'Phần trăm',
    total: 'Tổng',
    mismatchAmount: 'Tổng các kỳ là {{total}}, phải bằng số tiền ngân sách {{budget}}.',
    mismatchPercent: 'Tổng phần trăm là {{total}}, phải bằng 100.',
    unsaved: 'Đã sửa. Lưu ngân sách để áp dụng các kỳ.',
  },
};

/** Báo cáo Ngân sách và thực tế (`accounting.budgetReport`). */
export const budgetReport = {
  menu: 'Ngân sách và thực tế',
  title: 'Ngân sách và thực tế',
  groupTitle: 'Ngân sách',
  filters: {
    fromYear: 'Từ năm',
    toYear: 'Đến năm',
    period: 'Kỳ',
    against: 'Ngân sách cho',
    values: 'Giá trị',
    addValue: 'Thêm {{name}}',
    cumulative: 'Cộng dồn',
    cumulativeChip: 'Cộng dồn',
    cumulativeHint: 'Mỗi kỳ cộng thêm các kỳ trước nó.',
  },
  periods: {
    monthly: 'Tháng',
    quarterly: 'Quý',
    halfYearly: 'Nửa năm',
    yearly: 'Năm',
  },
  columns: {
    account: 'Tài khoản',
    budget: 'Ngân sách',
    actual: 'Thực tế',
    variance: 'Chênh lệch',
    total: 'Tổng',
  },
  label: {
    month: 'Th{{month}}/{{year}}',
    span: 'Th{{from}} - Th{{to}}/{{year}}',
    spanAcross: 'Th{{from}}/{{fromYear}} - Th{{to}}/{{toYear}}',
    year: 'Năm {{year}}',
  },
  chart: {
    title: 'Ngân sách và thực tế theo kỳ',
    budget: 'Ngân sách',
    actual: 'Thực tế',
    summary: 'Biểu đồ cột ngân sách và thực tế của {{count}} kỳ, tổng của mọi hàng.',
  },
  emptyTitle: 'Chưa có ngân sách nào trong khoảng này',
  emptyText: 'Chọn khoảng năm khác hoặc lập ngân sách đã duyệt cho các năm này.',
  noYears: 'Chưa có năm tài chính',
  openLedger: 'Mở Sổ cái của {{account}}',
};

/** Dải cảnh báo và lỗi vượt ngân sách trên chứng từ (`accounting.budgetNotice`). */
export const budgetNotice = {
  warningTitle: 'Chứng từ này làm vượt ngân sách',
  warningTitleMany: 'Chứng từ này làm vượt {{count}} ngân sách',
  blockedTitle: 'Chưa duyệt được vì vượt ngân sách',
  previewTitle: 'Duyệt sẽ làm vượt ngân sách',
  openBudget: 'Mở ngân sách {{number}}',
  open: 'Mở ngân sách',
  exceptionRole: 'Ngân sách đặt Dừng, bạn vẫn duyệt được nhờ vai trò được vượt ngân sách.',
  sentence: {
    annual:
      'Ngân sách {{number}} của tài khoản {{account}} theo {{against}} {{value}} là {{limit}} cả năm. Chứng từ làm vượt {{excess}}.',
    monthly:
      'Ngân sách {{number}} của tài khoản {{account}} theo {{against}} {{value}} luỹ kế đến tháng này là {{limit}}. Chứng từ làm vượt {{excess}}.',
    cumulativeAnnual:
      'Ngân sách {{number}} của tài khoản {{account}} theo {{against}} {{value}} là {{limit}} cả năm. Tính gộp cả đơn mua và yêu cầu vật tư, chứng từ làm vượt {{excess}}.',
    cumulativeMonthly:
      'Ngân sách {{number}} của tài khoản {{account}} theo {{against}} {{value}} luỹ kế đến tháng này là {{limit}}. Tính gộp cả đơn mua và yêu cầu vật tư, chứng từ làm vượt {{excess}}.',
  },
  against: {
    costCenter: 'bộ phận',
    project: 'dự án',
    dimension: 'chiều',
  },
};
