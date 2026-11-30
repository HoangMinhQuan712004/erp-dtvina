/**
 * The words of the rebuilt Công ty and Thiết lập tabs of System settings › Kế toán (docs/design/accounting-ui.md): the
 * groups, the hints under the rows, the plain-words "Giải thích" of every row and the keywords of the settings search.
 * Spread into `accounting.company`, `accounting.settings` and `accounting` of `vi-VN.ts`.
 */

/** The sentence "Đổi thì sao" of a default account: one for all of them (the doc's common shape). */
const accountChange =
  'Chỉ chứng từ lập sau khi lưu mới dùng tài khoản mới. Chứng từ đã ghi sổ và số dư cũ vẫn ở tài khoản cũ. Khách hàng, nhà cung cấp, nhóm hàng… đã có cài đặt riêng thì không bị ảnh hưởng.';

export const company = {
  groups: {
    deferred: {
      title: 'Phân bổ nhiều kỳ',
      short: 'Phân bổ nhiều kỳ',
      description: 'Tài khoản chờ phân bổ khi mặt hàng và nhóm hàng không đặt tài khoản riêng.',
    },
    assets: {
      title: 'Tài sản cố định',
      short: 'Tài sản cố định',
      description: 'Tài khoản khấu hao, thanh lý và xây dựng cơ bản dở dang của tài sản cố định.',
    },
    budget: {
      title: 'Ngân sách',
      short: 'Ngân sách',
      description: 'Vai trò được duyệt chứng từ làm vượt ngân sách.',
    },
    foreign: {
      title: 'Ngoại tệ',
      short: 'Ngoại tệ',
      description: 'Tài khoản ghi lãi lỗ tỷ giá, đánh giá lại tự động và sổ tài chính mặc định.',
    },
    general: {
      title: 'Thông tin chung',
      short: 'Thông tin chung',
      description:
        'Tên và mã số thuế in trên chứng từ; tiền tệ và trung tâm chi phí mặc định.',
    },
    credit: {
      title: 'Công nợ',
      short: 'Công nợ',
      description:
        'Tài khoản và hạn mức dùng khi khách hàng, nhà cung cấp không có cài đặt riêng.',
    },
    income: {
      title: 'Doanh thu và chi phí',
      short: 'Doanh thu và chi phí',
      description:
        'Tài khoản mặc định khi mặt hàng, nhóm hàng không đặt tài khoản riêng.',
    },
    money: {
      title: 'Tiền',
      short: 'Tiền',
      description:
        'Tài khoản điền sẵn ở chứng từ thanh toán và phiếu thu, chi.',
    },
    rounding: {
      title: 'Làm tròn',
      short: 'Làm tròn',
      description:
        'Nơi ghi phần lẻ khi tổng Nợ và tổng Có lệch vài đồng vì làm tròn.',
    },
    advance: {
      title: 'Trả trước và đối trừ',
      short: 'Trả trước, đối trừ',
      description:
        'Cách ghi tiền khách trả trước, tiền trả trước cho người bán và ngày ghép tiền vào hoá đơn.',
    },
  },
  /** The label of a row: the field's name without the word "mặc định" every row would repeat. */
  labels: {
    defaultDeferredRevenueAccount: 'Tài khoản doanh thu chờ phân bổ',
    defaultDeferredExpenseAccount: 'Tài khoản chi phí chờ phân bổ',
    accumulatedDepreciationAccount: 'Tài khoản hao mòn luỹ kế',
    depreciationExpenseAccount: 'Tài khoản chi phí khấu hao',
    depreciationCostCenter: 'Trung tâm chi phí khấu hao',
    capitalWorkInProgressAccount: 'Tài khoản xây dựng cơ bản dở dang',
    assetReceivedButNotBilled: 'Tài khoản tài sản nhận chưa có hoá đơn',
    disposalGainAccount: 'Tài khoản thu nhập thanh lý (711)',
    disposalLossAccount: 'Tài khoản chi phí thanh lý (811)',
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
    defaultAdvanceReceivedAccount: 'Tài khoản người mua trả tiền trước',
    defaultAdvancePaidAccount: 'Tài khoản trả trước cho người bán',
  },
  hints: {
    defaultDeferredRevenueAccount: 'Giữ tiền đã thu trước cho dịch vụ chưa cung cấp, tới khi được phân bổ vào doanh thu.',
    defaultDeferredExpenseAccount: 'Giữ tiền đã trả trước cho dịch vụ chưa dùng, tới khi được phân bổ vào chi phí.',
    accumulatedDepreciationAccount: 'Nhóm tài sản không đặt riêng thì lấy tài khoản này (214).',
    depreciationExpenseAccount: 'Nhóm tài sản không đặt riêng thì lấy tài khoản này (6274, 6414…).',
    depreciationCostCenter: 'Trung tâm chi phí chịu khấu hao khi thẻ tài sản không đặt riêng.',
    capitalWorkInProgressAccount: 'Giữ chi phí xây dựng, lắp đặt tài sản chưa đưa vào dùng (241).',
    assetReceivedButNotBilled: 'Giữ giá trị tài sản đã nhận mà hoá đơn chưa về.',
    disposalGainAccount: 'Ghi phần thu về khi thanh lý, nhượng bán tài sản.',
    disposalLossAccount: 'Ghi giá trị còn lại của tài sản khi thanh lý, nhượng bán.',
    exceptionBudgetApproverRole: 'Người giữ vai trò này vẫn duyệt được chứng từ làm vượt ngân sách đặt "Dừng"; họ chỉ nhận cảnh báo.',
    exchangeGainAccount: 'Gốc Doanh thu hoặc Chi phí. Ghi lãi khi thu, trả tiền ở tỷ giá khác tỷ giá hoá đơn.',
    exchangeLossAccount: 'Gốc Doanh thu hoặc Chi phí. Ghi lỗ khi thu, trả tiền ở tỷ giá khác tỷ giá hoá đơn.',
    unrealizedExchangeGainLossAccount: 'Gốc Doanh thu hoặc Chi phí. Ghi chênh lệch khi đánh giá lại số dư cuối kỳ.',
    defaultFinanceBook: 'Báo cáo chọn sổ này khi người xem chưa chọn sổ nào.',
    autoExchangeRateRevaluation: 'Cuối mỗi kỳ hệ thống tự lập phiếu đánh giá lại các số dư ngoại tệ.',
    autoErrFrequency: 'Chu kỳ của lần tự lập: hằng ngày, tuần hoặc tháng.',
    submitErrJv: 'Bật thì phiếu kế toán của lần đánh giá lại tự lập được duyệt luôn.',
    companyName: 'In trên mọi chứng từ.',
    taxId: 'In trên hoá đơn và báo cáo thuế.',
    defaultCurrency: 'Tiền tệ ghi sổ. Chứng từ bằng tiền khác được quy đổi về tiền này.',
    costCenter: 'Dùng khi chứng từ không chọn trung tâm chi phí.',
    defaultReceivableAccount: 'Tài khoản chi tiết loại Phải thu, gốc Tài sản.',
    defaultPayableAccount: 'Tài khoản chi tiết loại Phải trả, gốc Nợ phải trả.',
    creditLimit:
      'Dùng khi khách chưa có hạn mức riêng. Để trống là không giới hạn.',
    paymentTerms: 'Lịch trả tiền mặc định của hoá đơn.',
    defaultIncomeAccount: 'Tài khoản chi tiết gốc Doanh thu.',
    defaultExpenseAccount: 'Tài khoản chi tiết gốc Chi phí.',
    defaultDiscountAccount: 'Gốc Chi phí. Khoản giảm khi khách trả sớm.',
    writeOffAccount: 'Gốc Chi phí. Ghi phần nợ không đòi được.',
    bankChargesAccount: 'Gốc Chi phí. Phí ngân hàng thu khi chuyển tiền.',
    defaultCashAccount: 'Tài khoản chi tiết loại Tiền mặt.',
    defaultBankAccount: 'Tài khoản chi tiết loại Ngân hàng.',
    roundOffAccount: 'Gốc Doanh thu hoặc Chi phí.',
    roundOffCostCenter: 'Trung tâm chi phí chịu phần làm tròn.',
    roundOffForOpening: 'Loại Làm tròn đầu kỳ, gốc Nợ phải trả.',
    bookAdvancePaymentsInSeparatePartyAccount:
      'Bật thì tiền trả trước không trừ thẳng vào phải thu, phải trả mà nằm ở tài khoản riêng tới khi đối trừ.',
    defaultAdvanceReceivedAccount: 'Loại Phải thu, gốc Nợ phải trả.',
    defaultAdvancePaidAccount: 'Loại Phải trả, gốc Tài sản.',
    reconcileOnAdvancePaymentDate:
      'Đối trừ theo ngày trả trước, không theo ngày hoá đơn.',
    reconciliationTakesEffectOn: 'Ngày ghi bút toán khi ghép tiền vào hoá đơn.',
  },
  revealAdvance: 'Hiện vì đang bật “Ghi tiền trả trước vào tài khoản riêng”.',
  currencyName: 'Đồng Việt Nam',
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
  footerIndex:
    '{{count}} ô. Ngày khoá sổ ở tab Khoá sổ, mẫu sơ đồ ở tab Sơ đồ tài khoản.',
};

export const settings = {
  groupDescriptions: {
    deferred: 'Cách ghi tự động doanh thu, chi phí trả trước vào từng kỳ.',
    assets: 'Cách chạy việc tính khấu hao hằng tháng và người được báo khi việc lỗi.',
    currency: 'Tỷ giá cũ và ngày ghi lãi lỗ tỷ giá.',
    subscription:
      'Khi nào thuê bao bị coi là chưa trả và cách tính tiền khi đổi gói giữa kỳ.',
    bank: 'Khớp giao dịch ngân hàng với chứng từ trong sổ: khớp đối tác, quy tắc và chuyển khoản.',
    invoicing: 'Kiểm tra khi lập, huỷ hoá đơn và khi ghi sổ.',
    taxes: 'Thuế được thêm vào chứng từ thế nào và làm tròn ra sao.',
    credit: 'Ai được vượt hạn mức công nợ và có chặn khách nợ quá hạn không.',
    reports: 'Cách ghi sổ cái và cách đọc báo cáo.',
    reconcile: 'Tự đối trừ thanh toán và hoá đơn trong nền.',
  },
  groupShort: {
    deferred: 'Phân bổ nhiều kỳ',
    assets: 'Tài sản cố định',
    currency: 'Ngoại tệ',
    subscription: 'Thuê bao',
    bank: 'Đối chiếu ngân hàng',
    reconcile: 'Đối trừ tự động',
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
  roundingMethod: {
    label: 'Cách làm tròn số tiền',
    hint: 'Cách làm tròn khi tính thuế, chiết khấu và các số lẻ.',
    bankers: {
      label: 'Làm tròn về số chẵn gần nhất',
      description: 'Số lẻ đúng một nửa làm tròn về chữ số chẵn: 2,5 thành 2.',
    },
    commercial: {
      label: 'Làm tròn thương mại',
      description: 'Số lẻ đúng một nửa luôn làm tròn lên: 2,5 thành 3.',
    },
  },
  revealOverdue: 'Hiện vì đang bật “Chặn hoá đơn bán khi khách nợ quá hạn”.',
  ageing: {
    label: 'Khoảng tuổi nợ mặc định',
    hint: 'Các mốc ngày tăng dần, dùng ở báo cáo tuổi nợ.',
    mark: 'Mốc {{n}}',
    add: '+ Mốc',
    remove: 'Bỏ mốc {{n}}',
    first: '0 đến {{to}}',
    between: '{{from}} đến {{to}}',
    over: 'trên {{from}} ngày',
    invalid:
      'Các mốc phải là số ngày tăng dần, ví dụ 30, 60, 90, 120. Mốc {{n}} chưa lớn hơn mốc trước.',
    empty: 'Nhập ít nhất một mốc.',
  },
  deferredBasis: {
    days: { label: 'Số ngày', description: 'Mỗi tháng nhận phần theo số ngày dịch vụ nằm trong tháng đó.' },
    months: { label: 'Số tháng', description: 'Mỗi tháng nhận phần bằng nhau, tính theo số tháng của kỳ dịch vụ.' },
  },
  postingDate: {
    invoice: { label: 'Ngày hoá đơn', description: 'Phiếu lãi lỗ lấy ngày của hoá đơn.' },
    payment: { label: 'Ngày thanh toán', description: 'Phiếu lãi lỗ lấy ngày của phiếu thanh toán.' },
    reconciliationDate: { label: 'Ngày đối trừ', description: 'Phiếu lãi lỗ lấy ngày đối trừ.' },
  },
  revealStale: 'Hiện vì đang tắt “Cho dùng tỷ giá cũ”.',
  revealSubmitJournal: 'Hiện vì đang bật “Ghi qua phiếu kế toán”.',
  remarksUnit: 'ký tự',
  secondsUnit: 'giây',
  minutesUnit: 'phút',
  queueUnit: 'phiếu',
  daysUnit: 'ngày',
  immutable: {
    title: 'Bật sổ bất biến?',
    body: 'Từ giờ huỷ chứng từ không xoá bút toán cũ mà thêm bút toán đảo vào ngày huỷ. Tắt lại sau này không đổi các bút toán đã ghi, nhưng sổ sẽ không còn giữ nguyên dấu vết cho các chứng từ huỷ về sau.',
    keep: 'Chưa bật',
    ok: 'Bật sổ bất biến',
  },
  labels: {
    allowStale: 'Cho dùng tỷ giá cũ',
    staleDays: 'Số ngày tỷ giá được coi là cũ',
    exchangeGainLossPostingDate: 'Ngày ghi lãi lỗ tỷ giá',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: 'Cho hoá đơn nhiều tiền tệ trên một tài khoản đối tác',
    subscriptionGracePeriod: 'Số ngày gia hạn sau hạn thanh toán',
    subscriptionCancelAfterGrace: 'Huỷ thuê bao khi quá thời gian gia hạn',
    automaticallyProcessDeferredAccountingEntry: 'Tự ghi các kỳ phân bổ đã đến hạn',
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
    allowStale: 'Bật thì chứng từ lấy tỷ giá đã lưu gần nhất không muộn hơn ngày của nó, cũ đến đâu cũng được.',
    staleDays: 'Tỷ giá cũ hơn số ngày này bị bỏ qua. Nguồn tỷ giá ngoài, nếu bật, được hỏi lại.',
    exchangeGainLossPostingDate: 'Chỉ áp cho thanh toán thường.',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: 'Cho lập hoá đơn ngoại tệ vào tài khoản phải thu, phải trả bằng tiền công ty của đối tác.',
    subscriptionGracePeriod:
      'Thuê bao thành chưa trả khi hoá đơn quá hạn quá số ngày này, từ 0 đến 365.',
    subscriptionCancelAfterGrace:
      'Khi bật, thuê bao chưa trả quá thời gian gia hạn thì tự huỷ thay vì để chưa trả.',
    automaticallyProcessDeferredAccountingEntry: 'Bật thì hết mỗi tháng hệ thống tự ghi kỳ vừa qua; tắt thì kế toán lập chứng từ “Chạy phân bổ”.',
    bookDeferredEntriesBasedOn: 'Cách chia số tiền của hoá đơn ra từng tháng của kỳ dịch vụ.',
    bookDeferredEntriesViaJournalEntry: 'Bật thì mỗi kỳ là một phiếu kế toán; tắt thì ghi thẳng vào sổ cái, dưới hoá đơn.',
    submitJournalEntries: 'Bật thì phiếu kế toán phân bổ được duyệt luôn; tắt thì để nháp cho kế toán xem.',
    bookAssetDepreciationEntryAutomatically: 'Bật thì hết mỗi tháng hệ thống tự ghi khấu hao của mọi thẻ tài sản; tắt thì kế toán chạy bằng tay.',
    calculateDeprUsingTotalDays: 'Bật thì tiền khấu hao mỗi kỳ chia theo số ngày thực của kỳ; tắt thì chia đều theo tháng.',
    roleToNotifyOnDepreciationFailure: 'Người giữ vai trò này nhận thông báo khi việc ghi khấu hao tự động lỗi.',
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
    defaultAgeingRange: 'Các mốc ngày tăng dần, dùng ở báo cáo tuổi nợ.',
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
  },
};

/** The refusals of a save that this page says in its own words (they name the catalog to go to). */
export const refusals = {
  ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID:
    'Mẫu này đã bị tắt hoặc xoá ở danh mục Mẫu điều khoản thanh toán, nên chưa lưu được. Chọn mẫu khác hoặc bỏ chọn.',
};

export const search = {
  keywords: {
    exchangeGainAccount: 'tỷ giá, lãi, 515, ngoại tệ',
    exchangeLossAccount: 'tỷ giá, lỗ, 635, ngoại tệ',
    unrealizedExchangeGainLossAccount: 'tỷ giá, đánh giá lại, chưa thực hiện, 4131',
    defaultFinanceBook: 'sổ tài chính, sổ mặc định',
    autoExchangeRateRevaluation: 'tỷ giá, đánh giá lại, tự động, cuối kỳ',
    autoErrFrequency: 'tỷ giá, đánh giá lại, tần suất',
    submitErrJv: 'tỷ giá, đánh giá lại, duyệt',
    allowStale: 'tỷ giá, cũ, ngoại tệ',
    staleDays: 'tỷ giá, cũ, số ngày',
    exchangeGainLossPostingDate: 'tỷ giá, lãi lỗ, ngày ghi',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: 'ngoại tệ, tài khoản đối tác, phải thu',
    subscriptionGracePeriod: 'thuê bao, gia hạn, chưa trả, quá hạn, số ngày',
    subscriptionCancelAfterGrace: 'thuê bao, huỷ tự động, gia hạn, chưa trả',
    automaticallyProcessDeferredAccountingEntry: 'phân bổ, trả trước, doanh thu chờ phân bổ, tự động, chi phí trả trước',
    bookDeferredEntriesBasedOn: 'phân bổ, ngày, tháng, chia kỳ',
    bookDeferredEntriesViaJournalEntry: 'phân bổ, phiếu kế toán, bút toán',
    submitJournalEntries: 'phân bổ, phiếu kế toán, duyệt',
    bookAssetDepreciationEntryAutomatically: 'khấu hao, tự động, hằng tháng, tài sản',
    calculateDeprUsingTotalDays: 'khấu hao, số ngày, tổng ngày, tính theo ngày',
    roleToNotifyOnDepreciationFailure: 'khấu hao, lỗi, thông báo, vai trò',
    defaultDeferredRevenueAccount: 'phân bổ, doanh thu chờ phân bổ, nhận trước, 3387',
    defaultDeferredExpenseAccount: 'phân bổ, chi phí trả trước, 242, 142',
    accumulatedDepreciationAccount: 'khấu hao, hao mòn luỹ kế, 214, tài sản cố định',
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
    bookAdvancePaymentsInSeparatePartyAccount:
      'trả trước, ứng trước, đặt cọc, khách ứng',
    defaultAdvanceReceivedAccount: 'trả trước, ứng trước, đặt cọc',
    defaultAdvancePaidAccount: 'trả trước, ứng trước, đặt cọc',
    reconcileOnAdvancePaymentDate: 'đối trừ, cấn trừ, trả trước',
    reconciliationTakesEffectOn: 'đối trừ, cấn trừ, ngày hiệu lực',
    taxSource: 'thuế, VAT, GTGT, mẫu thuế',
    roundRowWiseTax: 'làm tròn, thuế, VAT',
    bookTaxDiscountLoss: 'thuế, chiết khấu, trả sớm',
    roundingMethod: 'làm tròn, bankers, thương mại',
    creditController: 'công nợ, hạn mức, vượt hạn mức',
    enableOverdueBillingThreshold: 'công nợ, quá hạn, chặn bán, nợ xấu',
    roleAllowedToBypassOverdueBilling: 'công nợ, quá hạn, chặn bán',
    enableImmutableLedger: 'sổ bất biến, đảo bút toán, huỷ chứng từ',
    ignoreAccountClosingBalance:
      'kết chuyển, số dư đóng sổ, báo cáo, bảng cân đối thử',
    enableAccountingDimensions: 'chiều kế toán, phòng ban, dự án, chứng từ',
    disableIncludeDimensions: 'chiều kế toán, sổ cái, cột',
    pcvJobTimeout: 'kết chuyển, việc nền, thời gian chờ, giây',
    autoReconcilePayments: 'đối trừ tự động, ghép thanh toán, việc nền',
    autoReconciliationJobTrigger: 'đối trừ tự động, chu kỳ, phút',
    reconciliationQueueSize: 'đối trừ tự động, hàng chờ, số phiếu mỗi lần',
    enablePartyMatching: 'ngân hàng, đối tác, khớp, gợi ý',
    enableFuzzyMatching: 'ngân hàng, tên gần giống',
    automaticallyRunRulesOnUnreconciledTransactions:
      'ngân hàng, quy tắc, tự động, sao kê',
    transferMatchDays: 'ngân hàng, chuyển khoản, số ngày, khớp',
    repostAllowedTypes:
      'ghi lại sổ, repost, loại chứng từ, chiều, sửa sau duyệt',
    defaultAgeingRange: 'tuổi nợ, công nợ, quá hạn, báo cáo',
    accountsFrozenTillDate: 'khoá kỳ, đóng sổ, đóng kỳ, khoá sổ',
    roleAllowedForFrozenEntries: 'khoá kỳ, đóng sổ, kế toán trưởng',
    chartTemplate: 'sơ đồ, hệ thống tài khoản, nạp, mẫu, Thông tư',
  },
  tabs: {
    accountingCompany: 'Công ty',
    accountingAccountsSettings: 'Thiết lập',
    accountingChartLoader: 'Sơ đồ tài khoản',
    accountingClosing: 'Khoá sổ',
  },
  groups: {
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

/** "Giải thích bằng lời thường": what a row is for, what changing it does, an example with an amount. */
export const explain = {
  exchangeGainAccount: {
    use: 'Khi thu hoặc trả tiền ngoại tệ ở tỷ giá cao hơn tỷ giá hoá đơn (phải thu) hoặc thấp hơn (phải trả), phần lãi ghi vào tài khoản này.',
    example: 'Hoá đơn 100 USD ngày 11/11 tỷ giá 25.000; thu ngày 21/11 tỷ giá 26.000: lãi 100.000 ghi Có 515.',
  },
  exchangeLossAccount: {
    use: 'Khi thu hoặc trả tiền ngoại tệ ở tỷ giá bất lợi so với tỷ giá hoá đơn, phần lỗ ghi vào tài khoản này.',
    example: 'Hoá đơn 100 USD tỷ giá 25.000; thu ở tỷ giá 24.000: lỗ 100.000 ghi Nợ 635.',
  },
  unrealizedExchangeGainLossAccount: {
    use: 'Khi đánh giá lại số dư ngoại tệ cuối kỳ, phần chênh lệch chưa thực hiện ghi vào tài khoản này.',
    example: 'Còn phải thu 100 USD, tỷ giá cuối kỳ tăng từ 25.000 lên 26.000: chênh lệch 100.000 ghi vào đây.',
  },
  defaultFinanceBook: {
    use: 'Sổ tài chính mà các báo cáo dùng khi người xem chưa chọn sổ nào.',
    change: 'Báo cáo mở từ giờ lọc theo sổ này. Bút toán đã ghi không đổi.',
    example: 'Đặt “Sổ thuế”: sổ cái chi tiết mở ra chỉ gồm bút toán của sổ thuế và bút toán chưa gắn sổ.',
  },
  autoExchangeRateRevaluation: {
    use: 'Cuối mỗi kỳ hệ thống tự lập phiếu đánh giá lại tỷ giá cho các số dư ngoại tệ, theo tần suất bên dưới.',
    change: 'Từ kỳ kế tiếp hệ thống tự lập phiếu; phiếu đã lập không đổi.',
    example: 'Bật, hằng tháng: hết tháng 11 hệ thống lập phiếu đánh giá lại ngày 30/11.',
  },
  autoErrFrequency: {
    use: 'Chu kỳ của lần tự lập phiếu đánh giá lại: hằng ngày, hằng tuần hoặc hằng tháng.',
    change: 'Áp dụng từ kỳ tiếp theo. Mỗi kỳ chỉ lập một phiếu.',
    example: 'Hằng tuần: mỗi tuần một phiếu, ngày cuối tuần vừa qua.',
  },
  submitErrJv: {
    use: 'Bật thì phiếu kế toán của lần đánh giá lại tự lập được duyệt luôn; tắt thì để nháp cho kế toán xem.',
    change: 'Áp dụng cho lần tự lập kế tiếp. Phiếu đã lập không đổi.',
    example: 'Tắt: phiếu đánh giá lại nằm ở nháp tới khi kế toán trưởng duyệt.',
  },
  allowStale: {
    use: 'Bật thì chứng từ ngoại tệ lấy tỷ giá đã lưu gần nhất không muộn hơn ngày của nó, cũ đến đâu cũng được.',
    change: 'Áp dụng cho chứng từ lập từ giờ. Chứng từ đã lưu giữ tỷ giá của nó.',
    example: 'Tắt, 7 ngày: tỷ giá lưu cách đây 10 ngày bị bỏ qua và người lập phải nhập tỷ giá.',
  },
  staleDays: {
    use: 'Tỷ giá đã lưu cũ hơn số ngày này bị bỏ qua khi “Cho dùng tỷ giá cũ” đang tắt.',
    change: 'Áp dụng cho chứng từ lập từ giờ.',
    example: 'Đặt 3: ngày 20/11 không có tỷ giá, tỷ giá ngày 15/11 bị coi là cũ.',
  },
  exchangeGainLossPostingDate: {
    use: 'Ngày ghi của phiếu lãi lỗ tỷ giá khi thu, trả tiền: ngày hoá đơn, ngày thanh toán hoặc ngày đối trừ. Chỉ áp cho thanh toán thường.',
    change: 'Áp dụng cho phiếu lãi lỗ lập từ giờ.',
    example: 'Ngày thanh toán: thu ngày 21/11 thì phiếu lãi lỗ ghi ngày 21/11.',
  },
  allowMultiCurrencyInvoicesAgainstSinglePartyAccount: {
    use: 'Cho lập hoá đơn ngoại tệ vào tài khoản phải thu hoặc phải trả bằng tiền công ty của đối tác.',
    change: 'Áp dụng cho hoá đơn lập từ giờ. Hoá đơn đã lưu không đổi.',
    example: 'Bật: hoá đơn 100 USD ghi vào tài khoản 131 bằng VND của khách.',
  },
  accountChange,
  costCenter: {
    use: 'Mỗi khoản thu, chi được ghi vào một trung tâm chi phí (phòng ban, cửa hàng, dự án) để biết tiền của bộ phận nào. Ô này là nơi ghi khi người lập chứng từ không chọn.',
    change:
      'Chỉ chứng từ lập sau khi lưu dùng trung tâm chi phí mới. Chứng từ đã ghi sổ giữ nguyên.',
    example:
      'Hoá đơn bán 11.000.000 không chọn trung tâm chi phí: tiền được tính vào “Chính”.',
  },
  defaultReceivableAccount: {
    use: 'Ghi số tiền khách còn nợ sau mỗi hoá đơn bán. Báo cáo công nợ phải thu đọc từ tài khoản này.',
    example:
      'Bán hàng 11.000.000 cho Công ty An Phát, chưa thu tiền: Nợ 131 (phải thu) 11.000.000, Có 511 và 3331.',
  },
  defaultPayableAccount: {
    use: 'Ghi số tiền mình còn nợ nhà cung cấp sau mỗi hoá đơn mua. Báo cáo công nợ phải trả đọc từ tài khoản này.',
    example:
      'Mua hàng 5.500.000 của Công ty Bình Minh, chưa trả: Nợ 156 và 1331, Có 331 (phải trả) 5.500.000.',
  },
  creditLimit: {
    use: 'Số tiền nợ tối đa một khách được có. Khách nào chưa có hạn mức riêng thì lấy số này; để trống là không giới hạn.',
    change:
      'Áp dụng cho hoá đơn lập sau khi lưu, với khách chưa có hạn mức riêng. Khách đã có hạn mức riêng và hoá đơn đã lập không đổi.',
    example:
      'Hạn mức 500.000.000: khách đang nợ 480.000.000, lập thêm hoá đơn 40.000.000 thì vượt hạn mức; chỉ người có vai trò được vượt mới lập được.',
  },
  paymentTerms: {
    use: 'Lịch trả tiền điền sẵn khi lập hoá đơn: trả ngay bao nhiêu, phần còn lại trả sau bao nhiêu ngày.',
    change:
      'Hoá đơn lập sau khi lưu điền sẵn mẫu mới. Khách, nhà cung cấp đã có mẫu riêng và hoá đơn đã lập không đổi.',
    example:
      'Mẫu “Trả 50% khi đặt, 50% sau 30 ngày”: hoá đơn 10.000.000 có hai kỳ trả, 5.000.000 ngay và 5.000.000 sau 30 ngày.',
  },
  defaultIncomeAccount: {
    use: 'Ghi tiền bán hàng và cung cấp dịch vụ khi mặt hàng hoặc nhóm hàng không đặt tài khoản doanh thu riêng.',
    example:
      'Bán hàng 10.000.000 cộng thuế 1.000.000: Có 511 (doanh thu) 10.000.000, Có 3331 1.000.000.',
  },
  defaultExpenseAccount: {
    use: 'Ghi giá vốn của hàng đã bán khi mặt hàng hoặc nhóm hàng không đặt tài khoản giá vốn riêng.',
    example:
      'Xuất bán lô hàng vốn 6.000.000: Nợ 632 (giá vốn) 6.000.000, Có 156 (hàng hoá) 6.000.000.',
  },
  defaultDiscountAccount: {
    use: 'Ghi khoản giảm giá khi khách trả tiền sớm hơn hạn và được hưởng chiết khấu thanh toán.',
    example:
      'Hoá đơn 10.000.000, khách trả sớm được giảm 100.000: Nợ 635 (chiết khấu) 100.000, Có 131 100.000.',
  },
  writeOffAccount: {
    use: 'Ghi phần chênh lệch nhỏ khi cho khách bỏ phần nợ lẻ không đòi nữa (xoá nợ).',
    example:
      'Khách trả 9.999.000 cho hoá đơn 10.000.000, bỏ 1.000 lẻ: Nợ 811 (xoá nợ) 1.000, Có 131 1.000.',
  },
  bankChargesAccount: {
    use: 'Ghi phí ngân hàng thu khi chuyển tiền hoặc nhận tiền, điền sẵn ở dòng phí của chứng từ thanh toán.',
    example:
      'Chuyển trả nhà cung cấp 5.500.000, ngân hàng thu phí 22.000: Nợ 6427 (phí ngân hàng) 22.000, Có 112 22.000.',
  },
  defaultCashAccount: {
    use: 'Quỹ tiền mặt: điền sẵn khi hình thức thanh toán là tiền mặt.',
    example:
      'Khách trả tiền mặt 3.000.000: Nợ 111 (tiền mặt) 3.000.000, Có 131 3.000.000.',
  },
  defaultBankAccount: {
    use: 'Tài khoản tiền gửi ngân hàng: điền sẵn khi hình thức thanh toán là chuyển khoản.',
    example:
      'Khách chuyển khoản 11.000.000: Nợ 112 (tiền gửi ngân hàng) 11.000.000, Có 131 11.000.000.',
  },
  roundOffAccount: {
    use: 'Khi tổng Nợ và tổng Có của một bút toán lệch vài đồng vì làm tròn, phần lẻ ghi vào tài khoản này để bút toán cân.',
    example:
      'Thuế làm tròn khiến bên Có thiếu 2 đồng: Nợ 811 hoặc Có 711 ghi 2 đồng cho bút toán cân.',
  },
  roundOffCostCenter: {
    use: 'Trung tâm chi phí chịu phần lẻ làm tròn ở trên, để báo cáo theo trung tâm vẫn khớp.',
    change:
      'Chỉ dòng làm tròn của chứng từ lập sau khi lưu dùng trung tâm mới. Chứng từ đã ghi sổ giữ nguyên.',
    example:
      'Phần lẻ 2 đồng của một hoá đơn được tính vào trung tâm chi phí “Chính”.',
  },
  roundOffForOpening: {
    use: 'Khi nhập số dư đầu kỳ, tổng Nợ và tổng Có có thể chưa bằng nhau; phần chênh ghi vào tài khoản này để sổ cân từ đầu.',
    example:
      'Nhập số dư đầu kỳ Nợ 100.000.000 và Có 99.990.000: 10.000 chênh ghi vào tài khoản làm tròn đầu kỳ.',
  },
  bookAdvancePaymentsInSeparatePartyAccount: {
    use: 'Bật thì tiền khách trả trước hoặc mình trả trước cho người bán nằm ở tài khoản riêng, tới khi ghép vào hoá đơn mới trừ nợ. Tắt thì trừ thẳng vào phải thu, phải trả.',
    change:
      'Chỉ khoản trả trước ghi sau khi lưu theo cách mới. Khoản đã ghi giữ nguyên chỗ cũ; tắt rồi bật lại không đổi các bút toán đã có.',
    example:
      'Khách đặt cọc 20.000.000 chưa có hoá đơn: bật thì Nợ 112, Có 131 trả trước (tài khoản riêng) 20.000.000; tắt thì ghi thẳng Có 131.',
  },
  defaultAdvanceReceivedAccount: {
    use: 'Tài khoản giữ tiền khách đặt cọc, trả trước, cho tới khi ghép vào hoá đơn bán. Chỉ dùng khi bật ghi trả trước vào tài khoản riêng.',
    example:
      'Khách An Phát trả trước 20.000.000: Nợ 112 20.000.000, Có tài khoản “người mua trả tiền trước” 20.000.000.',
  },
  defaultAdvancePaidAccount: {
    use: 'Tài khoản giữ tiền mình trả trước cho người bán, cho tới khi ghép vào hoá đơn mua. Chỉ dùng khi bật ghi trả trước vào tài khoản riêng.',
    example:
      'Trả trước Công ty Bình Minh 10.000.000: Nợ tài khoản “trả trước cho người bán” 10.000.000, Có 112 10.000.000.',
  },
  reconcileOnAdvancePaymentDate: {
    use: 'Khi ghép khoản trả trước vào hoá đơn, bút toán đối trừ ghi theo ngày trả trước thay vì ngày hoá đơn.',
    change:
      'Chỉ những lần đối trừ làm sau khi lưu. Các lần đã đối trừ giữ nguyên ngày cũ.',
    example:
      'Trả trước ngày 05/10, hoá đơn ngày 20/10: bật thì đối trừ ghi ngày 05/10, tắt thì ghi theo ô “Ngày hiệu lực của đối trừ”.',
  },
  reconciliationTakesEffectOn: {
    use: 'Chọn ngày ghi bút toán khi ghép tiền trả trước vào hoá đơn: ngày trả trước, ngày cũ hơn trong hai ngày (hoá đơn, trả trước), hoặc ngày làm đối trừ.',
    change:
      'Chỉ những lần đối trừ làm sau khi lưu. Các lần đã đối trừ giữ nguyên.',
    example:
      'Trả trước ngày 05/10, hoá đơn ngày 20/10, đối trừ làm ngày 28/11: “ngày cũ nhất” ghi ngày 05/10, “ngày đối trừ” ghi ngày 28/11.',
  },
  checkSupplierInvoiceUniqueness: {
    use: 'Chặn nhập hai hoá đơn mua có cùng số hoá đơn của một nhà cung cấp, tránh ghi trùng một hoá đơn hai lần.',
    change:
      'Chỉ kiểm hoá đơn mua lưu sau khi bật. Hoá đơn đã nhập trùng từ trước không bị xoá.',
    example:
      'Công ty Bình Minh đã có hoá đơn số 0001234; nhập thêm hoá đơn mua số 0001234 của họ sẽ bị từ chối.',
  },
  unlinkPaymentOnCancellationOfInvoice: {
    use: 'Khi huỷ một hoá đơn, các khoản thanh toán đã ghép với nó được gỡ ra để ghép lại vào hoá đơn khác.',
    change:
      'Chỉ áp cho hoá đơn huỷ sau khi lưu. Tắt thì phải gỡ từng khoản trước khi huỷ.',
    example:
      'Khách đã trả 5.000.000 cho hoá đơn A. Huỷ A: khoản 5.000.000 trở lại thành tiền chưa ghép.',
  },
  confirmBeforeResettingPostingDate: {
    use: 'Một số chứng từ tự đổi ngày hạch toán về hôm nay. Bật thì hỏi lại trước, để không đổi nhầm ngày.',
    change:
      'Có hiệu lực ngay từ lần sửa chứng từ kế tiếp; không đổi gì ở chứng từ cũ.',
    example:
      'Hoá đơn lập ngày 20/10, hôm nay 28/11: hệ thống hỏi có đổi ngày hạch toán sang 28/11 không.',
  },
  enableDiscountsAndMargin: {
    use: 'Bật thì từng dòng hàng của chứng từ có thêm ô chiết khấu và biên lợi nhuận. Tắt cho gọn nếu không dùng.',
    change:
      'Chỉ đổi giao diện nhập từ giờ. Số liệu chiết khấu đã nhập vẫn giữ.',
    example:
      'Dòng hàng 2.000.000 chiết khấu 10%: thành tiền dòng là 1.800.000.',
  },
  enableDiscountAccounting: {
    use: 'Bật thì chiết khấu không bị trừ thẳng vào doanh thu của hoá đơn bán: doanh thu giữ đủ số tiền và chiết khấu được ghi Nợ vào tài khoản chiết khấu của dòng hàng hoặc của hoá đơn. Dòng hoặc hoá đơn không có tài khoản chiết khấu thì giữ cách cũ.',
    change:
      'Chỉ áp cho hoá đơn duyệt từ giờ. Hoá đơn đã duyệt giữ nguyên bút toán cho tới khi sửa tài khoản chiết khấu của nó.',
    example:
      'Dòng hàng 1.000.000, chiết khấu 100.000, có tài khoản chiết khấu: Có doanh thu 1.000.000, Nợ tài khoản chiết khấu 100.000 (thay vì Có doanh thu 900.000).',
  },
  previewMode: {
    use: 'Bật thì khi lưu nháp một chứng từ, hệ thống dựng thử bút toán và báo lỗi ngay (thiếu tài khoản, lệch Nợ Có…), nhưng chưa ghi sổ.',
    change:
      'Chỉ đổi cách kiểm lúc lưu nháp từ giờ. Không ghi hay sửa bút toán nào.',
    example:
      'Lưu nháp hoá đơn bán thiếu tài khoản doanh thu: báo lỗi ngay thay vì tới lúc ghi sổ mới biết.',
  },
  taxSource: {
    use: 'Khi lập chứng từ, hệ thống có thể tự thêm dòng thuế: theo mẫu thuế gắn với từng mặt hàng, theo một mẫu thuế bán hoặc mua chung cho cả chứng từ, hoặc để người lập tự nhập.',
    change:
      'Chỉ chứng từ lập sau khi lưu tự thêm thuế theo nguồn mới. Chứng từ đã lập giữ nguyên các dòng thuế.',
    example:
      'Mặt hàng A thuế 8%, mặt hàng B thuế 10%: chọn “theo mẫu thuế của mặt hàng” thì mỗi dòng mang thuế riêng; chọn “theo mẫu thuế bán” thì cả chứng từ dùng một thuế 10%.',
  },
  roundRowWiseTax: {
    use: 'Bật thì thuế của từng dòng được làm tròn rồi mới cộng; tắt thì cộng rồi làm tròn tổng thuế.',
    change:
      'Chỉ chứng từ tính thuế sau khi lưu. Chứng từ đã ghi sổ giữ nguyên.',
    example:
      'Hai dòng thuế 1.234,5 và 1.234,5: làm tròn từng dòng cho 1.235 + 1.235 = 2.470; cộng rồi làm tròn cho 2.469.',
  },
  bookTaxDiscountLoss: {
    use: 'Khi khách trả sớm và được giảm, phần giảm gồm cả tiền thuế. Bật thì tách phần giảm đó thành chiết khấu và phần thuế, thay vì ghi cả cục vào chiết khấu.',
    change: 'Chỉ áp cho bút toán ghi sau khi lưu. Bút toán đã ghi giữ nguyên.',
    example:
      'Giảm 110.000 gồm thuế 10.000: bật thì ghi 100.000 chiết khấu và 10.000 giảm thuế; tắt thì ghi 110.000 chiết khấu.',
  },
  creditController: {
    use: 'Người có vai trò này được lập hoá đơn bán dù khách đã vượt hạn mức công nợ. Người khác bị chặn.',
    change:
      'Có hiệu lực ngay từ lần lập hoá đơn kế tiếp; hoá đơn đã lập không đổi.',
    example:
      'Khách vượt hạn mức 500.000.000, vai trò “Kế toán trưởng” lập được hoá đơn, nhân viên bán hàng thì không.',
  },
  enableOverdueBillingThreshold: {
    use: 'Bật thì khách đang nợ quá hạn không được lập thêm hoá đơn bán, trừ người có vai trò được bỏ qua.',
    change:
      'Có hiệu lực ngay từ lần lập hoá đơn kế tiếp; hoá đơn đã lập không đổi.',
    example:
      'Khách An Phát còn nợ 8.000.000 quá hạn 45 ngày: lập hoá đơn bán mới cho họ bị chặn.',
  },
  roleAllowedToBypassOverdueBilling: {
    use: 'Người có vai trò này vẫn lập được hoá đơn bán cho khách nợ quá hạn, khi đang bật chặn nợ quá hạn.',
    change: 'Có hiệu lực ngay từ lần lập hoá đơn kế tiếp.',
    example:
      'Vai trò “Giám đốc” lập được hoá đơn cho khách nợ quá hạn; nhân viên khác thì bị chặn.',
  },
  showBalanceInCoa: {
    use: 'Bật thì cây tài khoản có thêm cột số dư hiện tại của từng tài khoản, tiện đối chiếu mà không phải mở báo cáo.',
    change: 'Chỉ đổi cách hiển thị cây tài khoản, không đổi số liệu.',
    example: 'Cây tài khoản hiện “111 Tiền mặt, 45.000.000” ngay trên dòng.',
  },
  mergeSimilarAccountHeads: {
    use: 'Khi ghi sổ, các dòng cùng một tài khoản được gộp thành một dòng, sổ cái gọn hơn. Chỉ áp cho phiếu kế toán và chứng từ thanh toán.',
    change: 'Chỉ bút toán ghi sau khi lưu. Bút toán đã ghi giữ nguyên.',
    example:
      'Phiếu có hai dòng Nợ 111 mỗi dòng 1.000.000: bật thì sổ ghi một dòng Nợ 111 2.000.000.',
  },
  ignoreIsOpeningCheckForReporting: {
    use: 'Dành cho dữ liệu cũ: báo cáo bỏ qua cờ “đầu kỳ” của các bút toán đã nhập trước đây, coi như bút toán thường.',
    change: 'Chỉ đổi cách báo cáo đọc dữ liệu, không sửa bút toán nào.',
    example:
      'Bút toán số dư đầu năm có cờ “đầu kỳ”: bật thì báo cáo vẫn tính nó như bút toán thường trong kỳ.',
  },
  enableImmutableLedger: {
    use: 'Sổ bất biến: huỷ chứng từ không xoá bút toán cũ mà thêm bút toán đảo vào ngày huỷ, nên mọi dấu vết đều còn trong sổ.',
    change:
      'Sổ bất biến: bật rồi thì huỷ chứng từ không xoá bút toán cũ mà thêm bút toán đảo vào ngày huỷ; tắt lại không đổi các bút toán đã ghi.',
    example:
      'Huỷ hoá đơn ngày 20/10 vào ngày 28/11: sổ giữ bút toán ngày 20/10 và thêm bút toán đảo ngày 28/11.',
  },
  roundingMethod: {
    use: 'Quy tắc làm tròn số lẻ khi tính thuế, chiết khấu và tổng chứng từ: về số chẵn gần nhất (kiểu ngân hàng) hoặc thương mại (nửa thì lên).',
    change:
      'Chỉ chứng từ tính sau khi lưu. Chứng từ đã ghi sổ giữ nguyên số tiền.',
    example:
      'Số 2,5: làm tròn kiểu ngân hàng thành 2, thương mại thành 3; số 3,5 thì cả hai thành 4.',
  },
  defaultAgeingRange: {
    use: 'Chia nợ theo tuổi trong báo cáo công nợ: nợ chưa quá 30 ngày, 31 đến 60 ngày… Các mốc là số ngày, tăng dần.',
    change:
      'Chỉ đổi cách chia cột của báo cáo tuổi nợ từ giờ. Không đổi số nợ.',
    example:
      'Mốc 30, 60, 90, 120: khoản nợ quá hạn 45 ngày nằm ở cột “31 đến 60”.',
  },
  generalLedgerRemarksLength: {
    use: 'Số ký tự ghi chú hiện ở mỗi dòng sổ cái; ghi chú dài hơn bị cắt khi hiển thị. 0 là không giới hạn.',
    change: 'Chỉ đổi cách hiển thị sổ cái; ghi chú vẫn lưu đầy đủ.',
    example: 'Đặt 50: ghi chú dài 120 ký tự hiện 50 ký tự đầu ở sổ cái.',
  },
  receivablePayableRemarksLength: {
    use: 'Số ký tự ghi chú hiện ở mỗi dòng sổ công nợ; ghi chú dài hơn bị cắt khi hiển thị. 0 là không giới hạn.',
    change: 'Chỉ đổi cách hiển thị sổ công nợ; ghi chú vẫn lưu đầy đủ.',
    example: 'Đặt 0: sổ công nợ hiện đủ ghi chú, dài bao nhiêu cũng hiện hết.',
  },
  ignoreAccountClosingBalance: {
    use: 'Báo cáo số dư thường đọc số dư đóng sổ của phiếu kết chuyển gần nhất rồi cộng phần sau đó. Bật thì báo cáo đọc lại toàn bộ sổ cái.',
    change:
      'Chỉ đổi cách báo cáo đọc dữ liệu: chậm hơn trên sổ lớn, không sửa bút toán hay số dư nào.',
    example:
      'Đã kết chuyển đến 31/12: bật thì bảng cân đối thử tính lại số đầu kỳ từ mọi bút toán trước 01/01.',
  },
  enableAccountingDimensions: {
    use: 'Các chiều kế toán (phòng ban, khu vực...) là cột thêm trên chứng từ. Bật thì form chứng từ hiện ô chiều và dự án.',
    change:
      'Chỉ bật tắt ô nhập trên form; chiều đã ghi trên chứng từ và sổ cái không mất.',
    example:
      'Bật: hoá đơn bán có nhóm "Chiều kế toán" để chọn phòng ban và dự án.',
  },
  disableIncludeDimensions: {
    use: 'Sổ cái chi tiết mặc định không hiện cột chiều và dự án.',
    change: 'Chỉ đổi mặc định của màn hình báo cáo, không đổi số liệu.',
    example:
      'Bật: sổ cái mở ra gọn; công tắc "Hiện cột chiều" trong bộ lọc bật lại.',
  },
  pcvJobTimeout: {
    use: 'Mỗi ngày của kỳ kết chuyển là một việc nền. Việc nào chạy quá số giây này mà chưa xong thì coi như tiến trình đã chết và được nhận lại.',
    change:
      'Chỉ áp cho các lần chạy sau. Đặt quá nhỏ thì ngày chạy lâu bị chạy lại hai lần.',
    example:
      'Đặt 3600: một ngày đang chạy quá 1 giờ được tiến trình khác nhận lại.',
  },
  autoReconcilePayments: {
    use: 'Thanh toán và hoá đơn được ghép tự động mà không ai bấm nút Đối trừ, trên các phiếu đã có người duyệt.',
    change:
      'Có hiệu lực từ lần quét kế tiếp. Phiếu đang chạy vẫn chạy tiếp; tắt chỉ chặn khởi chạy mới.',
    example:
      'Bật: phiếu đối trừ tự động của một khách đã duyệt sẽ tự chạy trong chu kỳ quét.',
  },
  autoReconciliationJobTrigger: {
    use: 'Hệ thống tìm các phiếu đối trừ đã duyệt còn chờ và khởi chạy chúng.',
    change: 'Áp dụng từ lần quét kế tiếp.',
    example: 'Đặt 15: phiếu chờ sẽ khởi chạy trong vòng 15 phút sau khi duyệt.',
  },
  reconciliationQueueSize: {
    use: 'Mỗi lần quét chỉ khởi chạy tối đa bấy nhiêu phiếu chờ; phần còn lại đợi lần sau.',
    change: 'Áp dụng từ lần quét kế tiếp. Số lớn làm máy chủ nặng hơn.',
    example: 'Đặt 5: 12 phiếu chờ sẽ chạy qua ba lần quét.',
  },
  enablePartyMatching: {
    use: 'Gợi ý của một giao dịch ngân hàng đặt chứng từ cùng đối tác lên đầu, nên khoản tiền khách hàng có tên trong sao kê chuyển vào hiện trên cùng.',
    change: 'Có hiệu lực từ lần gợi ý sau. Giao dịch đã khớp không đổi.',
    example:
      'Bật: khoản nộp vào của khách hàng có tên trong sao kê hiện phiếu thu của khách đó trước.',
  },
  enableFuzzyMatching: {
    use: 'Tên đối tác trong sao kê được so với khách hàng và nhà cung cấp theo tên gần giống khi không có tên khớp đúng.',
    change:
      'Có hiệu lực từ lần gợi ý sau. Có thể hiện thêm chứng từ, nên cần xem lại đối tác.',
    example: "Bật: 'CTY ABC' trong sao kê có thể gợi ra 'Công ty ABC'.",
  },
  automaticallyRunRulesOnUnreconciledTransactions: {
    use: 'Ngay sau khi nhập sao kê, các quy tắc tự chạy trên những giao dịch chưa khớp của nó.',
    change: 'Có hiệu lực từ lần nhập sau. Tắt đi nếu muốn tự bấm Chạy quy tắc.',
    example:
      "Bật: dòng sao kê 'phí duy trì tài khoản' được khớp với phí ngân hàng mà không phải bấm.",
  },
  subscriptionGracePeriod: {
    use: 'Hoá đơn của thuê bao quá hạn bao nhiêu ngày thì thuê bao chuyển sang chưa trả.',
    change:
      'Có hiệu lực từ lần hệ thống quét thuê bao sau. Trạng thái đã có không đổi ngay.',
    example:
      'Đặt 3: hoá đơn hạn ngày 10 thì tới hết ngày 13 thuê bao vẫn đang hoạt động.',
  },
  subscriptionCancelAfterGrace: {
    use: 'Thuê bao chưa trả quá thời gian gia hạn sẽ tự huỷ thay vì ở lại trạng thái chưa trả.',
    change: 'Có hiệu lực từ lần quét sau. Thuê bao đã huỷ khởi động lại được.',
    example:
      'Bật: thuê bao chưa trả quá 3 ngày gia hạn tự huỷ, không lập hoá đơn kỳ sau.',
  },
  exceptionBudgetApproverRole: {
    use: 'Người giữ vai trò này vẫn duyệt được chứng từ làm vượt ngân sách đặt "Dừng"; những người khác bị chặn.',
    change: 'Áp dụng ngay cho chứng từ duyệt từ giờ. Chứng từ đã duyệt không đổi.',
    example: 'Chọn vai trò Kế toán trưởng: ngân sách chi phí văn phòng đặt "Dừng" còn 5.000.000, hoá đơn 6.000.000 vẫn được kế toán trưởng duyệt, kèm cảnh báo.',
  },
  defaultDeferredRevenueAccount: {
    use: 'Tài khoản nợ phải trả giữ khoản tiền đã thu trước cho dịch vụ chưa cung cấp, tới khi được phân bổ vào doanh thu. Dòng hoá đơn bán có bật phân bổ mà mặt hàng và nhóm hàng không đặt tài khoản riêng thì lấy tài khoản này.',
    example: 'Hoá đơn bán dịch vụ 12 tháng giá 36.000.000: Có 3387 (doanh thu chờ phân bổ) 36.000.000; mỗi tháng chuyển Nợ 3387, Có 511 phần 3.000.000.',
  },
  defaultDeferredExpenseAccount: {
    use: 'Tài khoản tài sản giữ khoản đã trả trước cho dịch vụ chưa dùng, tới khi được phân bổ vào chi phí. Dòng hoá đơn mua có bật phân bổ mà mặt hàng và nhóm hàng không đặt tài khoản riêng thì lấy tài khoản này.',
    example: 'Hoá đơn mua bảo hiểm 12 tháng giá 12.000.000: Nợ 242 (chi phí trả trước) 12.000.000; mỗi tháng chuyển Nợ 642, Có 242 phần 1.000.000.',
  },
  accumulatedDepreciationAccount: {
    use: 'Tài khoản hao mòn luỹ kế (214) của công ty. Nhóm tài sản không đặt tài khoản riêng thì thẻ lấy tài khoản này.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Khấu hao tháng 11 của máy cắt 1.000.000: Có 214 1.000.000.',
  },
  depreciationExpenseAccount: {
    use: 'Tài khoản chi phí khấu hao (6274, 6414, 642) của công ty, dùng khi nhóm tài sản không đặt riêng.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Khấu hao 1.000.000 của máy ở xưởng: Nợ 6274 1.000.000.',
  },
  depreciationCostCenter: {
    use: 'Trung tâm chi phí nhận chi phí khấu hao khi thẻ tài sản không đặt riêng.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Thẻ không chọn trung tâm chi phí: khấu hao ghi vào trung tâm này.',
  },
  capitalWorkInProgressAccount: {
    use: 'Tài khoản xây dựng cơ bản dở dang (241), giữ chi phí tài sản chưa đưa vào dùng.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Mua máy 60.000.000 nhưng chưa lắp xong: Nợ 241 60.000.000; lắp xong chuyển sang 211.',
  },
  assetReceivedButNotBilled: {
    use: 'Tài khoản giữ giá trị tài sản đã nhận khi hoá đơn mua chưa về.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Nhận máy trước, hoá đơn về sau: giá trị máy nằm ở tài khoản này tới khi có hoá đơn.',
  },
  disposalGainAccount: {
    use: 'Tài khoản thu nhập khác (711) ghi phần thu về khi thanh lý, nhượng bán tài sản. ERPNext chỉ có một tài khoản lãi lỗ thanh lý; Thông tư 99 tách 711 và 811.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Bán máy còn lại 10.000.000 được 12.000.000: Có 711 12.000.000.',
  },
  disposalLossAccount: {
    use: 'Tài khoản chi phí khác (811) ghi giá trị còn lại của tài sản khi thanh lý, nhượng bán.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Bán máy còn lại 10.000.000 được 12.000.000: Nợ 811 10.000.000.',
  },
  bookAssetDepreciationEntryAutomatically: {
    use: 'Bật thì hết mỗi tháng hệ thống tự ghi khấu hao của mọi thẻ tài sản đến hạn; tắt thì kế toán tự ghi từng kỳ ở lịch khấu hao.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Bật: sang ngày 1/12 hệ thống ghi khấu hao tháng 11 của mọi thẻ.',
  },
  calculateDeprUsingTotalDays: {
    use: 'Bật thì tiền khấu hao mỗi kỳ chia theo số ngày thực của kỳ; tắt thì chia đều.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Tài sản 36.000.000 khấu hao 36 tháng: tắt, mỗi tháng 1.000.000; bật, tháng 31 ngày nhận nhiều hơn tháng 30 ngày.',
  },
  roleToNotifyOnDepreciationFailure: {
    use: 'Vai trò được báo khi việc ghi khấu hao tự động lỗi ở một thẻ tài sản.',
    change: 'Áp dụng cho thẻ tài sản lập từ giờ. Thẻ đã có không đổi.',
    example: 'Chọn vai trò Kế toán trưởng: họ nhận thông báo khi thẻ TS-2026-00005 không ghi được khấu hao.',
  },
  automaticallyProcessDeferredAccountingEntry: {
    use: 'Bật thì hết mỗi tháng hệ thống tự lập chứng từ “Chạy phân bổ” cho tháng vừa qua và ghi các kỳ đã đến hạn; tắt thì chỉ ghi khi kế toán lập chứng từ “Chạy phân bổ” hoặc bấm “Chạy ngay”.',
    change: 'Áp dụng từ lần quét kế tiếp. Các kỳ đã ghi không đổi.',
    example: 'Bật: sang ngày 1/12 hệ thống ghi kỳ tháng 11 của mọi hoá đơn còn kỳ chưa ghi.',
  },
  bookDeferredEntriesBasedOn: {
    use: 'Cách chia số tiền của một dòng hoá đơn ra từng tháng của kỳ dịch vụ: theo số ngày dịch vụ nằm trong tháng, hoặc chia đều theo số tháng.',
    change: 'Áp dụng cho các kỳ ghi từ giờ. Kỳ đã ghi không đổi.',
    example: 'Dịch vụ 36.000.000 từ 1/1 đến 31/12: theo ngày, tháng 1 nhận 3.057.534 (31 ngày trên 365); theo tháng, mỗi tháng nhận 3.000.000.',
  },
  bookDeferredEntriesViaJournalEntry: {
    use: 'Bật thì mỗi kỳ phân bổ thành một phiếu kế toán nằm trong danh sách phiếu; tắt thì ghi thẳng vào sổ cái, gắn với hoá đơn.',
    change: 'Áp dụng cho các kỳ ghi từ giờ. Kỳ đã ghi giữ cách ghi cũ.',
    example: 'Bật: kỳ tháng 1 của hoá đơn là phiếu kế toán Nợ 3387, Có 511 để kế toán mở xem.',
  },
  submitJournalEntries: {
    use: 'Chỉ có khi “Ghi qua phiếu kế toán” đang bật. Bật thì phiếu phân bổ được duyệt luôn, tắt thì để nháp cho kế toán xem rồi duyệt.',
    change: 'Áp dụng cho phiếu lập từ giờ. Phiếu đã lập không đổi.',
    example: 'Tắt: phiếu kỳ tháng 1 nằm ở nháp, doanh thu chưa lên báo cáo tới khi kế toán duyệt.',
  },
  subscriptionProrate: {
    use: 'Khi thuê bao đổi gói giữa kỳ, tiền của gói mới tính theo phần kỳ còn lại thay vì cả kỳ.',
    change: 'Có hiệu lực từ lần đổi gói sau. Hoá đơn đã lập không đổi.',
    example:
      'Bật: đổi gói khi còn nửa kỳ thì hoá đơn tính nửa giá của gói mới.',
  },
  transferMatchDays: {
    use: 'Chuyển khoản là cùng một số tiền rời tài khoản này và vào tài khoản kia. Bên kia được tìm trong khoảng số ngày này.',
    change: 'Có hiệu lực từ lần tìm sau. Số lớn có thể gợi nhầm cặp.',
    example:
      'Đặt 3: khoản chuyển đi ngày 1 tìm thấy khoản nhận tương ứng đến hết ngày 4.',
  },
  repostAllowedTypes: {
    use: 'Danh sách loại chứng từ mà phiếu ghi lại sổ được phép chọn. Loại không có trong danh sách thì không ghi lại sổ được, và chiều của nó cũng không sửa được sau khi đã duyệt.',
    change:
      'Chỉ áp cho lần lưu hoặc duyệt sau. Phiếu ghi lại sổ đã duyệt không bị đổi.',
    example:
      'Chọn Hoá đơn bán, Phiếu kế toán: phiếu ghi lại sổ chỉ chọn được hai loại này.',
  },
};
