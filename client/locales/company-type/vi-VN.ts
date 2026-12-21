/** Màn thiết lập công ty ba bước (`client/pages/company-type/setup/`); xem docs/design/loai-cong-ty.md. */
export const companySetup = {
  title: 'Thiết lập công ty',
  steps: {
    industry: 'Ngành nghề',
    scale: 'Quy mô',
    company: 'Thông tin công ty',
  },
  nav: {
    back: 'Quay lại',
    next: 'Tiếp tục',
    finish: 'Hoàn thành',
    steps: 'Các bước thiết lập',
  },
  industry: {
    heading: 'Công ty bạn làm gì?',
    intro: 'Chọn mọi ngành công ty đang làm. Sau này thêm bớt được.',
    pickOne: 'Chọn ít nhất một ngành',
    willHave: 'App sẽ có',
    names: {
      trade: 'Thương mại',
      service: 'Dịch vụ',
      manufacturing: 'Sản xuất',
      construction: 'Xây dựng',
    },
    examples: {
      trade: 'Cửa hàng, đại lý, nhà phân phối, bán trên mạng',
      service: 'Thiết kế, tư vấn, phần mềm, sửa chữa',
      manufacturing: 'Xưởng may, cơ khí, nội thất, chế biến thực phẩm',
      construction: 'Nhà thầu, thi công, hoàn thiện nội thất',
    },
    flow: {
      trade: [
        'Nhập hàng về',
        'Cất vào kho',
        'Bán cho khách',
        'Giao hàng',
        'Thu tiền',
      ],
      service: [
        'Báo giá',
        'Chốt việc',
        'Giao người làm',
        'Ghi giờ làm',
        'Thu tiền',
      ],
      manufacturing: [
        'Nhận đơn',
        'Tính vật tư',
        'Mua vật tư',
        'Sản xuất',
        'Nhập kho',
      ],
      construction: [
        'Lập dự toán',
        'Mua vật tư',
        'Thi công',
        'Nghiệm thu',
        'Thu từng đợt',
      ],
    },
  },
  modules: {
    accounting: 'Kế toán',
    purchasing: 'Mua hàng',
    stock: 'Kho',
    sales: 'Bán hàng',
    manufacturing: 'Sản xuất',
  },
  scale: {
    heading: 'Công ty bạn cỡ nào?',
    intro: 'Trả lời vài câu, app chọn kiểu sổ sách đúng quy định cho bạn.',
    introNoBooks: 'Trả lời vài câu để app biết quy mô công ty.',
    primary: 'Ngành chính trên giấy đăng ký',
    primaryHint: 'Bạn chọn nhiều ngành, mức doanh thu tính theo ngành chính',
    employees: 'Số người đóng bảo hiểm xã hội',
    employeesHint: 'Bình quân năm trước',
    upTo10: 'Không quá 10 người',
    over10: 'Trên 10 người',
    revenue: 'Doanh thu cả năm',
    revenueHint: 'Năm trước, đồng',
    bands: {
      under1: 'Dưới 1 tỷ',
      '1to3': 'Từ 1 đến 3 tỷ',
      '3to10': 'Trên 3 đến 10 tỷ',
      over10: 'Trên 10 tỷ',
      over3: 'Trên 3 tỷ',
    },
    capital: 'Tổng nguồn vốn',
    capitalHint: 'Trên báo cáo tài chính năm trước',
    capitalUnder: 'Không quá 3 tỷ đồng',
    capitalOver: 'Trên 3 tỷ đồng',
    books: 'Ai ghi sổ kế toán?',
    bookkeeper: {
      app: 'Kế toán làm trên app này',
      appSub: 'Có thêm phân hệ Kế toán',
      elsewhere: 'Kế toán làm ở phần mềm khác, hoặc thuê ngoài',
      elsewhereSub:
        'Phân hệ Kế toán được ẩn. Sau này bật lại thì sổ đã có sẵn từ ngày đầu',
    },
    regime: 'Kiểu sổ kế toán',
    regimes: {
      tt133: 'Doanh nghiệp nhỏ và vừa',
      tt133Sub: 'Thông tư 133/2016, sổ và báo cáo gọn',
      tt99: 'Doanh nghiệp lớn',
      tt99Sub: 'Thông tư 99/2025, cỡ nào cũng dùng được',
    },
    result: {
      kind: 'App chọn cho bạn',
      empty: 'Trả lời các câu bên trái, app sẽ chọn kiểu sổ ở đây.',
      tt133: 'Sổ kế toán doanh nghiệp nhỏ và vừa',
      tt133Law: 'Thông tư 133/2016/TT-BTC',
      tt99: 'Sổ kế toán doanh nghiệp',
      tt99Law: 'Thông tư 99/2025/TT-BTC',
      ready: 'App làm sẵn',
      chart: 'Hệ thống tài khoản',
      journal: 'Sổ nhật ký chung, sổ chi tiết các tài khoản',
      statements: 'Báo cáo tài chính năm',
      vat: 'Tờ khai thuế GTGT',
      locked:
        'Đã ghi sổ thì phải chờ đầu năm tài chính sau mới đổi được kiểu sổ.',
      elsewhere:
        'Phân hệ Kế toán được ẩn. App vẫn ghi sổ ngầm theo kiểu sổ này.',
    },
    reasons: {
      EMPLOYEES_OVER: 'Vì công ty có trên 10 người đóng bảo hiểm xã hội.',
      REVENUE_OVER:
        'Vì doanh thu trên mức của doanh nghiệp siêu nhỏ và nguồn vốn trên 3 tỷ đồng.',
      CAPITAL_OVER:
        'Vì doanh thu và nguồn vốn đều trên mức của doanh nghiệp siêu nhỏ, công ty không còn thuộc loại siêu nhỏ.',
      MICRO_BY_REVENUE:
        'Công ty không quá 10 người và doanh thu trong mức của doanh nghiệp siêu nhỏ. Vẫn dùng sổ nhỏ và vừa.',
      MICRO_BY_CAPITAL:
        'Công ty không quá 10 người và nguồn vốn không quá 3 tỷ đồng. Vẫn dùng sổ nhỏ và vừa.',
    },
  },
  company: {
    heading: 'Thông tin công ty',
    name: 'Tên công ty',
    taxId: 'Mã số thuế',
    address: 'Địa chỉ',
    start: 'Ngày bắt đầu dùng',
    startHint:
      'Năm tài chính đầu tiên tính từ ngày này. Tồn kho và công nợ ban đầu tính đến hết {{day}}',
    startTt99: 'Thông tư 99 áp dụng cho năm tài chính bắt đầu từ 01/01/2026.',
    nameRequired: 'Nhập tên công ty.',
    startRequired: 'Chọn ngày bắt đầu dùng.',
    valuation: 'Phương pháp tính giá xuất kho',
    valuationHint:
      'Chọn kỹ, vì đã có phiếu nhập hay xuất kho thì không đổi ở đây được nữa',
    valuationOptions: {
      FIFO: ['Nhập trước, xuất trước', 'Bán ra lấy giá của lần nhập cũ nhất'],
      'Moving Average': [
        'Bình quân sau mỗi lần nhập',
        'Mỗi lần nhập, giá vốn được chia đều lại',
      ],
      'Weighted Average (Period)': [
        'Bình quân cuối kỳ',
        'Hết kỳ mới tính một giá chung',
      ],
      'Specific Identification': [
        'Thực tế đích danh',
        'Món nào lấy đúng giá nhập của món đó',
      ],
    },
    onlyMethod: 'Doanh nghiệp siêu nhỏ chỉ được dùng cách này',
    period: 'Chốt giá bình quân theo',
    periodHint: 'Chốt rồi thì không đổi được nữa',
    periods: { month: 'Tháng', quarter: 'Quý', year: 'Năm' },
    vat: 'Phương pháp tính thuế GTGT',
    vatOptions: {
      deduction: [
        'Khấu trừ',
        'Bắt buộc khi doanh thu từ 1 tỷ đồng một năm. Nộp thuế bán ra trừ thuế mua vào',
      ],
      direct: [
        'Trực tiếp trên doanh thu',
        'Chỉ dành cho công ty dưới 1 tỷ đồng một năm. Nộp theo phần trăm doanh thu',
      ],
    },
    currency: 'Đồng tiền hạch toán',
    vnd: 'Đồng Việt Nam (VND)',
    foreign: 'Có mua bán bằng ngoại tệ',
    parts: 'Phần sẽ bật',
    batchTitle: 'Hàng theo lô',
    batchSub: 'Giá đích danh cần phần này',
    items: {
      purchaseOrdering: ['Đặt hàng trước khi nhận', 'Đơn mua, hàng về nhiều lần'],
      fixedAssets: ['Tài sản cố định', 'Khấu hao xe, máy, thiết bị'],
      fixedAssetsNoBooks: ['Tài sản cố định', 'Thẻ xe, máy, thiết bị'],
    },
    vatUnavailable:
      'Hộ kinh doanh phải nộp thuế GTGT theo cách trực tiếp trên doanh thu, nhưng bản cài này chưa có nhóm ngành tính thuế nên chưa thiết lập được. Liên hệ người quản trị hệ thống.',
    vatDeductionNote:
      'Doanh nghiệp dưới 1 tỷ đồng được tự chọn nộp theo cách khấu trừ (Luật GTGT, Điều 11 khoản 2).',
  },
  loading: {
    running: 'Đang chuẩn bị app cho công ty',
    runningHint: 'Đừng đóng trang này. Xong là vào thẳng Trang chủ.',
    failed_one: 'Còn {{count}} phần chưa nạp xong',
    failed_other: 'Còn {{count}} phần chưa nạp xong',
    failedHint: 'Những phần đã xong được giữ nguyên.',
    retry: 'Nạp tiếp',
    edit: 'Sửa câu trả lời',
    busy: 'Một người quản trị khác đang nạp. Vài giây nữa bấm Nạp tiếp.',
    parts: {
      declare: 'Thông tin công ty, hệ thống tài khoản và năm tài chính',
      declareNoBooks: 'Thông tin công ty',
      features: 'Phân hệ sẽ bật',
      masters: 'Đơn vị tính, ngân hàng, tỉnh thành và danh mục mặc định',
      choices: 'Giá xuất kho và thuế GTGT',
    },
    waiting: 'Chờ',
    connection: 'Không kết nối được máy chủ. Bấm Nạp tiếp để thử lại.',
    regimes: { tt133: 'doanh nghiệp nhỏ và vừa', tt99: 'doanh nghiệp' },
    errorCodes: {
      ACCOUNTING_COMPANY_VAT_DIRECT_NEEDS_TAX_GROUPS:
        'Cách nộp thuế GTGT trực tiếp cần nhóm ngành tính thuế, bản cài này chưa có. Bấm Sửa câu trả lời và chọn khấu trừ.',
      SETUP_VAT_DIRECT_UNAVAILABLE:
        'Cách nộp thuế GTGT trực tiếp cần nhóm ngành tính thuế, bản cài này chưa có. Bấm Sửa câu trả lời và chọn khấu trừ.',
    },
  },
  errors: {
    SETUP_INVALID: 'Các câu trả lời chưa hợp lệ. Quay lại kiểm tra.',
    COMPANY_TYPE_INVALID: 'Các câu trả lời chưa dẫn đến một kiểu sổ.',
    COMPANY_TYPE_STALE: 'Người khác vừa thiết lập. Tải lại trang.',
    failed: 'Thiết lập chưa hoàn tất. Kiểm tra kết nối mạng và thử lại.',
  },
};
