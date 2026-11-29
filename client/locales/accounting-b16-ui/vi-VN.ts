/** Từ ngữ B16 phần 1 (màn hình): báo cáo tài chính theo cây tài khoản, B01/B02/B03 theo Thông tư 99, lần chạy báo cáo, gán nhóm. */

export const financial = {
  balanceSheet: {
    menu: 'Bảng cân đối kế toán',
    title: 'Bảng cân đối kế toán',
    description:
      'Tài sản, nợ phải trả và vốn chủ sở hữu theo cây tài khoản, tại ngày cuối của từng kỳ.',
  },
  profitAndLoss: {
    menu: 'Lãi lỗ',
    title: 'Báo cáo lãi lỗ',
    description:
      'Doanh thu và chi phí theo cây tài khoản, lợi nhuận của từng kỳ.',
  },
  cashFlow: {
    menu: 'Lưu chuyển tiền tệ',
    title: 'Báo cáo lưu chuyển tiền tệ',
    description:
      'Tiền vào, tiền ra theo hoạt động kinh doanh, đầu tư và tài chính, từ biến động của các tài khoản.',
  },
  groups: { statements: 'Báo cáo tài chính', tt99: 'Thông tư 99' },
  filters: {
    basedOn: 'Tính theo',
    byYear: 'Năm tài chính',
    byDates: 'Khoảng ngày',
    fiscalYear: 'Năm tài chính',
    toYear: 'Đến năm',
    asAt: 'Tại ngày',
    periodicity: 'Chu kỳ',
    view: 'Chế độ xem',
    method: 'Phương pháp',
    compareWith: 'So sánh với',
    accumulated: 'Cộng dồn',
    accumulatedChip: 'Cộng dồn',
    accumulatedHint: 'Mỗi cột cộng dồn từ đầu kỳ đến cuối cột đó.',
    zero: 'Hiện dòng bằng 0',
    zeroChip: 'Hiện dòng bằng 0',
    zeroHint: 'Giữ cả những dòng không có số.',
    cashBalances: 'Hiện tiền đầu kỳ và cuối kỳ',
    cashBalancesChip: 'Tiền đầu và cuối kỳ',
    cashBalancesHint: 'Thêm dòng tiền đầu kỳ và tiền cuối kỳ vào báo cáo.',
  },
  compare: {
    asAt: {
      openingOfYear: 'Đầu năm',
      priorYear: 'Cùng ngày năm trước',
      none: 'Không so sánh',
    },
    period: {
      priorYear: 'Cùng kỳ năm trước',
      previousPeriod: 'Kỳ trước',
      none: 'Không so sánh',
    },
  },
  periodicity: {
    yearly: 'Năm',
    halfYearly: 'Nửa năm',
    quarterly: 'Quý',
    monthly: 'Tháng',
  },
  view: {
    report: 'Số tiền',
    growth: 'Tăng trưởng',
    margin: 'Biên lợi nhuận',
  },
  method: { indirect: 'Gián tiếp', direct: 'Trực tiếp' },
  column: {
    account: 'Tài khoản',
    total: 'Tổng',
    asAt: 'Tại {{date}}',
    year: 'Năm {{year}}',
    half1: '6 tháng đầu {{year}}',
    half2: '6 tháng cuối {{year}}',
    quarter: 'Quý {{quarter}}/{{year}}',
    month: 'Tháng {{month}}/{{year}}',
    untilMonth: 'Đến tháng {{month}}/{{year}}',
  },
  row: {
    lossMark: 'Số âm',
    profit: 'Lợi nhuận trong kỳ',
    profitStart: 'Lợi nhuận thuần',
    provisional: 'Lãi lỗ tạm tính (có)',
    totalCredit: 'Tổng nợ phải trả và vốn',
    unclosed: 'Năm trước chưa kết chuyển',
    total: {
      asset: 'Tổng tài sản',
      liability: 'Tổng nợ phải trả',
      equity: 'Tổng vốn chủ sở hữu',
      income: 'Tổng doanh thu',
      expense: 'Tổng chi phí',
    },
  },
  cash: {
    operations: 'Dòng tiền từ hoạt động kinh doanh',
    investing: 'Dòng tiền từ hoạt động đầu tư',
    financing: 'Dòng tiền từ hoạt động tài chính',
    operationsNet: 'Tiền thuần từ hoạt động kinh doanh',
    investingNet: 'Tiền thuần từ hoạt động đầu tư',
    financingNet: 'Tiền thuần từ hoạt động tài chính',
    depreciation: 'Khấu hao',
    receivable: 'Thay đổi phải thu',
    payable: 'Thay đổi phải trả',
    stock: 'Thay đổi hàng tồn kho',
    other: 'Thay đổi các tài khoản khác của bảng cân đối',
    fixedAsset: 'Thay đổi tài sản cố định',
    equity: 'Thay đổi vốn chủ sở hữu',
    opening: 'Tiền đầu kỳ',
    netChange: 'Tiền tăng giảm thuần trong kỳ',
    closing: 'Tiền cuối kỳ (đầu kỳ cộng tăng giảm)',
  },
  summary: {
    asset: 'Tổng tài sản',
    liability: 'Tổng nợ phải trả',
    equity: 'Tổng vốn chủ sở hữu',
    provisional: 'Lãi lỗ tạm tính',
    income: 'Doanh thu',
    expense: 'Chi phí',
    profit: 'Lợi nhuận',
    operations: 'Tiền từ kinh doanh',
    investing: 'Tiền từ đầu tư',
    financing: 'Tiền từ tài chính',
    netChange: 'Tiền tăng giảm thuần',
  },
  reading: {
    accumulatedTerm: 'Cộng dồn',
    accumulatedMeaning:
      'Mỗi cột là số từ đầu kỳ đến cuối cột đó, không phải riêng kỳ của cột.',
    periodsTerm: 'Cột kỳ',
    periodsMeaning:
      'Chu kỳ chia khoảng đã chọn thành các cột năm, nửa năm, quý hoặc tháng.',
    provisionalTerm: 'Lãi lỗ tạm tính',
    provisionalMeaning:
      'Lợi nhuận của năm chưa kết chuyển, cộng vào vốn để bảng cân đối khớp.',
    closingTerm: 'Bút toán kết chuyển',
    closingMeaning:
      'Chứng từ đóng kỳ đưa doanh thu và chi phí về lợi nhuận giữ lại. Mở sổ cái từ báo cáo này thì bỏ chúng đi để số khớp.',
    cashTerm: 'Dòng tiền',
    cashMeaning:
      'Tính từ biến động của các tài khoản không phải tiền, nên một khoản chưa phân loại sẽ lệch cuối kỳ.',
  },
  message: {
    title: 'Lưu ý',
    notClosedTitle: 'Năm tài chính trước chưa được đóng',
    notClosed:
      'Lãi lỗ của năm trước chưa kết chuyển, nên số đầu kỳ gồm cả phần đó dưới dòng riêng.',
  },
  states: {
    emptyTitle: 'Không có số liệu',
    emptyText: 'Kỳ này không có phát sinh. Hãy đổi kỳ hoặc bộ lọc.',
  },
  tooLarge: {
    title: 'Báo cáo quá lớn để xem ngay',
    text: 'Sổ có {{rows}} dòng, vượt giới hạn {{max}} dòng của một lần xem. Hãy chạy nền: máy chủ tính xong và giữ kết quả trong Lần chạy báo cáo.',
    textShort:
      'Sổ có quá nhiều dòng cho một lần xem. Hãy chạy nền: máy chủ tính xong và giữ kết quả trong Lần chạy báo cáo.',
    run: 'Chạy nền',
    running: 'Đang xếp hàng',
    dialogTitle: 'Chạy báo cáo nền?',
    dialogText:
      'Sổ có {{rows}} dòng, vượt giới hạn {{max}} dòng của một lần xem.',
    dialogTextShort: 'Sổ có quá nhiều dòng cho một lần xem.',
    dialogWhere:
      'Máy chủ tính ở nền và giữ kết quả. Khi xong, mở Lần chạy báo cáo để xem.',
  },
  tt99: {
    b01: {
      menu: 'B01 Tình hình tài chính',
      title: 'B01-DN Báo cáo tình hình tài chính',
      description:
        'Bảng cân đối kế toán theo mẫu Thông tư 99: mã số, hai cột số đầu năm và cuối năm.',
    },
    b02: {
      menu: 'B02 Kết quả kinh doanh',
      title: 'B02-DN Báo cáo kết quả hoạt động kinh doanh',
      description:
        'Doanh thu, chi phí và lợi nhuận của kỳ theo mẫu Thông tư 99, so với kỳ trước.',
    },
    b03: {
      menu: 'B03 Lưu chuyển tiền tệ',
      title: 'B03-DN Báo cáo lưu chuyển tiền tệ',
      description:
        'Dòng tiền của kỳ theo mẫu Thông tư 99, theo phương pháp gián tiếp hoặc trực tiếp.',
    },
    item: 'Chỉ tiêu',
    code: 'Mã số',
    codeShort: 'Mã {{code}}',
    notes: 'Thuyết minh',
    codeMeaning: 'Số thứ tự của chỉ tiêu trên mẫu báo cáo của Thông tư 99.',
    notesMeaning: 'Số của mục thuyết minh giải thích chỉ tiêu (B09-DN).',
    checksTerm: 'Dòng kiểm',
    checksMeaning:
      'Các phép đối chiếu giữa số liệu để biết báo cáo có thể nộp được chưa; chúng hiện thành cảnh báo phía trên.',
    costCenterTerm: 'Trung tâm chi phí',
    costCenterMeaning:
      'Lọc theo trung tâm chi phí thì chỉ tính các bút toán gắn trung tâm đó.',
    closingYear: 'Cuối năm',
    closingDay: 'Cuối ngày {{date}}',
    openingYear: 'Đầu năm',
    thisYear: 'Năm nay',
    thisPeriod: 'Kỳ này',
    lastYear: 'Năm trước',
    lastPeriod: 'Kỳ trước',
    howCalculated: 'Cách tính chỉ tiêu {{code}}',
    howTitle: 'Chỉ tiêu {{code}} được tính như sau',
    summary: {
      b01: { ms_280: 'Tổng tài sản', ms_440: 'Tổng nguồn vốn' },
      b02: {
        ms_10: 'Doanh thu thuần',
        ms_20: 'Lợi nhuận gộp',
        ms_50: 'Lợi nhuận trước thuế',
        ms_60: 'Lợi nhuận sau thuế',
      },
      b03: {
        ms_20: 'Tiền từ kinh doanh',
        ms_30: 'Tiền từ đầu tư',
        ms_40: 'Tiền từ tài chính',
        ms_70: 'Tiền cuối kỳ',
      },
    },
    review: {
      b01: 'Số liệu cần kế toán trưởng soát trước khi nộp. Cột thuyết minh để trống vì B09-DN chưa có.',
      b02: 'Số liệu cần kế toán trưởng soát trước khi nộp. Cột thuyết minh để trống vì B09-DN chưa có.',
      b03: 'Số liệu cần kế toán trưởng soát trước khi nộp. Cột thuyết minh để trống vì B09-DN chưa có.',
    },
  },
  check: {
    alsoBefore: 'Cùng khoản này cũng lệch {{amount}} tại {{date}}.',
    account: '{{account}}: còn dư {{amount}} bên {{side}}',
    check_balance: {
      title: 'Bảng cân đối không cân',
      positive:
        'Tổng tài sản lớn hơn tổng nguồn vốn {{amount}}. Thường do tài khoản tạm còn số dư.',
      negative:
        'Tổng nguồn vốn lớn hơn tổng tài sản {{amount}}. Thường do tài khoản tạm còn số dư.',
      advice:
        'Xử lý số dư tài khoản tạm (xem bên dưới), rồi chạy lại báo cáo.',
    },
    check_pl: {
      title: 'Lợi nhuận trên B01 khác B02',
      positive: 'Lợi nhuận chưa phân phối trên B01 lớn hơn B02 {{amount}}.',
      negative: 'Lợi nhuận chưa phân phối trên B01 nhỏ hơn B02 {{amount}}.',
      advice: 'Xem các bút toán kết chuyển và điều chỉnh của năm.',
    },
    check_cash: {
      title: 'Tiền trên B03 khác tiền trên B01',
      positive: 'Tiền cuối kỳ trên B03 lớn hơn B01 {{amount}}.',
      negative: 'Tiền cuối kỳ trên B03 nhỏ hơn B01 {{amount}}.',
      advice:
        'Xem các khoản tiền chưa phân loại và tài khoản tiền chưa được gán nhóm.',
    },
    cash_unclassified: {
      title: 'Dòng tiền chưa phân loại',
      text: '{{amount}} tiền vào hoặc ra chưa thuộc chỉ tiêu nào của B03. Các chứng từ:',
    },
    unassigned: {
      title: 'Tài khoản chưa có nhóm theo Thông tư 99',
      text: '{{count}} tài khoản có số dư nhưng chưa có nhóm, nên số dư không vào chỉ tiêu nào.',
      open: 'Gán nhóm theo TT99',
    },
  },
  runs: {
    menu: 'Lần chạy báo cáo',
    title: 'Lần chạy báo cáo',
    description:
      'Các báo cáo tài chính máy chủ đã tính và giữ: xem lại đúng số lúc chạy, chốt, chạy lại và so sánh hai lần.',
    view: 'Kết quả đã lưu',
    save: 'Lưu thành lần chạy',
    open: 'Mở',
    compare: 'So sánh',
    rerun: 'Chạy lại',
    lock: 'Chốt',
    unlock: 'Bỏ chốt',
    delete: 'Xoá',
    locked: 'Đã chốt',
    close: 'Đóng',
    actionsFor: 'Thao tác với {{name}}',
    queuedToast: 'Đã xếp hàng chạy nền',
    queueFailed: 'Không xếp được lần chạy',
    failed: 'Không thực hiện được',
    ranAt: 'chạy lúc {{time}}',
    verified: 'Số liệu khớp với lúc chạy.',
    unverifiedTitle: 'Số liệu đã lưu không còn khớp',
    unverified:
      'Kết quả lưu khác với mã kiểm tra lúc chạy. Hãy chạy lại báo cáo.',
    noResultTitle: 'Chưa có kết quả',
    noResultText: 'Lần chạy này chưa tạo ra số liệu.',
    emptyTitle: 'Chưa có lần chạy nào',
    emptyText:
      'Bấm "Lưu thành lần chạy" trên B01, B02 hoặc B03, hoặc "Chạy nền" khi báo cáo quá lớn.',
    column: {
      report: 'Báo cáo',
      period: 'Kỳ',
      status: 'Trạng thái',
      rows: 'Số dòng',
      createdAt: 'Tạo lúc',
      actions: 'Thao tác',
    },
    status: {
      queued: 'Đang chờ',
      running: 'Đang chạy',
      done: 'Xong',
      failed: 'Lỗi',
      cancelled: 'Đã huỷ',
    },
    filter: {
      who: 'Của ai',
      all: 'Tất cả',
      mine: 'Của tôi',
      report: 'Báo cáo',
      anyReport: 'Mọi báo cáo',
      tt99: 'Thông tư 99',
    },
    done: {
      lock: 'Đã chốt lần chạy',
      unlock: 'Đã bỏ chốt',
      rerun: 'Đã xếp hàng chạy lại',
      delete: 'Đã xoá lần chạy',
    },
    deleteTitle: 'Xoá lần chạy?',
    deleteText: 'Kết quả đã lưu của "{{name}}" sẽ mất. Báo cáo vẫn xem lại được bằng cách chạy mới.',
    compareTitle: 'So sánh hai lần chạy',
    compareText: '"{{name}}" chạy lúc {{time}}. Chọn lần chạy khác của cùng báo cáo.',
    compareWith: 'So với lần chạy',
    compareNone: 'Chưa có lần chạy khác của cùng báo cáo để so sánh.',
    comparing: 'Đang so sánh',
    compareFailed: 'Không so sánh được hai lần chạy.',
    same: 'Hai lần chạy cho cùng số liệu.',
    diff: { line: 'Chỉ tiêu', was: 'Lần chạy này', now: 'Lần chạy kia' },
  },
  template: {
    check: 'Kiểm trước',
    preview: 'Xem trước',
    errorTitle: 'Không thực hiện được',
    valid: 'Các dòng hợp lệ.',
    problems: '{{count}} chỗ cần sửa',
    row: 'Dòng {{row}}',
    checkFailed: 'Không kiểm được các dòng.',
    previewFailed: 'Không chạy thử được khuôn này.',
    previewTitle: 'Xem trước khuôn',
    previewText: 'Các dòng của khuôn đã lưu, với số liệu năm hiện tại.',
  },
  assign: {
    menu: 'Gán nhóm theo TT99',
    title: 'Gán nhóm theo TT99',
    description:
      'Tài khoản có số dư mà chưa có nhóm báo cáo thì chưa vào chỉ tiêu nào của B01, B02, B03.',
    button: 'Gán nhóm theo TT99',
    confirmTitle: 'Gán nhóm theo Thông tư 99?',
    confirmText:
      'Chỉ điền nhóm cho tài khoản chưa có, theo số hiệu tài khoản của Thông tư 99. Tài khoản đã có nhóm giữ nguyên; nhóm và khuôn báo cáo còn thiếu được thêm vào.',
    running: 'Đang gán',
    done: 'Đã gán nhóm',
    failed: 'Không gán được nhóm',
    result:
      'Đã gán {{assigned}} tài khoản, thêm {{categories}} nhóm và {{templates}} khuôn; {{kept}} tài khoản đã có nhóm được giữ nguyên.',
    emptyTitle: 'Mọi tài khoản có số dư đã có nhóm',
    emptyText: 'Không còn tài khoản nào cần gán.',
    listLabel: 'Tài khoản chưa có nhóm',
  },
} as const;

/** Từ ngữ của hai danh mục mới: menu, trang danh sách và hộp thêm đọc ở `catalogs.<key>`. */
export const catalogWords = {
  accountCategory: {
    title: 'Nhóm tài khoản',
    description: 'Nhóm báo cáo của tài khoản (như tiền, phải thu); khuôn báo cáo gom số theo nhóm này.',
    new: 'Thêm nhóm tài khoản',
    newTitle: 'Nhóm tài khoản mới',
    emptyTitle: 'Chưa có nhóm tài khoản nào',
    emptyText: 'Thêm nhóm hoặc bấm "Gán nhóm theo TT99" để có sẵn các nhóm của Thông tư 99.',
  },
  financialReportTemplate: {
    title: 'Khuôn báo cáo',
    description: 'Các dòng và công thức làm nên một báo cáo tài chính, như B01, B02, B03 của Thông tư 99.',
    new: 'Thêm khuôn báo cáo',
    newTitle: 'Khuôn báo cáo mới',
    emptyTitle: 'Chưa có khuôn báo cáo nào',
    emptyText: 'Bấm "Gán nhóm theo TT99" để có sẵn khuôn của Thông tư 99, hoặc thêm khuôn của riêng bạn.',
  },
} as const;
