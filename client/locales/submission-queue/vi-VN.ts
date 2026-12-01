/** Chữ của hàng đợi duyệt phiếu (Submission Queue của Frappe): khoá phiếu, dải báo, danh sách, chi tiết và thông báo tức thời. */

export const lockedError =
  'Phiếu này đang bị khoá và xếp hàng chờ xử lý. Hãy thử lại sau.';

export const approvalSubmit = {
  queuedAlready: 'Phiếu này đã được xếp hàng chờ {{action}} rồi.',
  track: 'Theo dõi',
};

export const page = {
  tab: 'Hàng đợi duyệt phiếu',
  intro:
    'Các lần duyệt và huỷ chạy nền, cho phiếu có hơn 100 dòng. Mỗi lần xếp có trạng thái và, khi lỗi, nội dung lỗi.',
  title: 'Lần xếp hàng',
  filterType: 'Loại chứng từ',
  filterNumber: 'Số chứng từ',
  filterStatus: 'Trạng thái',
  anyType: 'Mọi loại',
  anyStatus: 'Mọi trạng thái',
  clear: 'Xoá lọc',
  numberPlaceholder: 'Số bắt đầu bằng…',
  columns: {
    number: 'Chứng từ',
    type: 'Loại',
    action: 'Thao tác',
    status: 'Trạng thái',
    by: 'Người bấm',
    created: 'Xếp lúc',
    ended: 'Kết thúc lúc',
  },
  actions: { submit: 'Duyệt', cancel: 'Huỷ' },
  status: { queued: 'Đang chờ', finished: 'Đã xong', failed: 'Lỗi' },
  empty: 'Chưa có lần xếp hàng nào.',
  emptyFiltered: 'Không có lần xếp nào khớp bộ lọc.',
  loadFailed: 'Không tải được các lần xếp hàng.',
  more: 'Xem thêm',
  open: 'Mở chứng từ',
  error: 'Lỗi',
  noError: 'Không có lỗi.',
  endedNone: 'Chưa kết thúc',
  lockedNow: 'Chứng từ đang bị khoá bởi lần xếp này.',
  unlockedAt: 'Đã mở khoá bằng tay lúc {{date}}.',
  unlock: 'Mở khoá chứng từ',
  unlockTitle: 'Mở khoá chứng từ?',
  unlockBody:
    'Bạn có chắc muốn làm việc này không? Mở khoá có thể mở luôn các lần xếp khác của cùng chứng từ này đang chờ (nếu có) và dẫn tới tình trạng không mong muốn.',
  unlockConfirm: 'Mở khoá',
  unlockDone: 'Đã mở khoá chứng từ.',
  unlockNothing: 'Lần xếp này đã kết thúc nên không có gì để mở khoá.',
  unlockFailed: 'Không mở khoá được chứng từ.',
  back: 'Về danh sách lần xếp',
};

export const banner = {
  previous: 'Lần xếp trước',
  all: 'Tất cả lần xếp',
};

export const live = {
  finished: {
    title: '{{action}} xong',
    body: '{{type}} {{number}}: {{action}} thành công.',
  },
  failed: {
    title: '{{action}} lỗi',
    body: '{{type}} {{number}}: {{action}} không thành công. Mở lần xếp để xem lý do.',
  },
  view: 'Xem',
  actions: { submit: 'Duyệt', cancel: 'Huỷ' },
};

export const lock = {
  unlock: 'Mở khoá',
  unlocked: 'Đã mở khoá phiếu.',
  unlockFailed: 'Không mở khoá được phiếu.',
};
