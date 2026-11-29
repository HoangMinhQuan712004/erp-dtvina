/** Lời Việt của màn Công nợ đầu kỳ (U8) và của hai lời nhắc trên chứng từ: ngày khoá sổ, hạn mức công nợ. */

export const messages = {
  title: 'Công nợ đầu kỳ',
  description:
    'Nhập các khoản khách còn nợ mình, hoặc mình còn nợ nhà cung cấp, tính đến ngày bắt đầu dùng phần mềm. Mỗi dòng thành một hoá đơn đã duyệt.',
  createFailed: 'Chưa tạo được hoá đơn. Kiểm tra lại rồi thử lần nữa.',
  noAccount: {
    title: 'Công ty chưa có tài khoản tạm đầu kỳ',
    text: 'Tài khoản tạm là nơi ghi đối ứng của số nợ đầu kỳ, để sổ vẫn cân khi chưa nhập hết số dư. Nhờ người quản trị thêm một tài khoản loại “Tạm” ở Hệ thống tài khoản, hoặc chọn tài khoản cho từng dòng.',
  },
  existing: {
    sales:
      'Đã có {{count}} hoá đơn bán đầu kỳ, khách còn nợ {{amount}}. Các dòng tạo thêm sẽ cộng vào số này.',
    purchase:
      'Đã có {{count}} hoá đơn mua đầu kỳ, còn nợ nhà cung cấp {{amount}}. Các dòng tạo thêm sẽ cộng vào số này.',
  },
  fields: {
    customer: 'Khách hàng',
    supplier: 'Nhà cung cấp',
    partyName: 'Tên đối tượng',
    invoiceNumber: 'Số hoá đơn',
    postingDate: 'Ngày hạch toán',
    dueDate: 'Hạn thanh toán',
    outstandingAmount: 'Số còn nợ',
    outstandingAmountHeading: 'Số còn nợ (VND)',
    supplierInvoiceDate: 'Ngày hoá đơn nhà cung cấp',
    temporaryOpeningAccount: 'Tài khoản tạm đầu kỳ',
    itemName: 'Tên dòng hàng',
    qty: 'Số lượng',
    costCenter: 'Trung tâm chi phí',
  },
  head: {
    type: 'Loại hoá đơn',
    sales: 'Bán',
    salesText: 'Khách còn nợ mình, ghi Phải thu',
    purchase: 'Mua',
    purchaseText: 'Mình còn nợ nhà cung cấp, ghi Phải trả',
    createMissingCustomer: 'Tạo khách hàng nếu chưa có',
    createMissingSupplier: 'Tạo nhà cung cấp nếu chưa có',
    customerNoun: 'khách hàng',
    supplierNoun: 'nhà cung cấp',
    costCenter: 'Trung tâm chi phí',
    costCenterNoun: 'trung tâm chi phí',
    supplierGroup: 'Nhóm nhà cung cấp mới',
    supplierGroupNoun: 'nhóm nhà cung cấp',
  },
  table: {
    title: 'Các khoản công nợ',
  },
  addRow: 'Thêm dòng',
  rowLabel: 'Dòng {{number}}',
  row: {
    accountDefault: 'Trống thì lấy của công ty: {{account}}',
    accountNone: 'Công ty chưa có tài khoản tạm, hãy chọn một',
    accountNoun: 'tài khoản tạm',
    costCenterDefault: 'Trống thì lấy mặc định của công ty',
    newCustomer: 'Tên khách hàng mới',
    newSupplier: 'Tên nhà cung cấp mới',
  },
  foot: {
    make: 'Tạo {{count}} hoá đơn',
    makeNone: 'Tạo hoá đơn',
    making: 'Đang tạo…',
  },
  bar: {
    complete: '{{count}} dòng đủ, tổng',
    start: 'Chọn khách hàng và nhập số còn nợ để bắt đầu',
    startPurchase: 'Chọn nhà cung cấp và nhập số còn nợ để bắt đầu',
    rowLacks: 'Dòng {{row}} thiếu {{what}}',
    others: '(còn {{count}} dòng khác)',
    customer: 'khách hàng',
    supplier: 'nhà cung cấp',
    customerName: 'tên khách hàng',
    supplierName: 'tên nhà cung cấp',
    amount: 'số tiền',
    and: ' và ',
    lacks: 'Thiếu {{what}}',
  },
  help: {
    label: 'Giải nghĩa các từ trên màn này',
    invoice: {
      term: 'Hoá đơn đầu kỳ',
      meaning:
        'Hoá đơn dựng lại một khoản công nợ đã có từ trước ngày bắt đầu dùng phần mềm. Tạo xong là đã duyệt và vào sổ ngay.',
    },
    sales: {
      term: 'Bán',
      meaning: 'Khách hàng còn nợ mình. Khoản này ghi vào Phải thu.',
    },
    purchase: {
      term: 'Mua',
      meaning: 'Mình còn nợ nhà cung cấp. Khoản này ghi vào Phải trả.',
    },
    temporary: {
      term: 'Tài khoản tạm đầu kỳ',
      meaning:
        'Nơi ghi đối ứng của số nợ đầu kỳ, để sổ vẫn cân khi chưa nhập hết số dư. Dòng nào để trống thì lấy tài khoản tạm của công ty.',
    },
    createMissing: {
      term: 'Tạo đối tượng nếu chưa có',
      meaning:
        'Bật thì mỗi dòng chỉ cần gõ tên; chưa có trong danh sách thì hệ thống tạo mới.',
    },
  },
  paste: {
    open: 'Dán từ Excel',
    title: 'Dán nhiều dòng từ Excel',
    intro:
      'Chọn các dòng trong Excel, sao chép (Ctrl+C), rồi dán vào ô bên dưới (Ctrl+V). Mỗi dòng trong Excel thành một hoá đơn.',
    columns: 'Các cột, theo thứ tự từ trái sang phải',
    copyHeader: 'Sao chép dòng tiêu đề',
    copied: 'Đã sao chép',
    templateWhy:
      'Dán dòng tiêu đề này vào ô A1 của Excel để có sẵn mẫu cột. Phần mềm chưa có tệp mẫu riêng cho màn này.',
    label: 'Nội dung đã sao chép',
    hint: 'Ngày gõ dạng 31/12/2025. Số tiền gõ dạng 1.200.000. Dòng tiêu đề, nếu có, được bỏ qua.',
    placeholder: 'Dán vào đây',
    read: 'Đọc được {{count}} dòng.',
    headerSkipped: 'Dòng tiêu đề đã được bỏ qua.',
    unreadable:
      '{{count}} dòng có ô ngày hoặc số tiền không đọc được; ô đó để trống, bạn điền lại ở bảng.',
    add: 'Thêm {{count}} dòng vào bảng',
    addNone: 'Thêm vào bảng',
    unmatched: '{{count}} dòng chưa tìm thấy đối tượng; hãy chọn lại ở bảng.',
    note: 'Dán xong, các dòng nằm trong bảng để bạn xem lại trước khi tạo.',
  },
  progress: {
    label: 'Đang tạo {{count}} hoá đơn đầu kỳ',
    text: 'Việc chạy nền nên bạn cứ để trang mở. Xong, các hoá đơn hiện ở danh sách bên dưới.',
  },
  change: {
    eyebrow: 'Đổi loại hoá đơn',
    toPurchase: 'Đổi sang hoá đơn Mua?',
    toSales: 'Đổi sang hoá đơn Bán?',
    text: 'Bảng đang có {{count}} dòng. Đổi loại thì xoá hết các dòng này, vì khách hàng và nhà cung cấp là hai danh sách khác nhau.',
    confirm: 'Xoá bảng và đổi loại',
    keep: 'Giữ nguyên',
  },
  results: {
    title: 'Kết quả',
    failed: '{{count}} dòng chưa tạo được',
    failedHint:
      'Các dòng này vẫn nằm trong bảng, lý do ghi ở dòng. Bấm một dòng để đến ngay chỗ lỗi. Sửa rồi bấm tạo tiếp; các dòng đã tạo xong không bị tạo lại.',
    row: 'Dòng {{row}} trên bảng',
    go: 'Đến ô lỗi của dòng {{row}}',
    created: 'Đã tạo {{count}} hoá đơn',
    announce: 'Đã tạo {{count}} hoá đơn.',
  },
};

export const guards = {
  frozen: {
    blocked:
      'Kỳ đã khoá sổ đến {{date}}. Lưu nháp được, nhưng chưa duyệt (ghi sổ) được ở ngày này. Hãy chọn ngày sau ngày khoá sổ.',
    allowed:
      'Kỳ đã khoá sổ đến {{date}}. Bạn có vai trò được phép nên vẫn ghi được; chỉ sửa khi thật cần.',
  },
  credit: {
    eyebrow: 'Duyệt {{number}}',
    titleLimit: 'Công nợ của {{customer}} sẽ vượt hạn mức',
    titleOverdue: '{{customer}} đang nợ quá hạn quá mức cho phép',
    explain:
      'Hạn mức công nợ là số tiền tối đa một khách được nợ cùng lúc. Công nợ là tổng khách còn nợ trên sổ kế toán.',
    limit: 'Hạn mức công nợ',
    current: 'Công nợ hiện tại (chưa tính hoá đơn này)',
    after: 'Công nợ sau hoá đơn này',
    excess: 'Phần vượt hạn mức',
    overdue:
      'Khách đang nợ quá hạn {{overdue}}, vượt mức cho phép {{threshold}}. Nợ quá hạn là các khoản đã qua ngày đến hạn mà chưa trả.',
    blockedNote:
      'Bạn chưa được duyệt hoá đơn này. Nhờ người kiểm soát công nợ duyệt, hoặc xem tuổi nợ rồi thu bớt công nợ của khách.',
    allowedNote:
      'Bạn là người kiểm soát công nợ nên duyệt được. Duyệt rồi thì không sửa được hoá đơn, chỉ huỷ để làm lại.',
    openAgeing: 'Mở tuổi nợ của khách',
    approve: 'Vẫn duyệt',
    close: 'Đóng',
  },
};
