/**
 * The words of the Công ty, Tài khoản mặc định and Thiết lập tabs of System settings › Kế toán (docs/design/accounting-ui.md): the
 * groups, the hints under the rows, the plain-words "Giải thích" of every row and the keywords of the settings search.
 * Spread into `accounting.company`, `accounting.settings` and `accounting` of `vi-VN.ts`.
 */

export const company = {
  groups: {
    general: {
      title: 'Thông tin chung',
      short: 'Thông tin chung',
      description: 'Tên, mã số thuế và địa chỉ in trên chứng từ.',
    },
    contact: {
      title: 'Liên hệ in ở đầu trang',
      short: 'Liên hệ',
      description: 'Cách liên hệ với công ty, in cùng địa chỉ trên bản in.',
    },
    print: {
      title: 'Bản in',
      short: 'Bản in',
      description: 'Biểu trưng và đầu thư dùng khi in.',
    },
    credit: {
      title: 'Công nợ',
      short: 'Công nợ',
      description: 'Tài khoản ghi tiền khách còn nợ và tiền còn nợ người bán.',
    },
    income: {
      title: 'Doanh thu và chi phí',
      short: 'Doanh thu và chi phí',
      description: 'Dùng khi mặt hàng và nhóm hàng không chọn tài khoản riêng.',
    },
    money: {
      title: 'Tiền',
      short: 'Tiền',
      description: 'Tài khoản điền sẵn khi lập phiếu thu, phiếu chi.',
    },
    rounding: {
      title: 'Làm tròn',
      short: 'Làm tròn',
      description: 'Nơi ghi vài đồng lệch do làm tròn.',
    },
    foreign: {
      title: 'Ngoại tệ',
      short: 'Ngoại tệ',
      description: 'Nơi ghi lãi, lỗ khi tỷ giá thay đổi.',
    },
    importTax: {
      title: 'Thuế hàng nhập khẩu',
      short: 'Thuế nhập khẩu',
      description: 'Tài khoản ghi thuế trên hoá đơn mua hàng nhập khẩu.',
    },
    deferred: {
      title: 'Phân bổ nhiều kỳ',
      short: 'Phân bổ nhiều kỳ',
      description:
        'Dùng khi mặt hàng và nhóm hàng không chọn tài khoản chờ phân bổ riêng.',
    },
    assets: {
      title: 'Tài sản cố định',
      short: 'Tài sản cố định',
      description: 'Tài khoản dùng khi mua, khấu hao và thanh lý tài sản.',
    },
  },
  /** The label of a row: the field's name without the word "mặc định" every row would repeat. */
  labels: {
    companyLogo: 'Biểu trưng',
    address: 'Địa chỉ',
    importDutyAccount: 'Tài khoản thuế nhập khẩu',
    importExciseAccount: 'Tài khoản thuế tiêu thụ đặc biệt',
    importEnvironmentTaxAccount: 'Tài khoản thuế bảo vệ môi trường',
    importVatAccount: 'Tài khoản thuế GTGT hàng nhập khẩu phải nộp',
    importVatDeductibleAccount: 'Tài khoản thuế GTGT được khấu trừ',
    importVatAssetAccount:
      'Tài khoản thuế GTGT được khấu trừ của tài sản cố định',
    defaultDeferredRevenueAccount: 'Tài khoản doanh thu chờ phân bổ',
    defaultDeferredExpenseAccount: 'Tài khoản chi phí chờ phân bổ',
    accumulatedDepreciationAccount: 'Tài khoản hao mòn luỹ kế',
    depreciationExpenseAccount: 'Tài khoản chi phí khấu hao',
    depreciationCostCenter: 'Trung tâm chi phí khấu hao',
    capitalWorkInProgressAccount: 'Tài khoản xây dựng cơ bản dở dang',
    assetReceivedButNotBilled: 'Tài khoản tài sản nhận chưa có hoá đơn',
    disposalGainAccount: 'Tài khoản thu nhập thanh lý',
    disposalLossAccount: 'Tài khoản chi phí thanh lý',
    exceptionBudgetApproverRole: 'Vai trò được vượt ngân sách',
    exchangeGainAccount: 'Tài khoản lãi tỷ giá',
    exchangeLossAccount: 'Tài khoản lỗ tỷ giá',
    unrealizedExchangeGainLossAccount: 'Tài khoản lãi lỗ tỷ giá chưa thực hiện',
    defaultFinanceBook: 'Sổ tài chính mặc định',
    autoExchangeRateRevaluation: 'Tự lập phiếu đánh giá lại tỷ giá',
    autoErrFrequency: 'Tần suất',
    submitErrJv: 'Tự duyệt phiếu kế toán đánh giá lại',
    costCenter: 'Trung tâm chi phí',
    defaultReceivableAccount: 'Tài khoản phải thu khách hàng',
    defaultPayableAccount: 'Tài khoản phải trả người bán',
    creditLimit: 'Hạn mức công nợ',
    paymentTerms: 'Mẫu điều khoản thanh toán',
    defaultIncomeAccount: 'Tài khoản doanh thu',
    defaultExpenseAccount: 'Tài khoản giá vốn hàng bán',
    defaultDiscountAccount: 'Tài khoản chiết khấu thanh toán',
    defaultCashAccount: 'Tài khoản tiền mặt',
    defaultBankAccount: 'Tài khoản tiền gửi ngân hàng',
  },
  hints: {
    companyName: 'In trên mọi chứng từ.',
    taxId: 'In trên hoá đơn và báo cáo thuế.',
    address: 'In dưới tên công ty ở đầu bản in.',
    country: 'Quốc gia công ty đăng ký.',
    defaultCurrency:
      'Tiền ghi sổ. Chứng từ bằng tiền khác được quy đổi về tiền này.',
    phoneNo: 'Số điện thoại in trên bản in.',
    email: 'Email in trên bản in.',
    website: 'Trang web in trên bản in.',
    companyLogo:
      'PNG, JPG hoặc GIF, nền trong, tối đa 300 KB',
    brandColor:
      'Màu nhấn của cả ứng dụng (nút, viền chọn, nhãn) cho công ty này. Máy tự tính các sắc độ và kiểm độ tương phản.',
    defaultLetterHead: 'Hoá đơn mới lấy đầu thư này.',
    defaultLetterHeadReport: 'Báo cáo in ra mang đầu thư này.',
    defaultReceivableAccount: 'Hoá đơn bán ghi nợ khách vào tài khoản này.',
    defaultPayableAccount: 'Hoá đơn mua ghi nợ người bán vào tài khoản này.',
    defaultIncomeAccount: 'Hoá đơn bán ghi doanh thu vào tài khoản này.',
    defaultExpenseAccount:
      'Dòng hàng trên hoá đơn mua ghi chi phí vào tài khoản này.',
    defaultDiscountAccount: 'Khoản giảm cho khách trả tiền sớm ghi vào đây.',
    writeOffAccount:
      'Phần tiền lẻ còn thiếu khi thu, trả. Nợ khó đòi thì lập dự phòng rồi xoá bằng bút toán.',
    bankChargesAccount: 'Phí ngân hàng trừ khi chuyển tiền ghi vào đây.',
    costCenter:
      'Chứng từ không chọn trung tâm chi phí thì tính cho trung tâm này.',
    defaultCashAccount: 'Phiếu thu, chi bằng tiền mặt điền sẵn tài khoản này.',
    defaultBankAccount: 'Phiếu thu, chi qua ngân hàng điền sẵn tài khoản này.',
    roundOffAccount: 'Vài đồng lệch giữa tổng Nợ và tổng Có được ghi vào đây.',
    roundOffCostCenter: 'Trung tâm chi phí chịu phần lệch do làm tròn.',
    roundOffForOpening:
      'Phần lệch do làm tròn khi nhập số dư đầu kỳ ghi vào đây.',
    exchangeGainAccount: 'Thu, trả ngoại tệ mà có lãi tỷ giá thì ghi vào đây.',
    exchangeLossAccount: 'Thu, trả ngoại tệ mà bị lỗ tỷ giá thì ghi vào đây.',
    unrealizedExchangeGainLossAccount:
      'Đánh giá lại số dư ngoại tệ cuối kỳ ghi phần chênh lệch vào đây.',
    importDutyAccount:
      'Hoá đơn mua hàng nhập khẩu ghi thuế nhập khẩu phải nộp vào đây.',
    importExciseAccount:
      'Hoá đơn mua hàng nhập khẩu ghi thuế tiêu thụ đặc biệt phải nộp vào đây.',
    importEnvironmentTaxAccount:
      'Hoá đơn mua hàng nhập khẩu ghi thuế bảo vệ môi trường phải nộp vào đây.',
    importVatAccount:
      'Hoá đơn mua hàng nhập khẩu ghi thuế GTGT phải nộp vào đây.',
    importVatDeductibleAccount:
      'Thuế GTGT hàng nhập khẩu được khấu trừ ghi vào đây.',
    importVatAssetAccount:
      'Dùng thay ô trên khi hàng nhập khẩu là tài sản cố định.',
    defaultDeferredRevenueAccount:
      'Tiền thu trước của dịch vụ nằm ở đây, rồi tính dần vào doanh thu.',
    defaultDeferredExpenseAccount:
      'Tiền trả trước cho dịch vụ nằm ở đây, rồi tính dần vào chi phí.',
    accumulatedDepreciationAccount:
      'Khấu hao cộng dồn vào đây khi nhóm tài sản không chọn tài khoản riêng.',
    depreciationExpenseAccount:
      'Chi phí khấu hao hằng tháng ghi vào đây khi nhóm tài sản không chọn riêng.',
    depreciationCostCenter:
      'Trung tâm chi phí chịu khấu hao khi thẻ tài sản không chọn riêng.',
    capitalWorkInProgressAccount:
      'Chi phí xây dựng, lắp đặt nằm ở đây tới khi tài sản được đưa vào dùng.',
    assetReceivedButNotBilled: 'Dùng khi đã nhận tài sản mà hoá đơn chưa về.',
    disposalGainAccount: 'Tiền bán, thanh lý tài sản ghi thu nhập vào đây.',
    disposalLossAccount:
      'Giá trị còn lại của tài sản bán hoặc thanh lý ghi chi phí vào đây.',
    creditLimit:
      'Dùng khi khách chưa có hạn mức riêng. Để trống là không giới hạn.',
    paymentTerms: 'Lịch trả tiền mặc định của hoá đơn.',
    exceptionBudgetApproverRole:
      'Người giữ vai trò này vẫn duyệt được chứng từ làm vượt ngân sách đặt "Dừng"; họ chỉ nhận cảnh báo.',
    reconciliationTakesEffectOn: 'Ngày ghi bút toán khi ghép tiền vào hoá đơn.',
    autoExchangeRateRevaluation:
      'Cuối mỗi kỳ hệ thống tự lập phiếu đánh giá lại các số dư ngoại tệ.',
    autoErrFrequency: 'Chu kỳ của lần tự lập: hằng ngày, tuần hoặc tháng.',
    submitErrJv:
      'Bật thì phiếu kế toán của lần đánh giá lại tự lập được duyệt luôn.',
    defaultFinanceBook: 'Báo cáo chọn sổ này khi người xem chưa chọn sổ nào.',
    defaultSellingTerms: 'Hoá đơn bán mới lấy điều khoản này.',
    defaultBuyingTerms: 'Hoá đơn mua mới lấy điều khoản này.',
  },
  placeholders: {
    taxId: 'Ví dụ 0109876543',
    address: 'Số nhà, đường, phường, tỉnh hoặc thành phố',
    phoneNo: 'Ví dụ 024 3888 6688',
    email: 'Ví dụ ketoan@congty.vn',
    website: 'Ví dụ congty.vn',
  },
  currencyName: 'Đồng Việt Nam',
  logoTooBig: 'Ảnh quá lớn, tối đa 300 KB.',
  logoSet: 'Đã có biểu trưng',
  logoChange: 'Thay ảnh',
  logoPick: 'Tải biểu trưng',
  logoRemove: 'Gỡ',
  brandSuggest: 'Gợi ý từ biểu trưng',
  brandNone:
    'Biểu trưng không có màu nổi bật. Nhập mã màu, hoặc để trống để dùng màu mặc định.',
  brandCode: 'Mã màu',
  brandInvalid: 'Mã màu gồm dấu # và 6 ký tự, ví dụ #6d28d9.',
  brandAdjusted:
    'Màu này quá nhạt nên đã được làm đậm thành {{to}} để chữ trắng trên nút vẫn đọc được (độ tương phản {{ratio}} trên 1, chuẩn tối thiểu 4,5).',
  brandButton: 'Nút chính',
  brandChip: 'Nhãn',
  brandReset: 'Dùng màu mặc định',
  brandUnset: 'Chưa đặt: dùng màu mặc định của Superb.',
  brandPreview: 'Xem trước',
  frequency: { daily: 'Hằng ngày', weekly: 'Hằng tuần', monthly: 'Hằng tháng' },
  financeBookNoun: 'sổ tài chính',
  unit: 'VND',
  /** The words of an account type and of a root, for the notes under an empty account row. */
  types: {
    receivable: 'Phải thu',
    payable: 'Phải trả',
    cash: 'Tiền mặt',
    bank: 'Ngân hàng',
    roundOffForOpening: 'Làm tròn đầu kỳ',
    accumulatedDepreciation: 'Khấu hao lũy kế',
    depreciation: 'Khấu hao',
    capitalWorkInProgress: 'Xây dựng cơ bản dở dang',
    assetReceivedButNotBilled: 'Tài sản đã nhận chưa có hóa đơn',
  },
  roots: {
    asset: 'Tài sản',
    liability: 'Nợ phải trả',
    equity: 'Vốn chủ sở hữu',
    income: 'Doanh thu',
    expense: 'Chi phí',
  },
  byType: 'loại {{names}}',
  byRoot: 'gốc {{names}}',
  savedAccount:
    'Chứng từ lập từ giờ dùng {{account}}. Chứng từ đã ghi sổ giữ nguyên.',
  filterNote: '{{what}}, chỉ tài khoản chi tiết',
  footerNote: 'Tài khoản nhóm không chọn được.',
  noChoices: 'Hệ thống chưa có tài khoản {{what}}, nên ô này chưa chọn được.',
  noChoicesOpen: 'Mở Hệ thống tài khoản',
  noChoicesAfter: 'và đặt {{how}} cho một tài khoản.',
  noCostCenters:
    'Hệ thống chưa có trung tâm chi phí nào, nên ô này chưa chọn được.',
  noCostCentersOpen: 'Mở danh mục Trung tâm chi phí',
  noTemplates:
    'Chưa có mẫu điều khoản thanh toán nào đang dùng, nên ô này chưa chọn được.',
  noTemplatesOpen: 'Mở danh mục Mẫu điều khoản thanh toán',
  /** What the row says when the viewer may read but not change. */
  justFilled: 'Vừa điền',
  unset: 'Chưa đặt',
};

/** Kế toán, Tài khoản mặc định (docs/design/thiet-lap-cong-ty.md, 2). */
export const defaultAccounts = {
  tab: 'Tài khoản mặc định',
  footerIndex: '{{count}} ô. Chứng từ đã ghi sổ giữ nguyên.',
};

export const settings = {
  groupDescriptions: {
    budget: 'Ai được duyệt chứng từ làm vượt ngân sách.',
    reports: 'Sổ tài chính mặc định, cách ghi sổ cái và cách đọc báo cáo.',
    currency: 'Tỷ giá cũ, lãi lỗ tỷ giá và đánh giá lại cuối kỳ.',
    reconcile: 'Ngày ghi khi đối trừ và đối trừ tự động trong nền.',
    credit: 'Hạn mức công nợ, điều khoản thanh toán và ai được vượt hạn mức.',
    paymentRequest: 'Điều gì xảy ra khi tạo yêu cầu thanh toán từ hoá đơn.',
    deferred: 'Cách ghi tự động doanh thu, chi phí trả trước vào từng kỳ.',
    assets:
      'Cách chạy việc tính khấu hao hằng tháng và người được báo khi việc lỗi.',
    subscription:
      'Khi nào thuê bao bị coi là chưa trả và cách tính tiền khi đổi gói giữa kỳ.',
    bank: 'Khớp giao dịch ngân hàng với chứng từ trong sổ: khớp đối tác, quy tắc và chuyển khoản.',
    invoicing: 'Kiểm tra khi lập, huỷ hoá đơn và khi ghi sổ.',
    taxes: 'Thuế được thêm vào chứng từ thế nào và làm tròn ra sao.',
  },
  groupShort: {
    budget: 'Ngân sách',
    reconcile: 'Đối trừ',
    paymentRequest: 'Yêu cầu thanh toán',
    deferred: 'Phân bổ nhiều kỳ',
    assets: 'Tài sản cố định',
    currency: 'Ngoại tệ',
    subscription: 'Thuê bao',
    bank: 'Đối chiếu ngân hàng',
    invoicing: 'Hoá đơn, thanh toán',
    taxes: 'Thuế',
    credit: 'Hạn mức, quá hạn',
    reports: 'Sổ và báo cáo',
  },
  footerIndex: '{{count}} ô. Áp cho mọi chứng từ kế toán.',
  taxSource: {
    label: 'Tự thêm thuế vào chứng từ',
    hint: 'Chọn một nguồn. Hai nguồn không bật cùng lúc được.',
    item: {
      label: 'Theo mẫu thuế của mặt hàng',
      description: 'Mỗi mặt hàng mang thuế suất riêng.',
    },
    charges: {
      label: 'Theo mẫu thuế bán, mua',
      description: 'Một mẫu thuế cho cả chứng từ.',
    },
    none: {
      label: 'Không tự thêm',
      description: 'Người lập tự nhập dòng thuế.',
    },
  },
  revealOverdue: 'Hiện vì đang bật “Chặn hoá đơn bán khi khách nợ quá hạn”.',
  ageing: {
    label: 'Khoảng tuổi nợ mặc định',
    hint: 'Các mốc ngày chia nhóm tuổi nợ, dùng ở báo cáo công nợ phải thu, phải trả.',
    mark: 'Mốc {{n}}',
    add: '+ Mốc',
    remove: 'Bỏ mốc {{n}}',
    first: '0 đến {{to}}',
    between: '{{from}} đến {{to}}',
    over: 'trên {{from}} ngày',
    invalid:
      'Các mốc phải là số ngày nguyên, ví dụ 30, 60, 90, 120. Mốc {{n}} chưa phải số nguyên.',
    empty: 'Nhập ít nhất một mốc.',
  },
  deferredBasis: {
    days: {
      label: 'Số ngày',
      description:
        'Mỗi tháng nhận phần theo số ngày dịch vụ nằm trong tháng đó.',
    },
    months: {
      label: 'Số tháng',
      description:
        'Mỗi tháng nhận phần bằng nhau, tính theo số tháng của kỳ dịch vụ.',
    },
  },
  postingDate: {
    invoice: {
      label: 'Ngày hoá đơn',
      description: 'Phiếu lãi lỗ lấy ngày của hoá đơn.',
    },
    payment: {
      label: 'Ngày thanh toán',
      description: 'Phiếu lãi lỗ lấy ngày của phiếu thanh toán.',
    },
    reconciliationDate: {
      label: 'Ngày đối trừ',
      description: 'Phiếu lãi lỗ lấy ngày đối trừ.',
    },
  },
  revealStale: 'Hiện vì đang tắt “Cho dùng tỷ giá cũ”.',
  revealSubmitJournal: 'Hiện vì đang bật “Ghi qua phiếu kế toán”.',
  remarksUnit: 'ký tự',
  secondsUnit: 'giây',
  minutesUnit: 'phút',
  queueUnit: 'phiếu',
  daysUnit: 'ngày',
  monthsUnit: 'tháng',
  immutable: {
    title: 'Bật sổ bất biến?',
    body: 'Từ giờ huỷ chứng từ không xoá bút toán cũ mà thêm bút toán đảo vào ngày huỷ. Tắt lại sau này không đổi các bút toán đã ghi, nhưng sổ sẽ không còn giữ nguyên dấu vết cho các chứng từ huỷ về sau.',
    keep: 'Chưa bật',
    ok: 'Bật sổ bất biến',
  },
  labels: {
    fetchPaymentScheduleInPaymentRequest:
      'Lấy lịch thanh toán vào yêu cầu thanh toán',
    createPrInDraftStatus: 'Tạo yêu cầu thanh toán ở trạng thái Nháp',
    allowStale: 'Cho dùng tỷ giá cũ',
    staleDays: 'Số ngày tỷ giá được coi là cũ',
    exchangeGainLossPostingDate: 'Ngày ghi lãi lỗ tỷ giá',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount:
      'Cho hoá đơn nhiều tiền tệ trên một tài khoản đối tác',
    subscriptionGracePeriod: 'Số ngày gia hạn sau hạn thanh toán',
    subscriptionCancelAfterGrace: 'Huỷ thuê bao khi quá thời gian gia hạn',
    automaticallyProcessDeferredAccountingEntry:
      'Tự ghi các kỳ phân bổ đã đến hạn',
    bookDeferredEntriesBasedOn: 'Chia số tiền các kỳ theo',
    bookDeferredEntriesViaJournalEntry: 'Ghi qua phiếu kế toán',
    submitJournalEntries: 'Tự duyệt phiếu kế toán phân bổ',
    bookAssetDepreciationEntryAutomatically: 'Tự ghi khấu hao hằng tháng',
    calculateDeprUsingTotalDays: 'Tính khấu hao theo tổng số ngày',
    roleToNotifyOnDepreciationFailure: 'Vai trò nhận báo khi khấu hao lỗi',
    subscriptionProrate: 'Tính tiền theo tỷ lệ khi đổi gói',
    previewMode: 'Kiểm bút toán ngay khi lưu nháp',
  },
  /** The hints that differ from the old page. */
  rowHints: {
    fetchPaymentScheduleInPaymentRequest:
      'Khi hoá đơn còn dòng lịch thanh toán chưa ai yêu cầu, "Yêu cầu thanh toán" hỏi trước là yêu cầu những dòng nào.',
    createPrInDraftStatus:
      'Yêu cầu thanh toán tạo từ hoá đơn được lưu ngay thành nháp. Tắt thì biểu mẫu mở ra chưa lưu.',
    allowStale:
      'Bật thì chứng từ lấy tỷ giá đã lưu gần nhất không muộn hơn ngày của nó, cũ đến đâu cũng được.',
    staleDays:
      'Tỷ giá cũ hơn số ngày này bị bỏ qua. Nguồn tỷ giá ngoài, nếu bật, được hỏi lại.',
    exchangeGainLossPostingDate: 'Chỉ áp cho thanh toán thường.',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount:
      'Cho lập hoá đơn ngoại tệ vào tài khoản phải thu, phải trả bằng tiền công ty của đối tác.',
    subscriptionGracePeriod:
      'Thuê bao thành chưa trả khi hoá đơn quá hạn quá số ngày này, từ 0 đến 365.',
    subscriptionCancelAfterGrace:
      'Khi bật, thuê bao chưa trả quá thời gian gia hạn thì tự huỷ thay vì để chưa trả.',
    automaticallyProcessDeferredAccountingEntry:
      'Bật thì hết mỗi tháng hệ thống tự ghi kỳ vừa qua; tắt thì kế toán lập chứng từ “Chạy phân bổ”.',
    bookDeferredEntriesBasedOn:
      'Cách chia số tiền của hoá đơn ra từng tháng của kỳ dịch vụ.',
    bookDeferredEntriesViaJournalEntry:
      'Bật thì mỗi kỳ là một phiếu kế toán; tắt thì ghi thẳng vào sổ cái, dưới hoá đơn.',
    submitJournalEntries:
      'Bật thì phiếu kế toán phân bổ được duyệt luôn; tắt thì để nháp cho kế toán xem.',
    bookAssetDepreciationEntryAutomatically:
      'Bật thì hết mỗi tháng hệ thống tự ghi khấu hao của mọi thẻ tài sản; tắt thì kế toán chạy bằng tay.',
    calculateDeprUsingTotalDays:
      'Bật thì tiền khấu hao mỗi kỳ chia theo số ngày thực của kỳ; tắt thì chia đều theo tháng.',
    roleToNotifyOnDepreciationFailure:
      'Người giữ vai trò này nhận thông báo khi việc ghi khấu hao tự động lỗi.',
    subscriptionProrate:
      'Khi đổi gói giữa kỳ, tiền của gói mới tính theo số ngày còn lại của kỳ.',
    previewMode: 'Lưu nháp là dựng thử bút toán và báo lỗi ngay, chưa ghi sổ.',
    roundRowWiseTax: 'Làm tròn thuế của từng dòng rồi mới cộng lại.',
    bookTaxDiscountLoss:
      'Khoản giảm khi khách trả sớm được chia phần thuế ra riêng.',
    creditController: 'Người có vai trò này lập được hoá đơn vượt hạn mức.',
    roleAllowedToBypassOverdueBilling:
      'Người có vai trò này vẫn lập được hoá đơn.',
    showBalanceInCoa: 'Cây tài khoản có thêm cột số dư.',
    mergeSimilarAccountHeads:
      'Chỉ áp cho phiếu kế toán và chứng từ thanh toán.',
    defaultAgeingRange:
      'Các mốc ngày chia nhóm tuổi nợ, dùng ở báo cáo công nợ phải thu, phải trả.',
    generalLedgerRemarksLength: '0 là không giới hạn.',
    receivablePayableRemarksLength: '0 là không giới hạn.',
    ignoreAccountClosingBalance:
      'Báo cáo đọc lại toàn bộ sổ thay vì số dư đã đóng của phiếu kết chuyển.',
    enableAccountingDimensions:
      'Chứng từ chỉ hiện ô chiều và dự án khi bật mục này; sổ cái luôn ghi chiều đã có.',
    disableIncludeDimensions:
      'Sổ cái chi tiết mở ra không kèm cột chiều; từng người vẫn bật lại được.',
    pcvJobTimeout:
      'Quá số giây này mà một ngày chưa xong thì việc kết chuyển được nhận lại.',
    normalOperatingCycleMonths:
      'Số tháng chia ngắn hạn và dài hạn trên báo cáo tình hình tài chính khi chu kỳ kinh doanh dài hơn 12 tháng; để 12 là lấy mốc một năm.',
    autoReconcilePayments:
      'Khi bật, phiếu đối trừ tự động đã duyệt tự ghép thanh toán với hoá đơn ở nền. Trong lúc nó chạy, không đối trừ tay cùng đối tượng được.',
    autoReconciliationJobTrigger:
      'Chu kỳ hệ thống khởi chạy các phiếu đang chờ, từ 1 đến 59 phút.',
    reconciliationQueueSize:
      'Mỗi lần quét khởi chạy tối đa bấy nhiêu phiếu, từ 5 đến 100.',
    enablePartyMatching:
      'Khi bật, gợi ý cho một giao dịch ngân hàng xếp chứng từ của đối tác mà ngân hàng ghi tên lên trước.',
    enableFuzzyMatching:
      'Khi bật, đối tác ghi trong sao kê còn được tìm theo tên gần giống, không chỉ tên đúng từng chữ.',
    automaticallyRunRulesOnUnreconciledTransactions:
      'Khi bật, các quy tắc tự chạy trên những giao dịch chưa khớp của sao kê vừa nhập.',
    transferMatchDays:
      'Chuyển khoản giữa hai tài khoản ngân hàng của bạn được ghép khi bên kia nằm trong khoảng số ngày này, từ 0 đến 365.',
    repostAllowedTypes:
      'Chỉ những loại này mới chọn được ở phiếu ghi lại sổ và mới sửa được chiều sau khi đã duyệt.',
    checkSupplierInvoiceUniqueness:
      'Từ chối hoá đơn mua trùng số của cùng một nhà cung cấp.',
    unlinkPaymentOnCancellationOfInvoice:
      'Huỷ hoá đơn thì các khoản thanh toán gắn với nó được gỡ ra.',
    confirmBeforeResettingPostingDate:
      'Hỏi lại trước khi chứng từ tự đổi ngày hạch toán về hôm nay.',
    enableDiscountsAndMargin:
      'Cho nhập chiết khấu và biên lợi nhuận trên từng dòng hàng.',
    enableDiscountAccounting:
      'Hoá đơn bán ghi chiết khấu vào tài khoản chiết khấu thay vì trừ vào doanh thu.',
    enableOverdueBillingThreshold:
      'Khách còn nợ quá hạn vượt ngưỡng thì không lập được hoá đơn bán.',
    ignoreIsOpeningCheckForReporting:
      'Báo cáo bỏ qua cờ “đầu kỳ” của các bút toán cũ.',
    enableImmutableLedger:
      'Huỷ chứng từ thì giữ bút toán cũ và thêm bút toán đảo.',
    deleteLinkedLedgerEntries:
      'Xoá chứng từ đã huỷ thì xoá luôn bút toán sổ cái, sổ công nợ và sổ tạm ứng của nó. Tắt thì các bút toán đã huỷ ở lại. Không dùng được khi sổ bất biến đang bật.',
  },
};

/** The refusals of a save that this page says in its own words (they name the catalog to go to). */
export const refusals = {
  ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID:
    'Mẫu này đã bị tắt hoặc xoá ở danh mục Mẫu điều khoản thanh toán, nên chưa lưu được. Chọn mẫu khác hoặc bỏ chọn.',
};

export const search = {
  keywords: {
    address: 'địa chỉ, trụ sở, liên hệ',
    defaultSellingTerms: 'điều khoản bán, điều kiện bán hàng',
    defaultBuyingTerms: 'điều khoản mua, điều kiện mua hàng',
    country: 'quốc gia, nước',
    phoneNo: 'điện thoại, liên hệ',
    email: 'thư điện tử, liên hệ',
    website: 'trang web, liên hệ',
    companyLogo: 'biểu trưng, ảnh, biểu tượng',
    brandColor: 'màu thương hiệu, màu chủ đạo, giao diện',
    fetchPaymentScheduleInPaymentRequest:
      'yêu cầu thanh toán, lịch thanh toán, đợt thanh toán, điều khoản',
    createPrInDraftStatus: 'yêu cầu thanh toán, nháp, lưu',
    exchangeGainAccount: 'tỷ giá, lãi, 515, ngoại tệ',
    exchangeLossAccount: 'tỷ giá, lỗ, 635, ngoại tệ',
    unrealizedExchangeGainLossAccount:
      'tỷ giá, đánh giá lại, chưa thực hiện, 413',
    defaultFinanceBook: 'sổ tài chính, sổ mặc định',
    autoExchangeRateRevaluation: 'tỷ giá, đánh giá lại, tự động, cuối kỳ',
    autoErrFrequency: 'tỷ giá, đánh giá lại, tần suất',
    submitErrJv: 'tỷ giá, đánh giá lại, duyệt',
    allowStale: 'tỷ giá, cũ, ngoại tệ',
    staleDays: 'tỷ giá, cũ, số ngày',
    exchangeGainLossPostingDate: 'tỷ giá, lãi lỗ, ngày ghi',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount:
      'ngoại tệ, tài khoản đối tác, phải thu',
    subscriptionGracePeriod: 'thuê bao, gia hạn, chưa trả, quá hạn, số ngày',
    subscriptionCancelAfterGrace: 'thuê bao, huỷ tự động, gia hạn, chưa trả',
    automaticallyProcessDeferredAccountingEntry:
      'phân bổ, trả trước, doanh thu chờ phân bổ, tự động, chi phí trả trước',
    bookDeferredEntriesBasedOn: 'phân bổ, ngày, tháng, chia kỳ',
    bookDeferredEntriesViaJournalEntry: 'phân bổ, phiếu kế toán, bút toán',
    submitJournalEntries: 'phân bổ, phiếu kế toán, duyệt',
    bookAssetDepreciationEntryAutomatically:
      'khấu hao, tự động, hằng tháng, tài sản',
    calculateDeprUsingTotalDays: 'khấu hao, số ngày, tổng ngày, tính theo ngày',
    roleToNotifyOnDepreciationFailure: 'khấu hao, lỗi, thông báo, vai trò',
    defaultDeferredRevenueAccount:
      'phân bổ, doanh thu chờ phân bổ, nhận trước, 3387',
    defaultDeferredExpenseAccount: 'phân bổ, chi phí trả trước, 242, 142',
    accumulatedDepreciationAccount:
      'khấu hao, hao mòn luỹ kế, 214, tài sản cố định',
    depreciationExpenseAccount: 'khấu hao, chi phí khấu hao, 6274, 6414, 642',
    depreciationCostCenter: 'khấu hao, trung tâm chi phí',
    capitalWorkInProgressAccount: 'xây dựng cơ bản dở dang, 241, tài sản',
    assetReceivedButNotBilled: 'tài sản nhận chưa hoá đơn, tài sản cố định',
    disposalGainAccount: 'thanh lý, nhượng bán, thu nhập khác, 711',
    disposalLossAccount: 'thanh lý, nhượng bán, chi phí khác, 811',
    subscriptionProrate: 'thuê bao, đổi gói, tỷ lệ, giữa kỳ',
    defaultReceivableAccount: 'công nợ, phải thu, khách nợ, 131',
    defaultPayableAccount: 'công nợ, phải trả, nợ người bán, 331',
    creditLimit: 'công nợ, hạn mức, giới hạn nợ',
    paymentTerms: 'công nợ, điều khoản, kỳ hạn, trả chậm',
    defaultIncomeAccount: 'doanh thu, bán hàng, 511',
    defaultExpenseAccount: 'giá vốn, chi phí, 632',
    defaultDiscountAccount: 'chiết khấu, giảm giá',
    writeOffAccount: 'xoá nợ, nợ khó đòi',
    bankChargesAccount: 'phí ngân hàng, phí chuyển khoản',
    defaultCashAccount: 'tiền mặt, quỹ, 111',
    defaultBankAccount: 'ngân hàng, tiền gửi, 112',
    roundOffAccount: 'làm tròn, chênh lệch lẻ',
    roundOffCostCenter: 'làm tròn, chênh lệch lẻ',
    roundOffForOpening: 'làm tròn, số dư đầu kỳ',
    reconciliationTakesEffectOn: 'đối trừ, cấn trừ, ngày hiệu lực',
    taxSource: 'thuế, VAT, GTGT, mẫu thuế',
    roundRowWiseTax: 'làm tròn, thuế, VAT',
    bookTaxDiscountLoss: 'thuế, chiết khấu, trả sớm',
    creditController: 'công nợ, hạn mức, vượt hạn mức',
    enableOverdueBillingThreshold: 'công nợ, quá hạn, chặn bán, nợ xấu',
    roleAllowedToBypassOverdueBilling: 'công nợ, quá hạn, chặn bán',
    enableImmutableLedger: 'sổ bất biến, đảo bút toán, huỷ chứng từ',
    deleteLinkedLedgerEntries: 'xoá chứng từ, đã huỷ, bút toán sổ cái',
    ignoreAccountClosingBalance:
      'kết chuyển, số dư đóng sổ, báo cáo, bảng cân đối thử',
    enableAccountingDimensions: 'chiều kế toán, phòng ban, dự án, chứng từ',
    disableIncludeDimensions: 'chiều kế toán, sổ cái, cột',
    pcvJobTimeout: 'kết chuyển, việc nền, thời gian chờ, giây',
    normalOperatingCycleMonths:
      'chu kỳ kinh doanh thông thường, ngắn hạn, dài hạn, báo cáo tình hình tài chính, tháng',
    autoReconcilePayments: 'đối trừ tự động, ghép thanh toán, việc nền',
    autoReconciliationJobTrigger: 'đối trừ tự động, chu kỳ, phút',
    reconciliationQueueSize: 'đối trừ tự động, hàng chờ, số phiếu mỗi lần',
    enablePartyMatching: 'ngân hàng, đối tác, khớp, gợi ý',
    enableFuzzyMatching: 'ngân hàng, tên gần giống',
    automaticallyRunRulesOnUnreconciledTransactions:
      'ngân hàng, quy tắc, tự động, sao kê',
    transferMatchDays: 'ngân hàng, chuyển khoản, số ngày, khớp',
    repostAllowedTypes: 'ghi lại sổ, loại chứng từ, chiều, sửa sau duyệt',
    defaultAgeingRange: 'tuổi nợ, công nợ, quá hạn, báo cáo',
    accountsFrozenTillDate: 'khoá kỳ, đóng sổ, đóng kỳ, khoá sổ',
    roleAllowedForFrozenEntries: 'khoá kỳ, đóng sổ, kế toán trưởng',
    chartTemplate: 'sơ đồ, hệ thống tài khoản, nạp, mẫu, Thông tư',
  },
  tabs: {
    accountingDefaultAccounts: 'Tài khoản mặc định',
    generalSellingSettings: 'Thiết lập bán hàng',
    generalBuyingSettings: 'Thiết lập mua hàng',
    accountingCompany: 'Công ty',
    accountingAccountsSettings: 'Cách hạch toán',
    accountingChartLoader: 'Nạp bộ tài khoản',
    accountingClosing: 'Khoá sổ',
  },
  groups: {
    terms: 'Điều khoản',
    chart: 'Mẫu sơ đồ',
    closing: 'Kỳ đã khoá',
  },
  chartTemplate: 'Mẫu hệ thống tài khoản',
  chartTemplateHint:
    'Chọn mẫu hoặc tệp để nạp lại hệ thống tài khoản khi sổ chưa có bút toán.',
  palette: {
    group: 'Cài đặt',
    where: 'Kế toán › {{tab}}, {{group}}',
  },
};
