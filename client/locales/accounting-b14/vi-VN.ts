/** B14 words (server part): the letters, journal entry template, auto repeat and subscription; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_MAIL_NOT_CONFIGURED: 'Chưa cấu hình kênh email cho thông báo.',
  ACCOUNTING_MAIL_SWITCHED_OFF: 'Email của thông báo này đang tắt trong Cài đặt hệ thống › Thông báo.',
  ACCOUNTING_MAIL_RECIPIENT: 'Hãy nhập ít nhất một địa chỉ email hợp lệ.',
  ACCOUNTING_DUNNING_MAIL_STATE: 'Hãy duyệt phiếu nhắc nợ trước khi gửi.',
  ACCOUNTING_PAYREQ_MAIL_STATE: 'Không gửi được liên kết thanh toán: yêu cầu phải đã duyệt, loại thu, và chưa khởi tạo hay đã thanh toán.',
  ACCOUNTING_JET_PARTY_TYPE: 'Loại đối tác chỉ dùng cho tài khoản phải thu hoặc phải trả.',
  ACCOUNTING_JET_PARTY: 'Hãy chọn loại đối tác trước khi chọn đối tác.',
  ACCOUNTING_AR_DOCTYPE: 'Loại chứng từ này không lặp lại được.',
  ACCOUNTING_AR_REFERENCE: 'Hãy chọn một chứng từ có thật.',
  ACCOUNTING_AR_ALREADY_REPEATING: 'Chứng từ này đã được một lặp lại tự động khác sử dụng.',
  ACCOUNTING_AR_END_BEFORE_START: 'Ngày kết thúc không được trước ngày bắt đầu.',
  ACCOUNTING_AR_END_TODAY: 'Ngày kết thúc không được là hôm nay.',
  ACCOUNTING_AR_END_START_SAME: 'Ngày kết thúc không được trùng ngày bắt đầu.',
  ACCOUNTING_AR_RECIPIENTS_MISSING: 'Hãy nhập người nhận để thông báo qua email.',
  ACCOUNTING_AR_RECIPIENT_INVALID: 'Một người nhận không phải địa chỉ email.',
  ACCOUNTING_AR_DAY_REPEATED: 'Một ngày trong tuần bị liệt kê hai lần.',
  ACCOUNTING_AR_NEXT_AFTER_END: 'Ngày chạy kế tiếp nằm sau ngày kết thúc.',
  ACCOUNTING_AR_REPEAT_DAY: 'Ngày trong tháng phải từ 1 đến 31.',
  ACCOUNTING_SUBPLAN_INTERVAL_COUNT: 'Số kỳ thanh toán phải từ 1 trở lên.',
  ACCOUNTING_SUBPLAN_PRICE: 'Giá của gói không được âm, và gói theo bảng giá phải có bảng giá.',
  ACCOUNTING_SUB_PARTY: 'Đối tác phải là khách hàng hoặc nhà cung cấp có thật.',
  ACCOUNTING_SUB_PLANS: 'Hãy thêm ít nhất một gói.',
  ACCOUNTING_SUB_PLAN_REPEATED: 'Một gói bị liệt kê hai lần.',
  ACCOUNTING_SUB_BILLING_CYCLE: 'Mọi gói phải có cùng chu kỳ và số kỳ thanh toán.',
  ACCOUNTING_SUB_TRIAL_ORDER: 'Ngày hết dùng thử không được trước ngày bắt đầu dùng thử.',
  ACCOUNTING_SUB_TRIAL_END_REQUIRED: 'Hãy nhập ngày hết dùng thử khi đã có ngày bắt đầu dùng thử.',
  ACCOUNTING_SUB_TRIAL_AFTER_START: 'Dùng thử không được bắt đầu sau ngày bắt đầu đăng ký.',
  ACCOUNTING_SUB_END_DATE: 'Ngày kết thúc phải sau kỳ thanh toán đầu tiên.',
  ACCOUNTING_SUB_CALENDAR_END: 'Theo tháng dương lịch thì phải có ngày kết thúc.',
  ACCOUNTING_SUB_CALENDAR_MONTH: 'Theo tháng dương lịch thì chu kỳ phải là tháng.',
  ACCOUNTING_SUB_CURRENCY: 'Tiền tệ thanh toán của đối tác phải trùng tiền tệ của các gói.',
  ACCOUNTING_SUB_DAYS: 'Số ngày trước kỳ không được âm.',
  ACCOUNTING_SUB_LOCKED: 'Đăng ký đã có hoá đơn thì không đổi được gói hay ngày bắt đầu.',
  ACCOUNTING_SUB_ALREADY_CANCELLED: 'Đăng ký đã được huỷ.',
  ACCOUNTING_SUB_NOT_CANCELLED: 'Chỉ đăng ký đã huỷ mới khởi động lại được.',
  ACCOUNTING_SUB_BUSY: 'Đăng ký đang được xử lý. Hãy thử lại sau ít phút.',
  ACCOUNTING_SUB_FUTURE: 'Kỳ kế tiếp chưa bắt đầu.',
};

export const notices = {
  category: 'Kế toán',
  contributor: 'Kế toán',
  languagePolicy: 'Viết bằng ngôn ngữ mặc định của ứng dụng cho mọi người nhận.',
  dunningLetter: {
    name: 'Thư nhắc nợ',
    trigger: 'Có người gửi thư nhắc nợ đã duyệt cho khách hàng',
    recipients: 'Các địa chỉ nhập ở hộp gửi (mặc định là email liên hệ của phiếu nhắc nợ)',
    rule: 'Chỉ gửi email. Gồm nội dung thư của loại nhắc nợ, các khoản quá hạn và tổng tiền; không gửi gì cho tới khi có người bấm gửi.',
    title: '{{type}} {{number}}',
    body: 'Kính gửi {{customerName}},\n\n{{bodyText}}\n\nCác khoản quá hạn (hoá đơn | cấp | hạn thanh toán | số ngày | còn nợ | lãi):\n{{overduePayments}}\n\nTổng còn nợ: {{totalOutstanding}}\nPhí nhắc nợ: {{dunningFee}}\nLãi: {{totalInterest}}\nTổng cộng: {{grandTotal}}\n\n{{closingText}}',
  },
  paymentRequest: {
    name: 'Email yêu cầu thanh toán',
    trigger: 'Có người gửi (hoặc gửi lại) yêu cầu thanh toán đã duyệt',
    recipients: 'Email ghi trên yêu cầu thanh toán',
    rule: 'Chỉ gửi email. Tiêu đề và nội dung của yêu cầu thanh toán; không gửi gì cho tới khi có người bấm gửi.',
    title: '{{subject}}',
    body: '{{message}}',
    defaultSubject: 'Yêu cầu thanh toán {{invoiceNumber}}',
    defaultMessage:
      'Kính gửi {{partyName}}, đề nghị quý khách thanh toán {{amount}} {{currency}} cho {{invoiceNumber}}.',
  },
  autoRepeatCreated: {
    name: 'Lặp lại tự động đã tạo chứng từ',
    trigger: 'Một lặp lại tự động có bật email vừa tạo chứng từ kế tiếp',
    recipients: 'Những người nhận ghi trên lặp lại tự động',
    rule: 'Chỉ gửi email, và chỉ khi lặp lại tự động bật thông báo qua email.',
    title: '{{doctype}} mới: {{number}}',
    body: '{{message}}\n\n{{doctype}} {{number}} được tạo bởi lặp lại tự động {{autoRepeat}}.',
  },
  autoRepeatFailed: {
    name: 'Lặp lại tự động bị lỗi',
    trigger: 'Một lặp lại tự động không tạo được chứng từ và đã bị tắt',
    recipients: 'Người đã tạo lặp lại tự động',
    rule: 'Hộp thư, và email nếu người đó có địa chỉ. Lặp lại tự động bị tắt cho tới khi có người sửa.',
    title: 'Lặp lại tự động {{autoRepeat}} bị lỗi',
    body: '{{doctype}} {{reference}} không lặp lại được và lặp lại tự động đã bị tắt: {{error}}',
  },
  variables: {
    type: 'Loại thư nhắc nợ',
    number: 'Số chứng từ',
    postingDate: 'Ngày ghi sổ',
    customerName: 'Tên khách hàng',
    addressDisplay: 'Địa chỉ khách hàng',
    bodyText: 'Phần mở đầu của thư',
    closingText: 'Phần kết của thư',
    overduePayments: 'Các khoản quá hạn, mỗi khoản một dòng',
    totalOutstanding: 'Tổng còn nợ',
    dunningFee: 'Phí nhắc nợ',
    totalInterest: 'Tổng lãi',
    grandTotal: 'Tổng cộng',
    subject: 'Tiêu đề',
    invoiceType: 'Loại hoá đơn',
    invoiceNumber: 'Số hoá đơn',
    partyName: 'Tên đối tác',
    message: 'Nội dung',
    doctype: 'Loại chứng từ',
    autoRepeat: 'Lặp lại tự động',
    reference: 'Chứng từ gốc',
    error: 'Lý do thất bại',
  },
};

/** The catalog type names of the B14 screens (`catalogs.types`). */
export const catalogTypes = {
  journalEntryTemplate: 'Mẫu bút toán',
  autoRepeat: 'Lặp lại tự động',
  subscriptionPlan: 'Gói thuê bao',
  subscription: 'Thuê bao',
};

export const paymentEntryFields = {
  autoRepeat: 'Lặp lại tự động',
};

export const paymentRequestLines = {
  subscriptionPlans: 'Gói thuê bao',
};

export const invoiceFields = {
  subscription: 'Thuê bao',
  fromDate: 'Kỳ thanh toán từ',
  toDate: 'Kỳ thanh toán đến',
};

export const journalEntryFields = {
  fromTemplate: 'Từ mẫu',
  autoRepeat: 'Lặp lại tự động',
};

export const journalEntryTemplate = {
  fields: {
    voucherType: 'Loại bút toán',
    isOpening: 'Bút toán số dư đầu kỳ',
    multiCurrency: 'Đa tiền tệ',
    account: 'Tài khoản',
    partyType: 'Loại đối tác',
    party: 'Đối tác',
    costCenter: 'Trung tâm chi phí',
  },
  options: {
    voucherType: {
      journalEntry: 'Bút toán tổng hợp',
      interCompanyJournalEntry: 'Bút toán liên công ty',
      bankEntry: 'Bút toán ngân hàng',
      cashEntry: 'Bút toán tiền mặt',
      creditCardEntry: 'Bút toán thẻ tín dụng',
      debitNote: 'Giấy báo nợ',
      creditNote: 'Giấy báo có',
      contraEntry: 'Bút toán đối ứng',
      exciseEntry: 'Bút toán thuế tiêu thụ đặc biệt',
      writeOffEntry: 'Bút toán xoá nợ',
      openingEntry: 'Bút toán số dư đầu kỳ',
      depreciationEntry: 'Bút toán khấu hao',
      exchangeRateRevaluation: 'Đánh giá lại tỷ giá',
    },
    partyType: {
      customer: 'Khách hàng',
      supplier: 'Nhà cung cấp',
    },
  },
  lines: {
    accounts: 'Các tài khoản',
  },
};

export const autoRepeat = {
  fields: {
    referenceDoctype: 'Loại chứng từ',
    referenceDocument: 'Chứng từ',
    startDate: 'Ngày bắt đầu',
    endDate: 'Ngày kết thúc',
    disabled: 'Tắt',
    frequency: 'Tần suất',
    repeatOnDay: 'Lặp vào ngày trong tháng',
    nextScheduleDate: 'Ngày kế tiếp',
    notifyByEmail: 'Báo bằng email',
    recipients: 'Người nhận',
    template: 'Mẫu email',
    subject: 'Tiêu đề',
    message: 'Nội dung',
    printFormat: 'Mẫu in',
    repeatStatus: 'Trạng thái',
    repeatOnLastDay: 'Lặp vào ngày cuối tháng',
    submitOnCreation: 'Duyệt ngay khi tạo',
    attachPrint: 'Đính kèm bản in',
    lastError: 'Lỗi gần nhất',
    day: 'Thứ',
    user: 'Người được giao',
    generateSeparateDocumentsForEachAssignee: 'Tạo chứng từ riêng cho từng người được giao',
  },
  options: {
    referenceDoctype: {
      journalEntry: 'Bút toán',
      paymentEntry: 'Phiếu thu chi',
    },
    frequency: {
      daily: 'Hàng ngày',
      weekly: 'Hàng tuần',
      fortnightly: 'Hai tuần một lần',
      monthly: 'Hàng tháng',
      quarterly: 'Hàng quý',
      halfYearly: 'Nửa năm',
      yearly: 'Hàng năm',
    },
    repeatStatus: {
      active: 'Đang chạy',
      disabled: 'Đã tắt',
      completed: 'Đã hoàn tất',
    },
    day: {
      monday: 'Thứ hai',
      tuesday: 'Thứ ba',
      wednesday: 'Thứ tư',
      thursday: 'Thứ năm',
      friday: 'Thứ sáu',
      saturday: 'Thứ bảy',
      sunday: 'Chủ nhật',
    },
  },
  lines: {
    repeatOnDays: 'Lặp vào các thứ',
    assignee: 'Người được giao',
  },
};

export const subscriptionPlan = {
  fields: {
    currency: 'Tiền tệ',
    item: 'Mặt hàng',
    priceDetermination: 'Cách tính giá',
    cost: 'Giá',
    priceList: 'Bảng giá',
    billingInterval: 'Chu kỳ thanh toán',
    billingIntervalCount: 'Số chu kỳ',
    costCenter: 'Trung tâm chi phí',
  },
  options: {
    priceDetermination: {
      fixedRate: 'Giá cố định',
      basedOnPriceList: 'Theo bảng giá',
      monthlyRate: 'Giá theo tháng',
    },
    billingInterval: {
      day: 'Ngày',
      week: 'Tuần',
      month: 'Tháng',
      year: 'Năm',
    },
  },
};

export const subscription = {
  fields: {
    partyType: 'Loại đối tác',
    party: 'Đối tác',
    startDate: 'Ngày bắt đầu',
    endDate: 'Ngày kết thúc',
    trialPeriodStart: 'Bắt đầu dùng thử',
    trialPeriodEnd: 'Kết thúc dùng thử',
    subscriptionStatus: 'Trạng thái',
    cancelationDate: 'Ngày huỷ',
    cancelAtPeriodEnd: 'Huỷ khi hết kỳ',
    currentInvoiceStart: 'Hoá đơn hiện tại từ',
    currentInvoiceEnd: 'Hoá đơn hiện tại đến',
    nextBillingPeriodStart: 'Kỳ thanh toán kế tiếp từ',
    nextBillingPeriodEnd: 'Kỳ thanh toán kế tiếp đến',
    daysUntilDue: 'Số ngày đến hạn',
    generateInvoiceAt: 'Lập hoá đơn',
    numberOfDays: 'Số ngày trước kỳ',
    generateNewInvoicesPastDueDate: 'Lập hoá đơn mới dù hoá đơn cũ quá hạn',
    submitInvoice: 'Duyệt hoá đơn',
    followCalendarMonths: 'Theo tháng dương lịch',
    costCenter: 'Trung tâm chi phí',
    salesTaxTemplate: 'Mẫu thuế bán hàng',
    purchaseTaxTemplate: 'Mẫu thuế mua hàng',
    applyAdditionalDiscount: 'Áp giảm giá thêm trên',
    additionalDiscountPercentage: 'Giảm giá thêm (%)',
    additionalDiscountAmount: 'Số tiền giảm giá thêm',
    plan: 'Gói',
    qty: 'Số lượng',
  },
  options: {
    partyType: {
      customer: 'Khách hàng',
      supplier: 'Nhà cung cấp',
    },
    subscriptionStatus: {
      trialing: 'Dùng thử',
      active: 'Đang chạy',
      gracePeriod: 'Gia hạn nợ',
      cancelled: 'Đã huỷ',
      unpaid: 'Chưa thanh toán',
      completed: 'Đã hoàn tất',
      refunded: 'Đã hoàn tiền',
    },
    generateInvoiceAt: {
      endOfPeriod: 'Trả sau (lập cuối kỳ)',
      beginningOfPeriod: 'Trả trước (lập đầu kỳ)',
      daysBefore: 'Lập trước kỳ N ngày',
    },
    applyAdditionalDiscount: {
      grandTotal: 'Tổng cộng',
      netTotal: 'Tổng chưa thuế',
    },
  },
  lines: {
    plans: 'Các gói',
  },
};
