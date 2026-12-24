/** Lời Việt của màn hoá đơn bán và hoá đơn mua (docs/design/accounting-ui.md mục 5). */
import { doc } from './doc-vi-VN.js';

export const messages = {
  doc,
  sales: {
    title: 'Hoá đơn bán hàng',
    description: 'Lập, duyệt (ghi sổ) và theo dõi tiền khách còn nợ.',
    new: 'Lập hoá đơn bán',
    newTitle: {
      regular: 'Hoá đơn bán mới',
      return: 'Trả hàng bán mới',
    },
    partyColumn: 'Khách hàng',
    searchPlaceholder: 'Số HĐ, khách hàng',
    emptyTitle: 'Chưa có hoá đơn bán nào',
    emptyText:
      'Lập hoá đơn bán đầu tiên: chọn khách hàng, thêm dòng hàng, lưu nháp rồi duyệt để ghi sổ.',
    save: 'Lưu hoá đơn',
    created: 'Đã lập hoá đơn {{number}}',
    createFailed: 'Không lưu được hoá đơn. Thử lại.',
    saveFirstFailed:
      'Chưa lưu được các thay đổi nên chưa duyệt. Sửa chỗ báo lỗi rồi thử lại.',
    itemsHint:
      'Hàng hoặc dịch vụ bán. Chọn mặt hàng thì đơn vị, đơn giá và tài khoản doanh thu tự điền.',
    paymentHint:
      'Khách trả khi nào và bao nhiêu. Chọn mẫu điều khoản thì lịch trả tự chia; có thể sửa tay từng đợt.',
    advancesHint:
      'Tiền khách đã trả trước cho hoá đơn này. Cấn vào đây thì số còn nợ giảm tương ứng.',
  },
  purchase: {
    title: 'Hoá đơn mua hàng',
    description:
      'Nhập hoá đơn của nhà cung cấp, duyệt (ghi sổ) và theo dõi tiền còn phải trả.',
    new: 'Lập hoá đơn',
    newTitle: {
      regular: 'Hoá đơn mua mới',
      return: 'Trả hàng mua mới',
    },
    partyColumn: 'Nhà cung cấp',
    searchPlaceholder: 'Số HĐ, nhà cung cấp',
    emptyTitle: 'Chưa có hoá đơn mua nào',
    emptyText:
      'Nhập hoá đơn mua đầu tiên: chọn nhà cung cấp, thêm dòng hàng, lưu nháp rồi duyệt để ghi sổ.',
    emptyTextNoBooks:
      'Nhập hoá đơn mua đầu tiên: chọn nhà cung cấp, thêm dòng hàng, lưu nháp rồi duyệt.',
    save: 'Lưu hoá đơn',
    created: 'Đã nhập hoá đơn {{number}}',
    createFailed: 'Không lưu được hoá đơn. Thử lại.',
    saveFirstFailed:
      'Chưa lưu được các thay đổi nên chưa duyệt. Sửa chỗ báo lỗi rồi thử lại.',
    itemsHint:
      'Hàng hoặc dịch vụ mua. Chọn mặt hàng thì đơn vị, giá và tài khoản chi phí tự điền.',
    paymentHint:
      'Mình trả nhà cung cấp khi nào và bao nhiêu. Đã trả ngay thì không có lịch trả.',
    advancesHint:
      'Tiền mình đã trả trước cho nhà cung cấp. Cấn vào đây thì số còn phải trả giảm tương ứng.',
  },
  // The sale's own words (a customer pays us, a supplier is paid): the same keys as below, read first by a sales invoice.
  sale: {
    advancesTitle: 'Tiền khách trả trước',
    takeAdvances: 'Lấy tiền khách trả trước',
    takeAdvancesSaveFirst:
      'Lưu nháp hoá đơn trước, rồi mới lấy được tiền khách trả trước.',
    paymentStatus: {
      unpaid: 'Chưa thu',
      partlyPaid: 'Thu một phần',
      paid: 'Đã thu',
      return: 'Hoá đơn trả',
      creditNoteIssued: 'Khách trả hàng, hết nợ',
      debitNoteIssued: 'Đã có phiếu tăng',
    },
    recordPayment: 'Thu tiền',
    paidTitle: 'Đã thu',
    tabs: {
      payments: 'Thu tiền',
      unpaid: 'Chưa thu',
      unpaidTitle: 'Chưa thu, thu một phần và quá hạn',
      paid: 'Đã thu',
    },
    totals: { settled: 'Đã thu', paid: 'Đã thu ngay' },
  },
  paymentStatus: {
    unpaid: 'Chưa trả',
    partlyPaid: 'Trả một phần',
    paid: 'Đã trả',
    return: 'Trả hàng',
    creditNoteIssued: 'Đã có phiếu giảm',
    debitNoteIssued: 'Có trả hàng, hết nợ',
  },
  overdue: 'Quá hạn',
  holdMark: 'Tạm giữ',
  recordPayment: 'Ghi nhận thanh toán',
  refund: 'Hoàn tiền',
  noCreate: 'Bạn chưa có quyền lập hoá đơn. Nhờ quản trị viên cấp quyền.',
  owedOn: 'Còn nợ {{amount}}, hạn {{date}}',
  returnAgainst: 'Trả hàng cho hoá đơn',
  debitAgainst: 'Điều chỉnh tăng cho hoá đơn',
  partyTaxId: 'MST {{taxId}}',
  tabs: {
    items: 'Dòng hàng',
    payments: 'Thanh toán',
    details: 'Chi tiết',
    all: 'Tất cả',
    draft: 'Nháp',
    unpaid: 'Chưa trả',
    unpaidTitle: 'Chưa trả, trả một phần và quá hạn',
    overdue: 'Quá hạn',
    paid: 'Đã trả',
    onHold: 'Đang tạm giữ',
  },
  suggest: {
    thisMonth: 'Hạch toán trong tháng này',
    thisMonthPlain: 'Hoá đơn trong tháng này',
    owedFrom: 'Còn nợ từ 10.000.000 ₫',
  },
  columns: {
    unit: 'Đơn vị',
    schedulePaid: 'Đã trả (VND)',
    taxRate: 'Thuế suất',
    postingDate: 'Ngày hạch toán',
    // Without Kế toán the invoice's day is just its date.
    postingDatePlain: 'Ngày hoá đơn',
    dueDate: 'Hạn thanh toán',
    billNo: 'Số hoá đơn NCC',
    grandTotal: 'Tổng thanh toán',
    outstandingAmount: 'Còn nợ',
    rate: 'Đơn giá (VND)',
    discountPercentage: 'Chiết khấu',
    amount: 'Thành tiền (VND)',
    portion: 'Tỷ lệ',
    scheduleAmount: 'Số tiền (VND)',
    outstanding: 'Còn lại (VND)',
    advanceVoucher: 'Chứng từ trả trước',
    advanceAmount: 'Tiền trả trước (VND)',
    allocatedAmount: 'Cấn vào hoá đơn (VND)',
    taxAmount: 'Tiền thuế (VND)',
  },
  viewTotal: 'Tổng',
  itemsTitle: 'Dòng hàng',
  discountTitle: 'Giảm giá cả hoá đơn',
  discountHint:
    'Giảm thêm trên toàn hoá đơn, sau khi đã cộng các dòng. Để trống nếu không có.',
  taxesTitle: 'Thuế và phí',
  taxesHint:
    'Chọn mẫu thuế thì các dòng thuế tự điền; sửa hay thêm dòng nếu cần.',
  itemWiseTitle: 'Thuế theo từng dòng hàng',
  itemWiseHint:
    'Chỉ đọc: phần thuế rơi vào từng dòng hàng khi mặt hàng có mẫu thuế riêng.',
  writeOffTitle: 'Xoá số lẻ',
  writeOffHint:
    'Bỏ qua một khoản nhỏ còn lại thay vì để nợ treo; tiền này ghi vào tài khoản xoá số lẻ.',
  paymentTitle: 'Thanh toán',
  paidTitle: 'Đã thanh toán',
  allowPickHint: 'Chọn {{name}}',
  allowPickShort: 'Chọn từ danh sách',
  allowDateHint: 'Chọn ngày',
  allowTypeHint: 'Gõ nội dung',
  allowSwitchHint: 'Bật {{name}}',
  lockedApproved: 'đã duyệt',
  overdueDays: 'quá {{count}} ngày',
  scheduleTitle: 'Lịch thanh toán',
  groupMoney: 'Tiền',
  groupPaid: 'Thanh toán',
  groupOther: 'Khác',
  groupContact: 'Liên hệ',
  groupTerms: 'Điều khoản',
  advancesTitle: 'Tiền trả trước',
  accountingTitle: 'Kế toán',
  accountingHint:
    'Tài khoản công nợ và trung tâm chi phí. Thường để nguyên giá trị tự điền.',
  moreTitle: 'Thông tin thêm',
  moreHint:
    'Số đơn đặt hàng, bảng giá, vùng và các thông tin chụp lại từ khách hàng hoặc nhà cung cấp.',
  noScheduleReturn: 'Hoá đơn trả hàng không có lịch thanh toán.',
  noSchedulePaid: 'Hoá đơn đã trả ngay nên không có lịch thanh toán.',
  takeAdvances: 'Lấy tiền trả trước',
  takeAdvancesHint:
    'Lấy các khoản đã thu hoặc đã chi trước của cùng đối tác, cũ nhất trước, tới khi đủ số phải trả.',
  takeAdvancesSaveFirst:
    'Lưu nháp hoá đơn trước, rồi mới lấy được tiền trả trước.',
  advanceNote: {
    none: 'Đối tác này chưa có khoản trả trước nào còn dư.',
    allTaken: 'Mọi khoản trả trước còn dư đã nằm trong bảng.',
    failed: 'Không đọc được các khoản trả trước. Thử lại.',
  },
  notice: {
    templateDropped:
      'Đã bỏ mẫu điều khoản vì ngày đến hạn được sửa tay; lịch trả giờ chỉ có một đợt.',
  },
  against: {
    return:
      'Trả hàng từ hoá đơn {{number}}. Số lượng đã để âm; sửa lại những dòng chỉ trả một phần.',
  },
  totals: {
    total: 'Tổng tiền hàng',
    discount: 'Chiết khấu thêm',
    netTotal: 'Tổng sau chiết khấu',
    taxes: 'Thuế và phí',
    taxesNet: 'Thuế và phí (cộng trừ)',
    rounding: 'Chênh lệch làm tròn',
    grandTotal: 'Tổng thanh toán',
    advance: 'Đã cấn trả trước',
    writeOff: 'Xoá số lẻ',
    paid: 'Đã trả ngay',
    waiting: 'Chờ điều chỉnh',
    settled: 'Đã thanh toán',
    outstanding: 'Còn nợ',
  },
  errors: {
    many: '{{count}} chỗ cần sửa',
    next: 'Tới chỗ tiếp theo',
  },
  calcRefusal: {
    default: 'Chưa tính được các số: kiểm tra lại dòng hàng, thuế và lịch trả.',
    ADVANCE_EXCEEDS_TOTAL: 'Tiền trả trước đã cấn vượt tổng thanh toán.',
    DISCOUNT_EXCEEDS_TOTAL: 'Chiết khấu lớn hơn tổng tiền hàng.',
    CONVERSION_RATE_REQUIRED: 'Thiếu tỷ giá quy đổi.',
    INCLUSIVE_TAX_ACTUAL:
      'Dòng thuế {{row}}: loại “Thực tế” không thể là thuế đã nằm trong giá.',
    INCLUSIVE_TAX_PREVIOUS_ROW:
      'Dòng thuế {{row}}: thuế đã nằm trong giá không dựa trên dòng trước được.',
    INCLUSIVE_TAX_VALUATION:
      'Dòng thuế {{row}}: thuế đã nằm trong giá không dùng cho loại “Định giá”.',
    ITEM_WISE_TAX_MISMATCH:
      'Thuế theo từng dòng hàng không khớp tổng thuế. Kiểm tra mẫu thuế riêng của mặt hàng.',
    TAX_ROW_REFERENCE_FIRST_ROW:
      'Dòng thuế {{row}}: dòng đầu không dựa trên dòng nào.',
    TAX_ROW_REFERENCE_FORWARD:
      'Dòng thuế {{row}}: chỉ dựa được vào dòng đứng trước.',
    TAX_ROW_REFERENCE_MISSING: 'Dòng thuế {{row}}: chọn dòng mà nó dựa vào.',
    TAX_ROW_REFERENCE_NOT_ALLOWED:
      'Dòng thuế {{row}}: loại này không dựa vào dòng khác.',
    PAYMENT_SCHEDULE_TOTAL:
      'Tổng các đợt trong lịch trả phải bằng tổng thanh toán.',
    PAYMENT_SCHEDULE_DUPLICATE_DUE_DATE:
      'Hai đợt trong lịch trả trùng ngày đến hạn.',
    PAYMENT_SCHEDULE_DISCOUNT_DATE:
      'Đợt {{row}}: hạn hưởng chiết khấu phải trước ngày đến hạn.',
    PAYMENT_TERMS_PORTION_TOTAL: 'Các điều khoản của mẫu phải cộng đủ 100 %.',
  },
  credit: {
    title: 'Hạn mức công nợ',
    refusedTitle: 'Không duyệt được vì công nợ',
    ACCOUNTING_CREDIT_LIMIT_EXCEEDED_manager:
      'Khách sẽ nợ {{outstanding}}, vượt hạn mức {{limit}} một khoản {{excess}}. Cần người có mức Quản lý ở Bán hàng xác nhận, hoặc nâng hạn mức.',
    ACCOUNTING_CREDIT_LIMIT_EXCEEDED:
      'Khách sẽ nợ {{outstanding}}, vượt hạn mức {{limit}} một khoản {{excess}}. Nhờ người kiểm soát công nợ duyệt, hoặc nâng hạn mức.',
    ACCOUNTING_OVERDUE_LIMIT_EXCEEDED:
      'Khách đang có hoá đơn quá hạn vượt mức cho phép. Thu các khoản đó trước, hoặc nhờ người có quyền duyệt.',
  },
  hold: {
    eyebrow: 'Giữ thanh toán',
    title: 'Giữ thanh toán {{number}}?',
    text: 'Hoá đơn sẽ không được chọn khi trả tiền cho nhà cung cấp, tới ngày bỏ giữ bên dưới (hoặc tới khi có người bỏ giữ).',
    action: 'Giữ lại',
    releaseDate: 'Bỏ giữ vào ngày',
    releaseDateHint:
      'Để trống để giữ tới khi có người bỏ giữ. Ngày phải sau hôm nay.',
    comment: 'Lý do',
    releaseTitle: 'Bỏ giữ {{number}}?',
    releaseText: 'Hoá đơn lại được chọn khi trả tiền cho nhà cung cấp.',
    release: 'Bỏ giữ',
    heldUntil: 'Đang giữ thanh toán tới ngày {{date}}',
    heldOpen: 'Đang giữ thanh toán, tới khi có người bỏ giữ',
    done: 'Đã giữ thanh toán hoá đơn.',
    released: 'Đã bỏ giữ hoá đơn.',
    failed: 'Không đổi được trạng thái giữ. Thử lại.',
    changeTitle: 'Đặt ngày thả mới cho {{number}}',
    changeText: 'Hoá đơn vẫn được giữ tới ngày mới.',
    changeAction: 'Lưu',
    changed: 'Đã đổi ngày thả.',
  },
  menu: {
    return: 'Trả hàng',
    hold: 'Giữ thanh toán',
    release: 'Bỏ giữ thanh toán',
    changeRelease: 'Đổi ngày thả',
  },
  shown: {
    addressDisplay: 'Địa chỉ',
    contactDisplay: 'Người liên hệ',
    contactMobile: 'Điện thoại liên hệ',
    contactEmail: 'Email liên hệ',
    companyAddressDisplay: 'Địa chỉ công ty',
    billingAddressDisplay: 'Địa chỉ thanh toán',
    companyTaxId: 'MST công ty',
  },
  itemsEditor: {
    add: 'Thêm dòng hàng',
    emptyTitle: 'Chưa có dòng hàng',
    emptyText: 'Thêm mặt hàng hoặc dịch vụ để tính tiền.',
  },
  taxesEditor: {
    add: 'Thêm dòng thuế',
    emptyTitle: 'Chưa có dòng thuế',
    emptyText: 'Chọn mẫu thuế ở trên, hoặc thêm từng dòng.',
  },
  scheduleEditor: {
    add: 'Thêm đợt thanh toán',
    emptyTitle: 'Chưa có lịch thanh toán',
    emptyText: 'Chọn mẫu điều khoản, hoặc nhập ngày đến hạn ở đầu hoá đơn.',
  },
  advancesEditor: {
    emptyTitle: 'Chưa cấn khoản trả trước nào',
    emptyText: 'Bấm “Lấy tiền trả trước” để chọn các khoản còn dư của đối tác.',
  },
  itemWiseEditor: {
    emptyTitle: 'Không có thuế theo dòng',
    emptyText: 'Mặt hàng chưa có mẫu thuế riêng.',
  },
};
