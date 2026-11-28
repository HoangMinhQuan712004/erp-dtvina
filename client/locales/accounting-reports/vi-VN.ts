/** Chữ của các màn báo cáo kế toán (docs/design/accounting-ui.md mục 8): Sổ cái chi tiết, Sổ chi tiết công nợ, Bảng cân đối số phát sinh. */

export const messages = {
  menu: 'Báo cáo',
  debit: 'Nợ',
  credit: 'Có',
  export: 'Xuất Excel',
  generalLedger: {
    title: 'Sổ cái chi tiết',
    description:
      'Mọi bút toán đã ghi sổ trong một khoảng ngày, kèm số dư sau từng dòng. Dùng khi cần biết một tài khoản, một khách hàng hay một chứng từ đã phát sinh những gì.',
  },
  partyLedger: {
    title: 'Sổ chi tiết công nợ',
    description:
      'Khách hàng còn nợ mình bao nhiêu, hoặc mình còn nợ nhà cung cấp bao nhiêu, và số tiền đó đến từ những chứng từ nào.',
  },
  trialBalance: {
    title: 'Bảng cân đối số phát sinh',
    description:
      'Số dư đầu kỳ, số phát sinh trong kỳ và số dư cuối kỳ của từng tài khoản. Tổng bên Nợ phải bằng tổng bên Có; lệch nghĩa là sổ có chỗ chưa đúng.',
  },
  reading: {
    title: 'Cách đọc báo cáo này',
    debit: 'Nợ',
    debitMeaning:
      'Bên trái của sổ kế toán. Với tài khoản tiền, hàng, phải thu thì Nợ là tăng; với phải trả, doanh thu thì Nợ là giảm.',
    credit: 'Có',
    creditMeaning:
      'Bên phải của sổ kế toán, ngược với Nợ. Mỗi bút toán luôn có tổng Nợ bằng tổng Có.',
    balance: 'Số dư',
    balanceMeaning:
      'Số còn lại sau từng dòng (Nợ trừ Có). Ghi “Nợ” hay “Có” cạnh số thay cho dấu âm: số dư Nợ của tài khoản phải thu là khách còn nợ mình.',
    opening: 'Đầu kỳ',
    openingMeaning:
      'Số dư tại thời điểm ngay trước ngày bắt đầu: kết quả của mọi bút toán trước đó.',
    against: 'TK đối ứng',
    againstMeaning:
      'Tài khoản ở phía bên kia của cùng bút toán. Thu tiền khách: ghi Nợ tiền, đối ứng là phải thu.',
    due: 'Hạn',
    dueMeaning:
      'Ngày đến hạn thanh toán của hoá đơn; chỉ có ở dòng của hoá đơn.',
  },
  reportNames: {
    report: 'Báo cáo kế toán',
    generalLedger: 'Sổ cái chi tiết',
    partyLedger: 'Sổ chi tiết công nợ',
    trialBalance: 'Bảng cân đối số phát sinh',
    agingDetail: 'Tuổi nợ chi tiết',
    agingSummary: 'Tuổi nợ tổng hợp',
    taxStatement: 'Bảng kê hoá đơn theo thuế suất',
    ledgerCheck: 'Đối chiếu sổ cái và sổ công nợ',
  },
  voucherTypes: {
    salesInvoice: 'Hoá đơn bán',
    purchaseInvoice: 'Hoá đơn mua',
    journalEntry: 'Phiếu kế toán',
    paymentEntry: 'Chứng từ thanh toán',
  },
  partyTypes: {
    customer: 'Khách hàng',
    supplier: 'Nhà cung cấp',
  },
  voucher: {
    denied: 'Bạn không có quyền xem chứng từ này.',
  },
  columns: {
    date: 'Ngày',
    voucher: 'Chứng từ',
    remarks: 'Diễn giải',
    account: 'Tài khoản',
    party: 'Đối tượng',
    accountParty: 'Tài khoản / Đối tượng',
    against: 'TK đối ứng',
    due: 'Hạn',
    dueOn: 'Hạn {{date}}',
    debit: 'Nợ (VND)',
    credit: 'Có (VND)',
    balance: 'Số dư',
    billNo: 'Số hoá đơn nhà cung cấp: {{number}}',
    cancelled: 'Chứng từ đã huỷ',
  },
  rows: {
    opening: 'Số dư đầu kỳ',
    total: 'Cộng phát sinh',
    closing: 'Số dư cuối kỳ',
    grand: 'Tổng cộng',
  },
  summary: {
    debit: 'Phát sinh Nợ (VND)',
    credit: 'Phát sinh Có (VND)',
  },
  group: {
    expand: 'Mở {{name}}',
    collapse: 'Gập {{name}}',
    lines: '{{count}} dòng đang ẩn',
  },
  more: {
    shown: 'Đã hiển thị {{rows}} dòng, còn nữa.',
    load: 'Tải thêm',
    failed: 'Không tải được trang tiếp theo. Các dòng đã có vẫn giữ nguyên.',
  },
  filters: {
    range: 'Khoảng ngày',
    accounts: 'Tài khoản',
    accountNoun: 'tài khoản',
    addAccount: 'Thêm tài khoản…',
    party: 'Đối tượng',
    partyType: 'Loại đối tượng',
    partyAny: 'Mọi đối tượng',
    customer: 'Khách hàng',
    supplier: 'Nhà cung cấp',
    parties: 'Đối tượng đã chọn',
    customerNoun: 'khách hàng',
    supplierNoun: 'nhà cung cấp',
    addCustomer: 'Thêm khách hàng…',
    addSupplier: 'Thêm nhà cung cấp…',
    receivable: 'Phải thu (khách hàng)',
    payable: 'Phải trả (nhà cung cấp)',
    voucher: 'Số chứng từ',
    voucherHint: 'Số chứng từ, Enter để lọc',
    costCenters: 'Trung tâm chi phí',
    costCenterNoun: 'trung tâm chi phí',
    addCostCenter: 'Thêm trung tâm chi phí…',
    groupBy: 'Gộp theo',
    groupNone: 'Không gộp',
    groupAccount: 'Gộp theo tài khoản',
    groupParty: 'Gộp theo đối tượng',
    groupVoucher: 'Gộp theo chứng từ',
    showCancelledTitle: 'Chứng từ đã huỷ',
    showCancelled: 'Hiện cả chứng từ đã huỷ',
    showOpeningTitle: 'Bút toán đầu kỳ',
    showOpening: 'Hiện cả bút toán số dư đầu kỳ',
    showOpeningTrial:
      'Gồm bút toán số dư đầu kỳ (phiếu nhập số dư ban đầu)',
    showZeroTitle: 'Tài khoản không có số',
    showZero: 'Hiện cả tài khoản không có số',
    showNetTitle: 'Số ròng',
    showNet: 'Mỗi cột chỉ một bên: Nợ trừ Có, rồi ghi vào bên lớn hơn',
    showUnclosed: 'Tính lãi lỗ năm trước vào số dư đầu kỳ',
    remove: 'Bỏ {{name}}',
  },
  states: {
    loading: 'Đang tải báo cáo',
    working: 'Đang tổng hợp số liệu, việc này có thể mất một lúc…',
    stop: 'Dừng lại',
    stoppedTitle: 'Đã dừng',
    stopped: 'Báo cáo chưa chạy xong nên chưa có số liệu. Chạy lại khi bạn sẵn sàng.',
    again: 'Chạy lại',
    tooLargeTitle: 'Báo cáo này quá lớn để xem trên màn hình',
    tooLarge:
      'Với bộ lọc hiện tại có {{rows}} dòng, màn hình chỉ hiện được tối đa {{max}} dòng. Hãy lọc hẹp lại (khoảng ngày ngắn hơn, chọn đối tượng hoặc tài khoản), hoặc xuất ra Excel: tệp Excel không giới hạn số dòng.',
    forbiddenTitle: 'Bạn không có quyền xem báo cáo kế toán',
    forbidden:
      'Hãy nhờ quản trị viên cấp quyền “Báo cáo kế toán” cho vai trò của bạn.',
    failedTitle: 'Không chạy được báo cáo',
    failed: 'Có lỗi khi chạy báo cáo. Hãy thử lại.',
    network: 'Không kết nối được tới máy chủ. Các bộ lọc của bạn vẫn còn, hãy thử lại.',
    retry: 'Thử lại',
    clearFilters: 'Xoá bộ lọc',
  },
  empty: {
    title: 'Không có bút toán trong khoảng này',
    text: 'Không có bút toán nào đã ghi sổ từ {{range}} với các bộ lọc đang bật. Thử mở rộng khoảng ngày hoặc bỏ bớt bộ lọc.',
  },
  trial: {
    account: 'Tài khoản',
    opening: 'Dư đầu kỳ',
    period: 'Phát sinh',
    closing: 'Dư cuối kỳ',
    total: 'Tổng cộng',
    unbalancedCell: 'Tổng Nợ khác tổng Có ở cột này',
    expandAll: 'Mở hết',
    collapseAll: 'Gập hết',
    year: 'Năm tài chính {{year}}, từ {{from}} đến {{to}}. Số tiền tính bằng VND.',
    clamped: '(Khoảng ngày đã được đưa về trong năm tài chính.)',
    emptyTitle: 'Không có số liệu trong khoảng này',
    emptyText:
      'Không có tài khoản nào phát sinh hoặc có số dư. Bật “Hiện cả tài khoản không có số” hoặc đổi khoảng ngày.',
    unbalancedTitle: 'Bảng chưa cân: tổng Nợ khác tổng Có',
    unbalancedText:
      'Thường là vì lãi, lỗ của năm trước chưa được kết chuyển (tức là chưa dồn doanh thu và chi phí của năm trước vào “lợi nhuận chưa phân phối”), mà hệ thống chưa có chứng từ kết chuyển. Bật công tắc dưới đây để tính phần lãi lỗ đó vào số dư đầu kỳ; bảng sẽ cân.',
    profitLossOnTitle: 'Đang tính lãi lỗ năm trước vào số dư đầu kỳ',
    profitLossOnText:
      'Doanh thu và chi phí của các năm trước được dồn vào số dư đầu kỳ để bảng cân. Tắt đi nếu bạn muốn xem số liệu đúng như sổ ghi.',
    openingMeaning:
      'Số dư tại thời điểm ngay trước ngày bắt đầu, tách thành bên Nợ và bên Có.',
    periodMeaning: 'Tổng tiền ghi Nợ và ghi Có của tài khoản trong khoảng ngày.',
    balancedTerm: 'Dấu cảnh báo',
    balancedMeaning:
      'Nếu tổng Nợ khác tổng Có ở một nhóm cột, ô tổng của nhóm đó có dấu cảnh báo: sổ chưa cân.',
  },
} as const;
