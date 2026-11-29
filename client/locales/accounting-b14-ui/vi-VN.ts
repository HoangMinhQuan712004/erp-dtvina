/** B14 words (screens): journal entry template, auto repeat, subscription plan and subscription; wired in `catalogs` and `accounting.recurring`. */

export const catalogScreens = {
  journalEntryTemplate: {
    title: 'Mẫu bút toán',
    description:
      'Bộ dòng tài khoản dựng sẵn cho các bút toán hay lặp lại. Trên phiếu bút toán, bấm "Từ mẫu" để điền nhanh.',
    new: 'Thêm mẫu',
    newTitle: 'Mẫu bút toán mới',
    emptyTitle: 'Chưa có mẫu bút toán',
    emptyText:
      'Thêm mẫu với các dòng tài khoản hay dùng, rồi chọn mẫu ngay trên phiếu bút toán.',
  },
  autoRepeat: {
    title: 'Lặp lại tự động',
    description:
      'Tự tạo bản sao của một bút toán hoặc phiếu thanh toán đã duyệt theo lịch: ngày, tuần, tháng, quý hoặc năm.',
    new: 'Thêm lặp lại',
    newTitle: 'Lặp lại tự động mới',
    emptyTitle: 'Chưa có lịch lặp lại',
    emptyText:
      'Mở một bút toán hoặc phiếu thanh toán đã duyệt, chọn "Lặp định kỳ" ở menu để lập lịch.',
    groups: {
      schedule: 'Lịch lặp',
      notification: 'Thông báo',
    },
  },
  subscriptionPlan: {
    title: 'Gói thuê bao',
    description:
      'Giá và chu kỳ thanh toán của một gói dịch vụ. Thuê bao chọn một hoặc nhiều gói.',
    new: 'Thêm gói',
    newTitle: 'Gói thuê bao mới',
    emptyTitle: 'Chưa có gói thuê bao',
    emptyText:
      'Thêm gói với giá và chu kỳ thanh toán, rồi chọn gói khi lập thuê bao.',
    groups: {
      dimensions: 'Chiều phân tích',
    },
  },
  subscription: {
    title: 'Thuê bao',
    description:
      'Hợp đồng thu tiền định kỳ: mỗi kỳ tự lập hoá đơn bán hàng hoặc mua hàng theo các gói đã chọn.',
    new: 'Thêm thuê bao',
    newTitle: 'Thuê bao mới',
    emptyTitle: 'Chưa có thuê bao',
    emptyText:
      'Thêm thuê bao cho khách hàng hoặc nhà cung cấp, hoá đơn sẽ tự lập theo từng kỳ.',
    groups: {
      period: 'Thời gian',
      tax: 'Thuế',
      discount: 'Giảm giá',
      dimensions: 'Chiều phân tích',
    },
  },
};

export const catalogGroups = {
  accountingTemplates: 'Mẫu',
  accountingAutomation: 'Tự động',
};

export const recurring = {
  paymentRequest: { plans: 'Gói thuê bao', plan: 'Gói', qty: 'Số lượng' },
  listLabel: 'Danh sách',
  template: {
    button: 'Từ mẫu',
    kind: 'Mẫu bút toán',
    title: 'Điền bút toán từ mẫu',
    pick: 'Mẫu',
    noun: 'mẫu',
    use: 'Dùng mẫu',
    replace: 'Thay bằng mẫu',
    held: 'Phiếu đang có {{count}} dòng tài khoản. Dùng mẫu sẽ thay các dòng này bằng dòng của mẫu. Bạn vẫn hoàn tác được ngay sau đó.',
    done: 'Đã điền {{count}} dòng từ mẫu',
    undo: 'Hoàn tác',
    failed: 'Chưa điền được từ mẫu này.',
  },
  repeatMenu: {
    add: 'Lặp định kỳ',
    view: 'Xem lặp định kỳ',
  },
  autoRepeat: {
    failedTitle: 'Lần chạy gần nhất bị lỗi',
    runNow: 'Tạo ngay',
    runMade: 'Đã tạo {{count}} chứng từ',
    runNone: 'Chưa tới kỳ, không có chứng từ nào để tạo.',
    runFailed: 'Chưa tạo được chứng từ',
    runFailedText: 'Xem lý do ở thẻ "Các lần chạy".',
    runError: 'Chưa chạy được lặp lại này.',
    scheduleStopped: 'Lặp lại đang tắt',
    scheduleEmpty: 'Chưa có ngày nào sắp tới',
    scheduleStoppedText: 'Bật lại lặp lại để xem lịch dự kiến.',
    scheduleEmptyText: 'Kiểm tra ngày bắt đầu, ngày kết thúc và tần suất.',
    scheduleTab: 'Lịch dự kiến',
    runsTab: 'Các lần chạy',
    scheduleNumber: 'Lần',
    scheduleDate: 'Ngày tạo',
    scheduleNoEnd: 'Không có ngày kết thúc, chỉ hiện các lần sắp tới.',
    runDate: 'Ngày',
    runResult: 'Kết quả',
    runDocumentColumn: 'Chứng từ',
    runDocument: 'Mở chứng từ',
    runReason: 'Lý do',
    runsEmpty: 'Chưa chạy lần nào',
    runsEmptyText: 'Các lần tự tạo và lần bấm "Tạo ngay" sẽ hiện ở đây.',
    runStatus: {
      created: 'Đã tạo',
      failed: 'Lỗi',
      claimed: 'Đang xử lý',
      skipped: 'Bỏ qua',
    },
  },
  subscription: {
    to: 'đến',
    currentPeriod: 'Kỳ hiện tại',
    nextPeriod: 'Kỳ tiếp theo',
    actions: 'Thao tác',
    process: 'Lấy cập nhật',
    forceFetch: 'Lấy cập nhật ngay',
    cancel: 'Huỷ thuê bao',
    restart: 'Khởi động lại',
    keep: 'Không huỷ',
    confirmEyebrow: 'Thuê bao',
    cancelAsk: 'Huỷ thuê bao này?',
    cancelText:
      'Thuê bao dừng lập hoá đơn mới. Hoá đơn đã lập vẫn giữ nguyên. Bạn khởi động lại được sau đó.',
    restartAsk: 'Khởi động lại thuê bao?',
    restartText: 'Thuê bao lập hoá đơn trở lại từ kỳ hiện tại.',
    busy: 'Thuê bao đang được xử lý, hãy thử lại sau ít phút.',
    done: {
      process: 'Đã lấy cập nhật',
      forceFetch: 'Đã lấy cập nhật ngay',
      cancel: 'Đã huỷ thuê bao',
      restart: 'Đã khởi động lại thuê bao',
    },
    failed: 'Chưa thực hiện được thao tác này.',
    invoicesTab: 'Hoá đơn',
    invoiceNumber: 'Hoá đơn',
    invoicePeriod: 'Kỳ',
    invoiceDue: 'Hạn thanh toán',
    invoiceTotal: 'Tổng tiền',
    invoiceOutstanding: 'Còn nợ',
    invoiceStatus: 'Trạng thái',
    draftInvoice: 'Hoá đơn nháp',
    owes: 'Còn nợ {{amount}}',
    invoicesEmpty: 'Chưa có hoá đơn',
    invoicesEmptyText: 'Hoá đơn của thuê bao sẽ hiện ở đây khi tới kỳ lập.',
  },
  runs: {
    title: 'Chạy thuê bao',
    description:
      'Các lần hệ thống quét thuê bao để lập hoá đơn: tự động mỗi giờ hoặc bấm "Chạy tất cả".',
    runAll: 'Chạy tất cả',
    done: 'Đã xét {{processed}} thuê bao, lập {{invoices}} hoá đơn',
    doneFailed: '{{count}} thuê bao bị lỗi',
    failed: 'Chưa chạy được.',
    trigger: {
      daily: 'Tự động',
      manual: 'Bấm tay',
    },
    startedAt: 'Bắt đầu',
    how: 'Cách chạy',
    processed: 'Số thuê bao xét',
    invoicesMade: 'Hoá đơn lập',
    result: 'Kết quả',
    error: 'Lỗi',
    ok: 'Thành công',
    failedCount: '{{count}} lỗi',
    summary: 'xét {{processed}} thuê bao, lập {{invoices}} hoá đơn',
    emptyTitle: 'Chưa có lần chạy nào',
    emptyText: 'Các lần quét thuê bao sẽ hiện ở đây.',
  },
};
