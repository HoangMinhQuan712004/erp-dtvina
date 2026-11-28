/** Lời Việt của màn Chứng từ thanh toán và công cụ Đối trừ công nợ (docs/design/accounting-ui.md mục 6, 7.3, 7.4). */

const kindLabels = (receive: string, pay: string, transfer: string) => ({
  receive,
  pay,
  internalTransfer: transfer,
});

export const messages = {
  title: 'Chứng từ thanh toán',
  description:
    'Thu tiền khách, chi tiền nhà cung cấp và chuyển tiền giữa các tài khoản. Duyệt thì ghi sổ.',
  new: 'Lập chứng từ thanh toán',
  newTitle: 'Chứng từ thanh toán mới',
  newFrom: {
    receive: 'Ghi nhận thu tiền',
    pay: 'Ghi nhận chi tiền',
  },
  searchPlaceholder: 'Tìm số chứng từ, đối tượng, số tham chiếu',
  emptyTitle: 'Chưa có chứng từ thanh toán',
  emptyText:
    'Lập phiếu thu khi khách trả tiền, phiếu chi khi trả nhà cung cấp.',
  noCreate: 'Bạn chưa có quyền lập chứng từ thanh toán.',
  save: 'Lưu nháp',
  saveFirstFailed: 'Chưa lưu được các chỗ vừa sửa, nên chưa duyệt.',
  created: 'Đã lập chứng từ {{number}}',
  createFailed: 'Chưa lập được chứng từ thanh toán.',
  prefillFailed: 'Chưa đọc được hoá đơn để điền sẵn. Bạn có thể nhập tay.',
  fromNote: 'Lập từ hoá đơn {{number}}. Duyệt xong sẽ quay lại hoá đơn.',
  unallocatedOn: 'Còn {{amount}} chưa phân bổ vào hoá đơn',
  kinds: kindLabels('Thu tiền', 'Chi tiền', 'Chuyển nội bộ'),
  tabs: {
    details: 'Chi tiết',
    all: 'Tất cả',
    unallocated: 'Chưa phân bổ hết',
    unallocatedTitle: 'Chứng từ đã duyệt còn tiền chưa phân bổ',
  },
  suggest: { thisMonth: 'Hạch toán trong tháng này' },
  afterApproval: {
    title: 'Sửa sau khi duyệt',
    hint: 'Chứng từ đã duyệt chỉ cho sửa vài ô này. Đổi bộ phận hay tài khoản sẽ ghi lại sổ cái; các ô còn lại chỉ đổi trên chứng từ.',
    none: 'Chưa chọn',
    save: 'Lưu thay đổi',
    reset: 'Bỏ thay đổi',
    close: 'Đóng',
    saved: 'Đã lưu. Sổ cái đã cập nhật nếu cần.',
    failed: 'Không lưu được',
  },
  columns: {
    kind: 'Kiểu',
    postingDate: 'Ngày hạch toán',
    party: 'Đối tượng',
    amount: 'Số tiền',
    unallocated: 'Chưa phân bổ',
    chequeNo: 'Số chứng từ ngân hàng',
    document: 'Chứng từ',
    due: 'Đến hạn',
    outstanding: 'Còn nợ',
    outstandingAtEntry: 'Còn nợ lúc lập phiếu',
    allocated: 'Phân bổ',
    total: 'Tổng tiền',
    deductionAmount: 'Số tiền',
    rate: 'Thuế suất',
    taxAmount: 'Tiền thuế',
  },
  // Nhãn đổi theo kiểu thanh toán: người không học kế toán đọc được.
  labels: {
    paidFrom: kindLabels(
      'Tài khoản công nợ phải thu của khách',
      'Tiền chi ra từ tài khoản',
      'Chuyển từ tài khoản',
    ),
    paidTo: kindLabels(
      'Tiền thu vào tài khoản',
      'Tài khoản công nợ phải trả nhà cung cấp',
      'Chuyển đến tài khoản',
    ),
    paidAmount: kindLabels('Số tiền thu', 'Số tiền chi', 'Số tiền chuyển đi'),
    receivedAmount: kindLabels(
      'Số tiền thu',
      'Số tiền chi',
      'Số tiền nhận vào',
    ),
    chequeNo: kindLabels(
      'Số tham chiếu ngân hàng',
      'Số tham chiếu ngân hàng',
      'Số tham chiếu ngân hàng',
    ),
    chequeDate: kindLabels(
      'Ngày tham chiếu ngân hàng',
      'Ngày tham chiếu ngân hàng',
      'Ngày tham chiếu ngân hàng',
    ),
  },
  partyTitle: { receive: 'Thu của ai', pay: 'Chi cho ai' },
  partyHint: {
    receive: 'Chọn khách hàng. Tài khoản phải thu của khách tự điền.',
    pay: 'Chọn nhà cung cấp. Tài khoản phải trả của nhà cung cấp tự điền.',
    internalTransfer: '',
  },
  moneyTitle: {
    receive: 'Tiền vào đâu và bao nhiêu',
    pay: 'Tiền ra từ đâu và bao nhiêu',
    internalTransfer: 'Chuyển từ đâu đến đâu',
  },
  moneyHint: {
    receive: 'Chọn hình thức hoặc tài khoản ngân hàng của công ty nhận tiền.',
    pay: 'Chọn hình thức hoặc tài khoản ngân hàng của công ty chi tiền.',
    internalTransfer:
      'Số tiền chuyển đi và nhận vào có thể khác nhau (phí chuyển).',
  },
  bankNote:
    'Tài khoản ngân hàng cần số tham chiếu và ngày tham chiếu của ngân hàng.',
  shown: { bank: 'Ngân hàng', bankAccountNo: 'Số tài khoản ngân hàng' },
  allocationTitle: 'Phân bổ vào hoá đơn',
  allocationHint: {
    receive:
      'Số tiền thu trả cho những hoá đơn nào. Phần chưa phân bổ là trả trước của khách.',
    pay: 'Số tiền chi trả cho những hoá đơn nào. Phần chưa phân bổ là trả trước cho nhà cung cấp.',
    internalTransfer: '',
  },
  take: 'Lấy chứng từ còn nợ',
  takeNeedsParty: 'Chọn đối tượng trước để lấy các chứng từ còn nợ.',
  noAllocation:
    'Chưa phân bổ vào hoá đơn nào. Có thể để trống: cả số tiền là trả trước, đối trừ sau ở “Đối trừ công nợ”.',
  summary: {
    paid: 'Số tiền',
    allocated: 'Tổng đã phân bổ',
    unallocated: 'Chưa phân bổ',
    difference: 'Chênh lệch',
    advanceCustomer: '{{amount}} còn lại ghi là tiền khách trả trước.',
    advanceSupplier:
      '{{amount}} còn lại ghi là tiền trả trước cho nhà cung cấp.',
    differenceNote:
      'Còn lệch {{amount}}. Chênh lệch phải về 0 mới duyệt được: xoá sổ phần lệch vào khấu trừ, hoặc sửa số tiền.',
    writeOff: 'Xoá sổ phần chênh',
    writeOffText: 'Xoá sổ phần chênh lệch',
    noWriteOffAccount: 'Công ty chưa chọn tài khoản xoá sổ chênh lệch.',
    openSettings: 'Mở cài đặt kế toán',
  },
  deductionsTitle: 'Khấu trừ',
  deductionsHint: {
    party:
      'Phí ngân hàng, chiết khấu, làm tròn: phần trừ khỏi số tiền để số khớp.',
    transfer: 'Phí và chênh lệch của khoản chuyển.',
  },
  taxesTitle: 'Thuế trên chứng từ',
  taxesHint: 'Chỉ dùng khi thuế tính ngay trên khoản thu hay chi này.',
  remarksTitle: 'Ghi chú',
  remarksHint: 'Bằng chữ tự cập nhật theo số tiền.',
  inWords: 'Bằng chữ: {{words}}',
  dateSwitch: 'Cho sửa ngày giờ hạch toán',
  dateSwitchHint: 'Mặc định là hôm nay. Bật để chọn ngày khác.',
  calcRefusal: {
    default: 'Chưa tính được các dòng thuế. Kiểm tra lại dòng thuế.',
    TAX_ROW_REFERENCE_FIRST_ROW:
      'Dòng thuế đầu không thể tính trên dòng trước.',
    TAX_ROW_REFERENCE_FORWARD:
      'Dòng thuế {{row}} tham chiếu một dòng ở sau nó.',
    TAX_INCLUDED_ACTUAL:
      'Dòng thuế {{row}} là số cố định nên không gộp vào số tiền được.',
  },
  referencesEditor: {
    emptyTitle: 'Chưa phân bổ vào hoá đơn nào',
    emptyText: 'Bấm “Lấy chứng từ còn nợ” để chọn các hoá đơn cần trả.',
  },
  deductionsEditor: {
    add: 'Thêm dòng khấu trừ',
    emptyTitle: 'Chưa có khoản khấu trừ',
    emptyText: 'Thêm phí ngân hàng hay chiết khấu nếu có.',
  },
  taxesEditor: {
    add: 'Thêm dòng thuế',
    emptyTitle: 'Chưa có dòng thuế',
    emptyText: 'Chọn mẫu thuế ở trên, hoặc thêm từng dòng.',
  },
  viewTotal: 'Cộng',
  menu: { unreconcile: 'Gỡ đối trừ' },
  cancel: {
    ledger: 'Huỷ sẽ đảo các bút toán đã ghi.',
    invoices: 'Các hoá đơn đã được chứng từ này trả sẽ nợ lại phần đó.',
  },
  outstanding: {
    eyebrow: 'Chứng từ còn nợ',
    title: 'Chứng từ còn nợ của {{party}}',
    text: {
      customer: 'Hoá đơn bán đã duyệt mà khách còn nợ, cũ nhất lên trước.',
      supplier:
        'Hoá đơn mua đã duyệt mà còn nợ nhà cung cấp, cũ nhất lên trước.',
    },
    postingFrom: 'Ngày hạch toán từ',
    postingTo: 'Ngày hạch toán đến',
    dueFrom: 'Đến hạn từ',
    dueTo: 'Đến hạn đến',
    above: 'Còn nợ lớn hơn',
    below: 'Còn nợ nhỏ hơn',
    search: 'Lọc',
    rangeHint: 'Mặc định lấy 30 ngày gần nhất. Mở rộng khoảng ngày nếu thiếu.',
    failed: 'Chưa lấy được danh sách. Thử lại.',
    empty: 'Không có chứng từ nào còn nợ của {{party}} trong khoảng này.',
    all: 'Chọn tất cả',
    dueOn: 'Đến hạn {{date}}',
    returnNote: 'Hoá đơn trả hàng: phần cần hoàn lại',
    pickedNone: 'Chưa chọn chứng từ nào',
    picked: 'Đã chọn {{count}} chứng từ, còn nợ {{amount}}',
    take: 'Lấy {{count}} chứng từ',
    spread: 'Tự chia số tiền, hạn cũ nhất trước',
    spreadHint:
      'Số tiền đã nhập ({{kind}}) được chia lần lượt cho các hoá đơn, mỗi hoá đơn không quá số còn nợ. Sửa tay được sau đó.',
    spreadNoAmount:
      'Chưa nhập số tiền: số tiền lấy bằng tổng còn nợ của các chứng từ chọn, mỗi hoá đơn trả đủ.',
  },
  unreconcile: {
    eyebrow: 'Gỡ đối trừ',
    title: 'Gỡ đối trừ của {{number}}',
    text: 'Chọn các khoản đã cấn cần gỡ. Khoản gỡ ra trở lại là trả trước, hoá đơn nợ lại.',
    warnTitle: 'Chứng từ gỡ đối trừ không huỷ được',
    warnText:
      'Gỡ xong, muốn nối lại phải đối trừ lại ở “Đối trừ công nợ”. Kiểm kỹ các khoản đã chọn trước khi xác nhận.',
    pickedNone: 'Chưa chọn khoản nào',
    picked: 'Gỡ {{count}} khoản, tổng {{amount}}',
    confirm: 'Gỡ đã chọn',
    empty: 'Không có khoản nào đã đối trừ để gỡ.',
    loadFailed: 'Chưa lấy được các khoản đã đối trừ.',
    failed: 'Chưa gỡ được. Tải lại rồi thử lại.',
    done: 'Đã gỡ đối trừ {{number}}',
    paidBy: 'Đã trả bằng {{number}}',
    types: {
      salesInvoice: 'Hoá đơn bán',
      purchaseInvoice: 'Hoá đơn mua',
      journalEntry: 'Phiếu kế toán',
    },
  },
};

export const reconciliation = {
  title: 'Đối trừ công nợ',
  description:
    'Ghép các khoản trả trước hoặc hoá đơn trả hàng của một đối tượng vào hoá đơn đang còn nợ.',
  partyType: 'Loại đối tượng',
  partyTypes: { customer: 'Khách hàng', supplier: 'Nhà cung cấp' },
  party: 'Đối tượng',
  partyNoun: { customer: 'khách hàng', supplier: 'nhà cung cấp' },
  receivable: 'Tài khoản phải thu',
  payable: 'Tài khoản phải trả',
  account: 'Tài khoản công nợ',
  accountNoun: 'tài khoản',
  from: 'Từ ngày',
  to: 'Đến ngày',
  above: 'Số tiền từ',
  below: 'Số tiền đến',
  filters: {
    costCenter: 'Trung tâm chi phí',
    costCenterNoun: 'trung tâm chi phí',
    anyCostCenter: 'Mọi trung tâm chi phí',
    bankCash: 'Tài khoản tiền',
    bankCashNoun: 'tài khoản tiền',
    anyBankCash: 'Mọi tài khoản tiền',
    invoiceName: 'Số hoá đơn',
    invoiceAbove: 'Hoá đơn: còn nợ từ',
    invoiceBelow: 'Hoá đơn: còn nợ đến',
    invoiceLimit: 'Số hoá đơn tối đa',
    paymentName: 'Số thanh toán',
    paymentAbove: 'Thanh toán: chưa cấn từ',
    paymentBelow: 'Thanh toán: chưa cấn đến',
    paymentLimit: 'Số thanh toán tối đa',
    limitHint: 'Mặc định 50, tối đa 500',
  },
  cut: {
    invoices:
      'Đang hiện {{shown}} trên {{total}} hoá đơn. Lọc hẹp lại hoặc tăng giới hạn.',
    payments:
      'Đang hiện {{shown}} trên {{total}} khoản thanh toán. Lọc hẹp lại hoặc tăng giới hạn.',
    raise: 'Hiện tối đa 500',
  },
  noteDate: 'Ngày giấy báo',
  noteHintSales:
    'Hoá đơn trả hàng này được ghi thành giấy báo có vào ngày này.',
  noteHintPurchase:
    'Hoá đơn trả hàng này được ghi thành giấy báo nợ vào ngày này.',
  fetch: 'Lấy chứng từ',
  needParty: 'Chọn đối tượng và tài khoản công nợ rồi bấm “Lấy chứng từ”.',
  loadFailed: 'Chưa lấy được chứng từ. Thử lại.',
  tabsLabel: 'Các bảng',
  invoices: 'Hoá đơn còn nợ',
  payments: 'Thanh toán chưa đối trừ',
  pairs: 'Dòng ghép',
  all: 'Chọn tất cả',
  advance: 'trả trước',
  emptyInvoices: 'Không có hoá đơn còn nợ của {{party}}.',
  emptyPayments:
    'Không có chứng từ chưa đối trừ của {{party}}. Thử nới khoảng ngày nếu đang lọc.',
  columns: {
    document: 'Chứng từ',
    due: 'Đến hạn',
    date: 'Ngày',
    outstanding: 'Còn nợ',
    unreconciled: 'Chưa cấn',
    invoice: 'Hoá đơn',
    payment: 'Thanh toán',
    allocated: 'Số ghép',
  },
  sources: {
    paymentEntry: 'Chứng từ thanh toán',
    journalEntry: 'Phiếu kế toán',
    salesInvoice: 'Hoá đơn bán trả hàng',
    purchaseInvoice: 'Hoá đơn mua trả hàng',
  },
  selected: {
    invoices: 'Đã chọn: hoá đơn',
    payments: 'thanh toán',
    difference: 'chênh lệch',
  },
  pair: 'Ghép',
  pairFailed: 'Chưa ghép được. Thử lại.',
  pairsHint:
    'Sửa số ghép nếu cần, rồi bấm “Đối trừ”. Số ghép không quá số chưa cấn và số còn nợ.',
  removePair: 'Bỏ dòng ghép',
  apply: 'Đối trừ',
  applyFailed: 'Chưa đối trừ được.',
  done: 'Đã đối trừ {{count}} dòng',
  partialTitle: 'Mới đối trừ được {{count}} dòng, phần còn lại chưa làm',
  partialText:
    '{{reason}} Hai bảng đã được tải lại: kiểm rồi ghép tiếp phần còn lại.',
};
