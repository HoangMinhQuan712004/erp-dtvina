/** B13 words (server part): the dunning, the dunning type, the payment request and the automatic reconciliation; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_DUNNING_INCOME_ACCOUNT:
    'Tài khoản thu nhập phải là tài khoản chi tiết thuộc loại thu nhập.',
  ACCOUNTING_DUNNING_COST_CENTER:
    'Trung tâm chi phí phải là trung tâm chi tiết, không phải nhóm.',
  ACCOUNTING_DUNNING_LANGUAGE_DUPLICATE:
    'Một ngôn ngữ được liệt kê hai lần trong nội dung thư.',
  ACCOUNTING_DUNNING_DEFAULT_LANGUAGE:
    'Chỉ một nội dung thư được là ngôn ngữ mặc định.',
  ACCOUNTING_DUNNING_INVOICE:
    'Hãy chọn hoá đơn bán đã duyệt và không phải hoá đơn trả hàng.',
  ACCOUNTING_DUNNING_INVOICE_MISMATCH: 'Hoá đơn không thuộc khách hàng này.',
  ACCOUNTING_DUNNING_SCHEDULE: 'Dòng lịch thanh toán không thuộc hoá đơn này.',
  ACCOUNTING_DUNNING_SCHEDULE_DUPLICATE:
    'Một dòng lịch thanh toán bị liệt kê hai lần.',
  ACCOUNTING_DUNNING_NOT_OVERDUE: 'Khoản thanh toán này chưa quá hạn.',
  ACCOUNTING_DUNNING_OUTSTANDING: 'Số còn phải thu không lớn hơn 0.',
  ACCOUNTING_DUNNING_CURRENCY: 'Hoá đơn phải cùng tiền tệ với phiếu nhắc nợ.',
  ACCOUNTING_DUNNING_INCOME_ACCOUNT_REQUIRED:
    'Cần tài khoản thu nhập để thu phí hoặc lãi nhắc nợ.',
  ACCOUNTING_DUNNING_NO_OVERDUE:
    'Không có khoản quá hạn nào để đưa vào phiếu nhắc nợ.',
  ACCOUNTING_DUNNING_NOT_UNRESOLVED:
    'Chỉ phiếu nhắc nợ đã duyệt và chưa giải quyết mới được đánh dấu đã giải quyết.',
  ACCOUNTING_DUNNING_DEDUCTION_NOT_APPROVED: 'Phiếu nhắc nợ phải được duyệt.',
  ACCOUNTING_DUNNING_DEDUCTION_RECEIVE_ONLY:
    'Phiếu nhắc nợ chỉ thu được bằng phiếu thu.',
  ACCOUNTING_DUNNING_DEDUCTION_CUSTOMER: 'Phiếu nhắc nợ thuộc khách hàng khác.',
  ACCOUNTING_DUNNING_DEDUCTION_ACCOUNT:
    'Dòng khấu trừ phải dùng tài khoản thu nhập của phiếu nhắc nợ.',
  ACCOUNTING_DUNNING_DEDUCTION_NOT_NEGATIVE:
    'Dòng khấu trừ thu phiếu nhắc nợ phải là số âm.',
  ACCOUNTING_DUNNING_DEDUCTION_SETTLED:
    'Một phiếu nhắc nợ sau đã thay thế phiếu này.',
  ACCOUNTING_PAYREQ_REFERENCE: 'Hãy chọn một hoá đơn tồn tại và chưa huỷ.',
  ACCOUNTING_PAYREQ_REFERENCE_TYPE:
    'Yêu cầu thanh toán chỉ lập cho hoá đơn bán hoặc hoá đơn mua.',
  ACCOUNTING_PAYREQ_PARTY_TYPE: 'Loại đối tác không khớp hoá đơn.',
  ACCOUNTING_PAYREQ_PARTY: 'Đây không phải đối tác của hoá đơn.',
  ACCOUNTING_PAYREQ_BANK_ACCOUNT: 'Tài khoản ngân hàng không có hoặc đã tắt.',
  ACCOUNTING_PAYREQ_BANK_ACCOUNT_PARTY:
    'Tài khoản ngân hàng không thuộc đối tác của yêu cầu.',
  ACCOUNTING_PAYREQ_REFERENCE_TOTAL:
    'Tổng cộng phải bằng tổng các dòng lịch thanh toán.',
  ACCOUNTING_PAYREQ_SCHEDULE_DUPLICATE:
    'Một dòng lịch thanh toán được chọn hai lần.',
  ACCOUNTING_PAYREQ_SCHEDULE_OF_OTHER:
    'Dòng lịch thanh toán không thuộc hoá đơn này.',
  ACCOUNTING_PAYREQ_AMOUNT_ZERO: 'Tổng cộng không được bằng 0.',
  ACCOUNTING_PAYREQ_ENTRY_CREATED:
    'Hoá đơn không còn nợ: đã có chứng từ thanh toán.',
  ACCOUNTING_PAYREQ_AMOUNT_TOO_HIGH:
    'Các yêu cầu thanh toán cộng lại không được vượt số hoá đơn còn nợ.',
  ACCOUNTING_PAYREQ_SCHEDULE_AFTER_ENTRY:
    'Không lập yêu cầu theo lịch thanh toán vì hoá đơn đã có chứng từ thanh toán.',
  ACCOUNTING_PAYREQ_SCHEDULE_REQUESTED:
    'Một dòng lịch thanh toán đã được yêu cầu trong yêu cầu thanh toán khác.',
  ACCOUNTING_PAYREQ_ALREADY_REQUESTED:
    'Đã có yêu cầu thanh toán cho toàn bộ số tiền.',
  ACCOUNTING_PAYREQ_ENTRY_EXISTS: 'Đã có chứng từ thanh toán cho yêu cầu này.',
  ACCOUNTING_PAYREQ_NOT_APPROVED: 'Hãy duyệt yêu cầu thanh toán trước.',
  ACCOUNTING_PAYREQ_NOTHING_TO_PAY: 'Yêu cầu thanh toán không còn gì để trả.',
  ACCOUNTING_PAYREQ_UNKNOWN: 'Yêu cầu thanh toán không tồn tại.',
  ACCOUNTING_PAYREQ_ALLOCATION_TOO_HIGH:
    'Số phân bổ lớn hơn số yêu cầu thanh toán còn phải trả.',
  ACCOUNTING_PAYREQ_OUTSTANDING_NEGATIVE:
    'Số phân bổ lớn hơn số còn lại của yêu cầu thanh toán.',
  ACCOUNTING_SETTINGS_RECON_TRIGGER:
    'Số phút giữa hai lần chạy đối trừ tự động là số nguyên từ 1 đến 59.',
  ACCOUNTING_SETTINGS_RECON_QUEUE:
    'Cỡ hàng chờ đối trừ là số nguyên từ 5 đến 100.',
  ACCOUNTING_AUTORECON_PARTY: 'Đối tượng không tồn tại.',
  ACCOUNTING_AUTORECON_ACCOUNT:
    'Tài khoản phải là tài khoản phải thu đang dùng cho khách hàng, hoặc phải trả cho nhà cung cấp.',
  ACCOUNTING_AUTORECON_BANK_ACCOUNT:
    'Tài khoản tiền phải là tài khoản chi tiết ngân hàng hoặc tiền mặt đang dùng.',
  ACCOUNTING_AUTORECON_DATES: 'Ngày kết thúc không được trước ngày bắt đầu.',
  ACCOUNTING_AUTORECON_DISABLED:
    'Đối trừ tự động đang tắt. Hãy bật trong Cài đặt kế toán.',
  ACCOUNTING_AUTORECON_NOT_APPROVED: 'Hãy duyệt tiến trình trước khi chạy.',
  ACCOUNTING_AUTORECON_NOT_STARTABLE:
    'Chỉ tiến trình đang chờ hoặc đã tạm dừng mới chạy được.',
  ACCOUNTING_AUTORECON_NOT_PAUSABLE:
    'Chỉ tiến trình đang chờ hoặc đang chạy mới tạm dừng được.',
  ACCOUNTING_AUTORECON_RUNNING:
    'Tiến trình đang chạy: hãy tạm dừng trước khi huỷ.',
  ACCOUNTING_AUTORECON_FILTER_RUNNING:
    'Đang có tiến trình đối trừ tự động cho cùng đối tượng và tài khoản. Chưa đối trừ tay được.',
};

export const catalogTypes = {
  dunningType: 'Loại nhắc nợ',
};

export const dunningType = {
  fields: {
    dunningFee: 'Phí nhắc nợ',
    rateOfInterest: 'Lãi suất (% một năm)',
    isDefault: 'Mặc định',
    incomeAccount: 'Tài khoản thu nhập',
    costCenter: 'Trung tâm chi phí',
    language: 'Ngôn ngữ',
    isDefaultLanguage: 'Ngôn ngữ mặc định',
    bodyText: 'Nội dung thư',
    closingText: 'Lời kết thư',
  },
  lines: {
    dunningLetterText: 'Nội dung thư theo ngôn ngữ',
  },
};

export const dunning = {
  title: 'Phiếu nhắc nợ',
  lines: {
    overduePayments: 'Các khoản quá hạn',
  },
  fields: {
    customerName: 'Tên khách hàng',
    postingDate: 'Ngày lập',
    dunningType: 'Loại nhắc nợ',
    dunningFee: 'Phí nhắc nợ',
    language: 'Ngôn ngữ',
    letterHead: 'Đầu thư',
    bodyText: 'Nội dung thư',
    closingText: 'Lời kết thư',
    postingTime: 'Giờ lập',
    rateOfInterest: 'Lãi suất (% một năm)',
    addressDisplay: 'Địa chỉ',
    contactDisplay: 'Liên hệ',
    contactMobile: 'Di động',
    companyAddressDisplay: 'Địa chỉ công ty',
    contactEmail: 'Email',
    customer: 'Khách hàng',
    grandTotal: 'Tổng cộng',
    dunningStatus: 'Tình trạng',
    supersededBy: 'Được thay bởi',
    incomeAccount: 'Tài khoản thu nhập',
    totalInterest: 'Tổng lãi',
    totalOutstanding: 'Tổng còn phải thu',
    customerAddress: 'Địa chỉ khách hàng',
    contactPerson: 'Người liên hệ',
    dunningAmount: 'Lãi và phí',
    costCenter: 'Trung tâm chi phí',
    companyAddress: 'Địa chỉ công ty',
    currency: 'Tiền tệ',
    conversionRate: 'Tỷ giá',
    baseDunningAmount: 'Lãi và phí (tiền công ty)',
    paymentTerm: 'Điều khoản thanh toán',
    description: 'Diễn giải',
    dueDate: 'Ngày đến hạn',
    modeOfPayment: 'Phương thức thanh toán',
    invoicePortion: 'Phần của hoá đơn (%)',
    paymentAmount: 'Số tiền đợt này',
    outstanding: 'Còn phải thu',
    paidAmount: 'Đã thu',
    discountedAmount: 'Số được giảm',
    salesInvoice: 'Hoá đơn bán',
    paymentSchedule: 'Dòng lịch thanh toán',
    overdueDays: 'Số ngày quá hạn',
    dunningLevel: 'Lần nhắc',
    interest: 'Lãi',
  },
  options: {
    dunningStatus: {
      draft: 'Nháp',
      unresolved: 'Chưa giải quyết',
      resolved: 'Đã giải quyết',
      cancelled: 'Đã huỷ',
    },
  },
};

export const paymentRequest = {
  title: 'Yêu cầu thanh toán',
  lines: {
    paymentReference: 'Các đợt theo lịch thanh toán',
  },
  fields: {
    paymentRequestType: 'Loại',
    transactionDate: 'Ngày',
    modeOfPayment: 'Phương thức thanh toán',
    partyType: 'Loại đối tác',
    party: 'Đối tác',
    referenceDoctype: 'Loại chứng từ gốc',
    referenceName: 'Chứng từ gốc',
    grandTotal: 'Tổng cộng',
    isASubscription: 'Là thuê bao',
    currency: 'Tiền tệ',
    bankAccount: 'Tài khoản ngân hàng',
    bank: 'Ngân hàng',
    bankAccountNo: 'Số tài khoản',
    account: 'Tài khoản',
    iban: 'IBAN',
    branchCode: 'Mã chi nhánh',
    swiftNumber: 'Mã SWIFT',
    costCenter: 'Trung tâm chi phí',
    project: 'Dự án',
    printFormat: 'Mẫu in',
    emailTo: 'Gửi email tới',
    subject: 'Tiêu đề',
    paymentRequestStatus: 'Tình trạng',
    message: 'Nội dung',
    muteEmail: 'Không gửi email',
    paymentOrder: 'Lệnh thanh toán',
    failedReason: 'Lý do thất bại',
    outstandingAmount: 'Còn phải trả',
    partyAccountCurrency: 'Tiền tệ tài khoản đối tác',
    partyName: 'Tên đối tác',
    phoneNumber: 'Số điện thoại',
    paymentTerm: 'Điều khoản thanh toán',
    description: 'Diễn giải',
    dueDate: 'Ngày đến hạn',
    amount: 'Số tiền',
    paymentSchedule: 'Dòng lịch thanh toán',
  },
  options: {
    paymentRequestType: {
      inward: 'Thu (ta nhận tiền)',
      outward: 'Chi (ta trả tiền)',
    },
    partyType: {
      customer: 'Khách hàng',
      supplier: 'Nhà cung cấp',
    },
    referenceDoctype: {
      salesInvoice: 'Hoá đơn bán',
      purchaseInvoice: 'Hoá đơn mua',
    },
    paymentRequestStatus: {
      draft: 'Nháp',
      requested: 'Đã yêu cầu',
      initiated: 'Đã khởi tạo',
      partiallyPaid: 'Đã trả một phần',
      paymentOrdered: 'Đã ra lệnh thanh toán',
      paid: 'Đã thanh toán',
      failed: 'Thất bại',
      cancelled: 'Đã huỷ',
    },
  },
};

export const processPaymentReconciliation = {
  title: 'Đối trừ tự động',
  fields: {
    reconciliationStatus: 'Tình trạng',
    partyType: 'Loại đối tượng',
    party: 'Đối tượng',
    receivablePayableAccount: 'Tài khoản phải thu / phải trả',
    fromInvoiceDate: 'Hoá đơn từ ngày',
    toInvoiceDate: 'Hoá đơn đến ngày',
    fromPaymentDate: 'Thanh toán từ ngày',
    toPaymentDate: 'Thanh toán đến ngày',
    costCenter: 'Trung tâm chi phí',
    bankCashAccount: 'Tài khoản tiền',
    errorLog: 'Nhật ký lỗi',
    defaultAdvanceAccount: 'Tài khoản ứng trước mặc định',
  },
  options: {
    reconciliationStatus: {
      draft: 'Nháp',
      queued: 'Đang chờ',
      running: 'Đang chạy',
      paused: 'Tạm dừng',
      completed: 'Hoàn tất',
      partiallyReconciled: 'Đối trừ một phần',
      failed: 'Thất bại',
      cancelled: 'Đã huỷ',
    },
    partyType: {
      customer: 'Khách hàng',
      supplier: 'Nhà cung cấp',
    },
  },
};

export const paymentEntryFields = {
  dunning: 'Phiếu nhắc nợ',
  paymentRequest: 'Yêu cầu thanh toán',
  paymentRequestOutstanding: 'Còn phải trả của yêu cầu',
};
