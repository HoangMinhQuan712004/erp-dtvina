/** K57b: serial numbers, batches with expiry and tracing (docs/design/kho-ui-k57.md, mục 3 đến 5). */

export const errors = {
  ACCOUNTING_STOCK_SERIAL_COUNT:
    'Số sê-ri phải đủ {{qty}} cái cho dòng này, hiện có {{serials}}.',
  ACCOUNTING_STOCK_SERIAL_REQUIRED:
    'Mặt hàng quản lý theo sê-ri: dòng cần nhập đủ số sê-ri.',
  ACCOUNTING_STOCK_SERIAL_DUPLICATE: 'Số sê-ri {{serialNo}} bị nhập hai lần.',
  ACCOUNTING_STOCK_SERIAL_IN_STOCK:
    'Số sê-ri {{serialNo}} đang có trong kho, không nhập lại được.',
  ACCOUNTING_STOCK_SERIAL_UNKNOWN: 'Số sê-ri {{serialNo}} chưa từng nhập kho.',
  ACCOUNTING_STOCK_SERIAL_NOT_AVAILABLE:
    'Số sê-ri {{serialNo}} không còn trong kho nên không xuất được.',
  ACCOUNTING_STOCK_SERIAL_WAREHOUSE: 'Số sê-ri {{serialNo}} đang ở kho khác.',
  ACCOUNTING_STOCK_SERIAL_LATER:
    'Số sê-ri {{serialNo}} đã có phiếu sau đó, huỷ phiếu sau trước.',
  ACCOUNTING_STOCK_SERIAL_SERIES:
    'Mẫu đánh số của số sê-ri (trang Đánh số chứng từ) không cấp được số; hãy nhập số sê-ri.',
  ACCOUNTING_STOCK_SERIAL_BATCH: 'Số sê-ri {{serialNo}} thuộc lô khác.',
  ACCOUNTING_STOCK_SERIAL_MANAGED:
    'Số sê-ri do phiếu kho tạo ra, không sửa tay được.',
  ACCOUNTING_STOCK_BATCH_EXPIRED:
    'Lô {{batchNo}} đã hết hạn từ {{date}}, loại phiếu này không dùng được.',
  ACCOUNTING_STOCK_BATCH_DISABLED: 'Lô {{batchNo}} đã ngưng dùng.',
  ACCOUNTING_STOCK_BATCH_EXPIRY_REQUIRED:
    'Mặt hàng quản lý hạn dùng: lô mới cần ngày hết hạn.',
  ACCOUNTING_STOCK_BATCH_DATES: 'Ngày hết hạn phải sau ngày sản xuất.',
  ACCOUNTING_STOCK_SHELF_LIFE:
    'Mặt hàng quản lý hạn dùng cần số ngày bảo quản lớn hơn 0.',
  ACCOUNTING_STOCK_BATCH_NOT_TRACKED:
    'Hạn dùng chỉ dùng cho mặt hàng quản lý theo lô.',
};

export const types = {
  serialNo: 'Số sê-ri',
};

export const common = {
  serialNo: 'Số sê-ri',
};

export const catalogs = {
  serialNo: {
    title: 'Số sê-ri',
    description:
      'Từng cái hàng có số riêng, do phiếu kho tạo và chuyển; chỉ xem ở đây.',
    new: 'Thêm',
    newTitle: 'Số sê-ri',
    emptyTitle: 'Chưa có số sê-ri nào',
    emptyText:
      'Số sê-ri được tạo khi nhập kho một mặt hàng quản lý theo sê-ri.',
  },
};

export const fields = {
  hasSerialNo: 'Quản lý theo số sê-ri',
  warrantyPeriod: 'Bảo hành (ngày)',
  createNewBatch: 'Tự tạo lô mới',
  hasExpiryDate: 'Có hạn dùng',
  shelfLifeInDays: 'Hạn dùng (ngày)',
  manufacturingDate: 'Ngày sản xuất',
  expiryDate: 'Hạn dùng',
  batchNo: 'Lô',
  purchaseRate: 'Giá nhập',
  postingDate: 'Ngày nhập',
  warrantyExpiryDate: 'Hết bảo hành',
  serialNo: 'Số sê-ri',
  isDisposal: 'Phiếu xuất huỷ',
};

export const options = {
  status: {
    Active: 'Đang có',
    Inactive: 'Ngưng hoạt động',
    Consumed: 'Đã dùng',
    Delivered: 'Đã giao',
  },
};

export const formGroups = {
  serials: 'Số sê-ri và lô',
};

export const k57b = {
  suggest: {
    head: 'Đề xuất lô cho dòng {{line}}, {{by}}:',
    byExpiry: 'hạn dùng sớm trước',
    byReceived: 'nhập trước xuất trước',
    take: '{{batch}} lấy {{qty}}',
    pickDays: 'hạn {{date}}, còn {{count}} ngày',
    joiner: ' và ',
    split:
      'Dòng {{line}} tách thành {{count}} dòng, mỗi dòng một lô, theo hạn dùng đã định; bạn vẫn sửa được.',
    one: 'Dòng {{line}} nhận lô này; bạn vẫn sửa được.',
    note: 'Cách đề xuất theo Thiết lập kho: {{by}}.',
    title: 'Lô nên dùng trước',
    expires: 'hạn {{date}}',
    short: 'Dòng {{line}} còn thiếu {{qty}} so với tồn của các lô',
    use: 'Dùng đề xuất',
    own: 'Tự chọn lô',
    fetchExpired: 'Lấy lô hết hạn',
    noneExpired: 'Kho này không có lô hết hạn còn hàng.',
    added: 'Đã thêm {{count}} dòng.',
    failed: 'Không đọc được các lô hết hạn.',
    pickWarehouse: 'Chọn kho xuất trước.',
  },
  serialHistory: {
    at: 'Thời điểm',
    voucher: 'Chứng từ',
    from: 'Từ kho',
    to: 'Đến kho',
    note: 'Ghi chú',
    types: {
      stockEntry: 'Phiếu kho',
      purchaseReceipt: 'Nhập hàng mua',
      purchaseInvoice: 'Hoá đơn mua',
      salesInvoice: 'Hoá đơn bán',
      stockReconciliation: 'Kiểm kê',
    },
    tab: 'Lịch sử',
    empty: 'Số sê-ri này chưa có lần nhập hay xuất nào.',
  },
  unitColumn: 'ĐVT',
  serialCell: {
    header: 'Số sê-ri',
    auto: 'Tự đặt số',
    count: '{{have}} trên {{whole}}',
    title: 'Số sê-ri của dòng',
    save: 'Xong',
    chosen: 'Đã chọn {{have}} trên {{whole}}',
    placeholder: 'Mỗi dòng một số sê-ri; dán hoặc quét vào đây',
    autoNote:
      'Để trống thì hệ thống tự đặt số theo dãy của mặt hàng khi ghi sổ.',
    pickWarehouse: 'Chọn kho xuất trước để thấy các số sê-ri còn trong kho.',
    search: 'Tìm số sê-ri',
    failed: 'Không đọc được danh sách số sê-ri.',
    none: 'Kho này không còn số sê-ri nào của mặt hàng.',
    more: 'Hiện {{shown}} trên {{total}}; gõ để tìm tiếp.',
  },
  lots: {
    dates: 'Ngày sản xuất và hạn dùng',
    tab: 'Lô',
    batch: 'Lô',
    warehouse: 'Kho',
    qty: 'Tồn',
    left: 'Còn',
    receipt: 'Chứng từ nhập',
    title: 'Lô còn tồn',
    openReport: 'Mở báo cáo tồn theo lô',
    manufacturing: 'Ngày sản xuất',
    expiry: 'Hạn dùng',
    cost: 'Giá của lô',
    state: 'Tình trạng',
    disabled: 'Ngưng dùng',
    empty: 'Mặt hàng này chưa có lô nào.',
    expiredBox:
      'Lô {{batch}} hết hạn từ {{date}}, còn {{qty}} ở {{warehouse}}. Lô hết hạn không xuất bán hay dùng được; chỉ xuất bằng phiếu xuất huỷ hàng hỏng.',
    makeDisposal: 'Lập phiếu xuất huỷ',
    soonBox:
      'Lô {{batch}} còn {{count}} ngày, {{qty}} ở {{warehouse}}. 30 ngày qua xuất bình quân {{perDay}} mỗi ngày, nên cần khoảng {{cover}} ngày để hết: nên chuyển bớt ra nơi bán hoặc xuất lô này trước.',
    soonBoxIdle:
      'Lô {{batch}} còn {{count}} ngày, {{qty}} ở {{warehouse}}. 30 ngày qua chưa có lần xuất nào: nên chuyển bớt ra nơi bán hoặc xuất lô này trước.',
  },
  serialsTab: {
    tab: 'Số sê-ri',
    next: 'Số kế tiếp của dãy: {{next}}',
    open: 'Mở danh sách số sê-ri',
    ledger: 'Mở sổ sê-ri',
  },
  item: {
    lotsGroup: 'Lô và hạn dùng',
    nextBatch: 'Lô tiếp theo: {{batch}}',
    nextSerial: 'Số sê-ri tiếp theo: {{serial}}',
    changePattern: 'Đổi mẫu số ở Đánh số chứng từ',
    hasExpiryDate: 'Có hạn dùng',
    shelfLifeInDays: 'Hạn dùng tính từ ngày sản xuất (ngày)',
    expiryHint:
      'Lô nhập sau phải có ngày hết hạn; lô hết hạn không dùng được cho phiếu xuất dùng, giao hàng và trả hàng mua.',
    hasSerialNo: 'Quản lý theo số sê-ri',
    serialHint:
      'Mỗi cái một số; nhập kho để trống thì hệ thống tự đặt theo dãy. Đã có phiếu thì không đổi được.',
  },
  expiry: {
    title: 'Lô sắp hết hạn',
    item: 'Mặt hàng',
    allItems: 'Mọi mặt hàng',
    batch: 'Lô',
    qty: 'Còn',
    expiry: 'Hạn dùng',
    left: 'Còn lại',
    cover: 'Đủ dùng',
    todo: 'Việc cần làm',
    expiredDays: 'Hết hạn {{count}} ngày',
    leftDays: 'Còn {{count}} ngày',
    days: '{{count}} ngày',
    noMovement: 'Chưa có xuất',
    empty: 'Không có lô nào còn hàng trong khoảng này.',
    upTo: 'Hết hạn đến {{date}}',
    footnote: 'Tốc độ tính trên lượng xuất 30 ngày gần nhất.',
    bands: {
      all: 'Tất cả',
      expired: 'Đã hết hạn',
      within30: 'Trong 30 ngày',
      within90: '31 đến 90 ngày',
    },
    todos: {
      dispose: 'Lập phiếu xuất huỷ',
      move: 'Chuyển hoặc bán sớm',
      ok: 'Bình thường',
      idle: 'Chưa có tốc độ xuất',
    },
  },
  balance: {
    title: 'Tồn theo lô',
    item: 'Mặt hàng',
    allItems: 'Mọi mặt hàng',
    warehouse: 'Kho',
    allWarehouses: 'Mọi kho',
    batch: 'Lô',
    expiry: 'Hạn dùng',
    left: 'Còn',
    footnote:
      'Cột Hạn dùng và Còn chỉ hiện khi có lô có hạn dùng. Số lượng theo đơn vị tính của mặt hàng.',
    expired: 'Hết hạn',
    opening: 'Đầu kỳ',
    in: 'Nhập',
    out: 'Xuất',
    closing: 'Cuối kỳ',
    hideEmpty: 'Ẩn lô hết hàng',
    empty: 'Chưa có lô nào có số liệu.',
    capped: 'Chỉ hiện những dòng đầu; hãy lọc theo mặt hàng.',
  },
  serialLedger: {
    title: 'Sổ sê-ri',
    item: 'Mặt hàng',
    pickItem: 'Chọn mặt hàng',
    warehouse: 'Kho',
    allWarehouses: 'Mọi kho',
    search: 'Tìm số sê-ri',
    date: 'Ngày',
    serial: 'Số sê-ri',
    direction: 'Chiều',
    in: 'Nhập',
    out: 'Xuất',
    batch: 'Lô',
    voucher: 'Phiếu',
    supplier: 'Nhà cung cấp',
    rate: 'Giá',
    choose: 'Chọn một mặt hàng để xem sổ sê-ri.',
    empty: 'Mặt hàng này chưa có số sê-ri nào.',
    summary: '{{total}} số sê-ri: {{active}} đang có, {{delivered}} đã xuất.',
    capped: 'Chỉ hiện 2000 dòng gần nhất.',
  },
  trace: {
    title: 'Truy vết',
    item: 'Mặt hàng',
    pickItem: 'Chọn mặt hàng',
    batch: 'Số lô',
    serial: 'Số sê-ri',
    choose: 'Chọn mặt hàng rồi gõ số lô hoặc số sê-ri cần truy vết.',
    notFound: 'Không thấy lô hoặc số sê-ri này.',
    expiry: 'Hạn dùng',
    date: 'Ngày',
    step: 'Bước',
    voucher: 'Phiếu',
    warehouse: 'Kho',
    supplier: 'Nhà cung cấp',
    qty: 'Số lượng',
    remaining: 'Còn lại',
    summary:
      'Đã nhập {{received}} {{unit}}, đã xuất {{issued}} {{unit}}, còn {{remaining}} {{unit}}.',
    tooMany: 'Lô này có hơn 500 lần nhập xuất. Chọn một lô còn hàng:',
    salesHook: 'Bước bán cho khách sẽ nối vào khi Bán hàng có phiếu giao hàng.',
    directions: {
      both: 'Cả hai chiều',
      back: 'Nguồn gốc',
      forward: 'Đi đâu',
    },
    steps: {
      in: 'Nhập',
      out: 'Xuất',
      transfer: 'Chuyển kho',
      disposal: 'Xuất huỷ',
    },
  },
};
