/** Từ ngữ của Assign To (giao việc trên chứng từ, ToDo của Frappe; docs/design/assign-to.md). */
export const todo = {
  block: {
    title: 'Được giao',
    add: 'Giao cho một người',
    empty: 'Chưa giao cho ai.',
    due: 'Hạn {{date}}',
    done: 'Xong',
    cancel: 'Bỏ giao cho {{name}}',
    viewAll: 'Xem tất cả {{count}}',
    all: 'Người được giao',
    close: 'Đóng',
    closed: 'Đã đánh dấu xong.',
    removed: 'Đã bỏ giao việc của {{name}}.',
    failed: 'Không đổi được việc giao cho {{name}}.',
  },
  dialog: {
    title: 'Thêm vào việc cần làm',
    me: 'Giao cho tôi',
    people: 'Giao cho',
    date: 'Hoàn thành trước',
    priority: 'Ưu tiên',
    comment: 'Ghi chú',
    add: 'Thêm',
    added: 'Đã giao.',
    already: 'Đã có trong việc cần làm của: {{names}}',
    failed: 'Không giao được chứng từ này.',
  },
  priority: { high: 'Cao', medium: 'Trung bình', low: 'Thấp' },
  status: { open: 'Đang mở', closed: 'Đã xong', cancelled: 'Đã huỷ' },
  page: {
    title: 'Việc của tôi',
    menu: 'Việc của tôi',
    description: 'Việc được giao cho bạn và việc bạn giao cho người khác.',
    status: 'Trạng thái',
    from: 'Giao bởi {{name}}',
    to: 'Giao cho {{name}}',
    more: 'Xem thêm',
    failed: 'Không tải được danh sách việc.',
    retry: 'Thử lại',
    emptyHint:
      'Chứng từ giao bằng khối “Được giao” trên trang của nó sẽ hiện ở đây.',
    empty: {
      open: 'Không có việc nào',
      closed: 'Chưa có việc nào xong',
      cancelled: 'Chưa có việc nào bị bỏ giao',
    },
  },
  errors: {
    ASSIGNEE_NOT_FOUND: 'Một người không phải tài khoản đang bật.',
    ASSIGNEE_CANNOT_VIEW:
      'Một người không xem được bản ghi này nên không giao cho họ được.',
    ONLY_ASSIGNEE_CLOSES: 'Chỉ người được giao mới hoàn thành được việc này.',
    TODO_NOT_FOUND: 'Việc này không còn nữa.',
    INVALID_CURSOR: 'Danh sách đã đổi; nó bắt đầu lại từ đầu.',
  },
  templates: {
    contributor: 'Giao việc',
    category: 'Giao việc',
    recipients:
      'Người được giao, trừ khi họ tự giao cho mình hay đã bị tắt tài khoản',
    businessRule: 'Ai giao, loại và số của bản ghi, và ghi chú khi giao.',
    languagePolicy:
      'Viết bằng ngôn ngữ mặc định của ứng dụng cho mọi người nhận.',
    variables: {
      type: 'Loại bản ghi',
      number: 'Số hay mã của bản ghi',
      author: 'Người giao hay người bỏ giao',
      note: 'Ghi chú khi giao',
    },
    assigned: {
      name: 'Được giao việc trên một bản ghi',
      trigger:
        'Có người giao một bản ghi cho bạn xử lý; việc hiện ở Việc của tôi',
    },
    removed: {
      name: 'Việc được giao bị bỏ hay đã xong',
      trigger: 'Việc của một bản ghi bị đóng hay bị huỷ',
    },
  },
};
