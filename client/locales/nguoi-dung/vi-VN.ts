/** Chữ của màn Người dùng làm lại (storage/ui-workflow/vong-3/cai-dat-5-man-v2/brief-dung.md, đợt 4). */
export const usersRedo = {
  peopleField: {
    label: 'Người {{count}}',
    add: 'Thêm hoặc dán danh sách email',
    remove: 'Bỏ {{name}}',
    searchPlaceholder: 'Tìm tên hoặc email, hoặc dán nhiều email',
    searching: 'Đang tìm…',
    noMatch: 'Không có ai khớp.',
    failed: 'Chưa tìm được. Thử lại sau ít giây.',
    pastedAdded: 'Đã thêm {{count}} người từ danh sách dán.',
    pastedSkipped:
      'Đã thêm {{added}} người. {{count}} dòng không dùng được: {{lines}}.',
  },
  lock: {
    title: 'Khoá tài khoản {{name}}?',
    description:
      'Không đăng nhập được nữa. Lịch sử và chứng từ giữ nguyên; mở khoá lại được.',
    checking: 'Đang xem chứng từ đang chờ người này duyệt…',
    previewFailed:
      'Chưa xem được chứng từ đang chờ duyệt. Vẫn khoá được, nhưng chưa biết việc sẽ chuyển cho ai.',
    sessions: 'Đăng xuất ngay khỏi {{count}} máy.',
    noSessions: 'Không có máy nào đang đăng nhập.',
    noApprovals: 'Không có chứng từ nào đang chờ {{name}} duyệt.',
    toDelegate:
      '{{count}} chứng từ đang chờ {{name}} duyệt sẽ chuyển cho {{to}}, người được uỷ quyền.',
    toHead:
      '{{count}} chứng từ đang chờ {{name}} duyệt sẽ chuyển cho {{to}}, trưởng đơn vị chính.',
    toNobody:
      '{{count}} chứng từ chờ {{name}} duyệt không có ai nhận, nên vẫn nằm nguyên ở đó. Uỷ quyền hoặc đặt trưởng đơn vị trước nếu muốn chuyển đi.',
    samples: 'Mới nhất: {{numbers}}.',
    work: '{{count}} việc đang giao cho {{name}} quay về hàng chờ của {{units}}.',
    anyUnit: 'đơn vị đã giao việc',
    confirm: 'Khoá tài khoản',
    done: 'Đã khoá {{name}}.',
    doneMoved: 'Đã khoá {{name}}. {{count}} chứng từ đã chuyển cho người khác.',
    doneKept: ' {{count}} chứng từ chưa có ai nhận, vẫn chờ {{name}}.',
    bulkNote:
      'Chứng từ đang chờ họ duyệt chuyển cho người được uỷ quyền, không có thì cho trưởng đơn vị chính; không có ai thì giữ nguyên.',
  },
  hint: {
    eyebrow: 'Việc nên làm trước',
    noUnitTitle: '{{count}} người chưa được xếp vào đơn vị nào',
    noUnitBody:
      'Chứng từ họ lập không qua được bước "Trưởng đơn vị", và họ không nhận việc của đơn vị. {{names}}.',
    noUnitShort: '{{count}} người chưa có đơn vị',
    noUnitActionShort: 'Xếp vào đơn vị',
    noUnitAction: 'Xếp {{count}} người vào đơn vị',
    later: 'Để sau',
    noUnitActionFirst: 'Xếp {{count}} người đầu vào đơn vị',
    leftOut:
      'Hộp thoại này chỉ mở {{count}} người đầu tiên. Còn {{rest}} người chưa có đơn vị; xếp xong bấm lại gợi ý để xếp tiếp.',
    namesOne: '{{a}}',
    namesTwo: '{{a}} và {{b}}',
    namesMore: '{{a}}, {{b}} và {{count}} người khác',
  },
  tabs: {
    label: 'Người dùng và lời mời',
    users: 'Người dùng',
    invitations: 'Lời mời',
  },
  expired: {
    title: '{{count}} lời mời đã hết hạn, chưa ai nhận',
    body: '{{emails}}. Gửi lại sẽ tạo liên kết mới, hạn thêm 7 ngày; liên kết cũ thôi dùng được.',
    action: 'Gửi lại cả {{count}}',
    namesOne: '{{a}}',
    namesTwo: '{{a}} và {{b}}',
    namesMore: '{{a}}, {{b}} và {{count}} lời mời khác',
    done: 'Đã gửi lại {{count}} lời mời.',
    donePartly:
      'Gửi lại được {{sent}} lời mời, {{failed}} lời mời chưa gửi được.',
  },
  account: {
    loginTitle: 'Mật khẩu và đăng nhập',
    password: 'Mật khẩu',
    passwordHint: 'Đặt mật khẩu mới hoặc gửi liên kết để người này tự đặt.',
    passwordChangedToday: 'Đổi hôm nay',
    passwordChangedDays_one: 'Đổi {{count}} ngày trước',
    passwordChangedDays_other: 'Đổi {{count}} ngày trước',
    passwordNeverRecorded: 'Chưa ghi nhận lần đổi',
    open: 'Tài khoản đang mở',
    openHint: 'Đăng nhập được bình thường.',
    locked: 'Tài khoản đã khoá',
    lockedHint: 'Khoá từ {{date}}; không đăng nhập được.',
    lock: 'Khoá tài khoản',
  },
};
