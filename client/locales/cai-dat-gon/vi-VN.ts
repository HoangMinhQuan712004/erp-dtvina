/** The words of docs/design/cai-dat-gon.md: the common tab strips and the pages that left Thiết lập kế toán. */
export const pageTabs = {
  quotes: {
    title: 'Hỏi và so sánh giá',
    rfq: 'Yêu cầu báo giá',
    quotation: 'Báo giá',
  },
  exchangeRates: {
    title: 'Tỷ giá',
    table: 'Bảng tỷ giá',
    source: 'Lấy tự động',
  },
  process: {
    title: 'Quy trình duyệt',
    types: 'Luồng duyệt',
    delegations: 'Uỷ quyền',
    runs: 'Lượt chạy',
  },
  inbox: {
    title: 'Hộp thư và việc của tôi',
    inbox: 'Hộp thư',
    todos: 'Việc của tôi',
  },
  print: {
    title: 'In ấn',
    templates: 'Mẫu in',
    letterHeads: 'Đầu thư',
    terms: 'Điều khoản',
    headings: 'Tiêu đề in',
    tags: 'Thẻ dữ liệu',
    log: 'Nhật ký',
  },
  audit: {
    title: 'Nhật ký',
    events: 'Hoạt động',
    excel: 'Nhập và xuất Excel',
    retention: 'Thời hạn lưu',
    excelSettings: 'Giới hạn Excel',
  },
  system: {
    title: 'Tình trạng hệ thống',
    status: 'Tình trạng',
    jobs: 'Việc nền',
    schedules: 'Tác vụ định kỳ',
    storage: 'Lưu trữ tệp',
    authentication: 'Xác thực',
    apiKeys: 'API key',
    database: 'Cơ sở dữ liệu',
    plugins: 'Plugin',
  },
  ai: {
    title: 'AI',
    agents: 'Tổng quan',
    models: 'Dịch vụ mô hình',
    runtimes: 'Nơi chạy',
    skills: 'Skill',
    usage: 'Mức sử dụng',
    chat: {
      questionsHint:
        'Hỏi về số liệu của công ty. Chọn một câu để điền vào ô nhập, rồi bấm gửi.',
      questions: {
        payable: 'Công nợ phải trả đang quá hạn thế nào?',
        profit: 'Doanh thu và chi phí năm nay ra sao?',
        position: 'Tình hình tài chính hiện nay ra sao?',
        margin: 'Lãi gộp và lãi ròng kỳ này là bao nhiêu?',
      },
      reading: 'Đang đọc báo cáo…',
      read: 'Đã đọc: {{source}}',
      truncated:
        'Kết quả dài nên chỉ lấy phần đầu. Hãy hỏi lại với kỳ ngắn hơn hoặc lọc thêm.',
      failed: 'Không đọc được báo cáo.',
    },
    setup: {
      title: 'Bắt đầu với trợ lý AI',
      done: 'Xong',
      pending: 'Chưa',
      error: 'Không đọc được trạng thái thiết lập.',
      retry: 'Thử lại',
      connect: {
        title: 'Nối runner hoặc dịch vụ mô hình',
        description:
          'Runner là máy đã cài Claude Code hoặc Codex. Hoặc thêm dịch vụ mô hình ở tab Dịch vụ mô hình.',
        action: 'Thêm runner',
      },
      agent: {
        title: 'Bật agent và đặt agent mặc định của nhóm',
        description: 'Nhân viên khỏi phải chọn agent mỗi lần.',
        action: 'Mở tab Agent',
      },
      grant: {
        title: 'Cho người dùng quyền Dùng trợ lý AI',
        description:
          'Ở Vai trò, mục Quyền, nhóm Trợ lý AI, rồi gán vai trò cho người.',
        action: 'Mở Vai trò',
      },
      try: {
        title: 'Thử hỏi một câu',
        description: 'Bấm ✦ trên đầu trang.',
        action: 'Mở trợ lý',
      },
    },
    usageNote:
      'Runner đăng nhập gói thuê bao Claude hoặc gói thuê bao của nhà cung cấp khác không tính tiền theo token nên cột chi phí để "—". Chi phí chỉ hiện cho dịch vụ mô hình có nhập giá ở tab Giá.',
  },
};

export const ownPages = {
  company: {
    description: 'Tên, địa chỉ, mã số thuế, biểu trưng và cách hiện số tiền.',
    numbers: {
      title: 'Cách hiện số trên mọi màn và bản in',
      description: 'Số tiền và số lượng hiện thế nào trên màn hình và bản in.',
    },
  },
  closing: 'Chặn ghi sổ và sửa chứng từ của những ngày đã khoá.',
  loadChart:
    'Nạp một bộ tài khoản mẫu hoặc tệp của công ty vào hệ thống tài khoản.',
  exchangeRates: 'Lấy tỷ giá tự động khi một ngày chưa có tỷ giá nhập tay.',
  excelHistory: 'Các lần xuất, nhập của tôi',
};
