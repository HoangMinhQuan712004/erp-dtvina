/** Lượt chạy, Kẹt, Thay hẳn một người và tiến trình duyệt khi có Song song (docs/design/luong-duyet-dag.md, đợt 3). */
const luotChay = {
  parallel: 'Song song',
  and: ' và ',
  parallelCount: '{{count}} bước song song',
  waitingOn: 'Đang chờ {{steps}}',
  nobody: 'chưa ai giữ',
  span: {
    day: '{{count}} ngày',
    hour: '{{count}} giờ',
    minute: '{{count}} phút',
  },
  column: {
    document: 'Chứng từ',
    submitter: 'Người lập',
    where: 'Đang ở',
    wait: 'Chờ',
    sent: 'Gửi lúc',
  },
  search: 'Tìm số chứng từ hoặc người lập',
  allTypes: 'Mọi loại',
  view: {
    label: 'Lọc lượt chạy',
    waiting: 'Đang chờ',
    stuck: 'Kẹt',
    failed: 'Lỗi việc làm tiếp',
    done: 'Đã xong',
    all: 'Tất cả',
  },
  empty: {
    waiting: {
      title: 'Không có chứng từ nào đang chờ duyệt',
      description: 'Chứng từ gửi duyệt sẽ hiện ở đây cho đến khi duyệt xong.',
    },
    stuck: {
      title: 'Không có lượt chạy nào kẹt',
      description:
        'Chỗ này chỉ hiện chứng từ không còn ai duyệt được hoặc chờ quá lâu.',
    },
    failed: {
      title: 'Không có việc làm tiếp nào lỗi',
      description:
        'Việc làm tiếp lỗi hết số lần thử sẽ hiện ở đây để chạy lại.',
    },
    done: {
      title: 'Chưa có lượt chạy nào đã xong',
      description: 'Chứng từ duyệt xong, bị trả về hoặc huỷ sẽ nằm ở đây.',
    },
    all: {
      title: 'Chưa có lượt chạy nào',
      description: 'Lượt chạy bắt đầu khi một chứng từ được gửi duyệt.',
    },
  },
  overdue: 'quá hạn {{span}}',
  stuck: {
    badge: 'Kẹt',
    overdue:
      'Bước {{step}} quá hạn mà bước này không đặt việc gì làm khi quá hạn.',
    nobody: 'Bước {{step}} không còn ai nhận được việc.',
    locked: 'Mọi người của bước {{step}} đều đã bị khoá tài khoản.',
    noUnit: 'Mọi người của bước {{step}} không còn ở đơn vị nào.',
    longWait: 'Bước {{step}} chờ lâu hơn nhiều so với thường lệ.',
    short: {
      overdue: 'quá hạn',
      nobody: 'không ai nhận được',
      locked: 'tài khoản bị khoá',
      noUnit: 'không còn ở đơn vị nào',
      longWait: 'chờ quá lâu',
    },
  },
  hint: {
    label: 'Gợi ý',
    shared: '{{count}} trong {{of}} chứng từ kẹt cùng một lý do:',
    editStep: 'Sửa bước này',
    pickHolder: 'Chọn người giữ vai trò',
    reason: {
      overdue: 'bước {{step}} quá hạn mà không đặt việc làm khi quá hạn.',
      nobody: 'bước {{step}} không còn ai nhận được việc.',
      locked: 'mọi người của bước {{step}} đã bị khoá tài khoản.',
      noUnit: 'mọi người của bước {{step}} không còn ở đơn vị nào.',
      longWait: 'bước {{step}} chờ lâu hơn nhiều so với thường lệ.',
    },
  },
  detail: {
    type: 'Loại',
    submitter: 'Người lập',
    sent: 'Gửi',
    ended: '{{status}} lúc {{when}}.',
    waitingOne: '{{name}} ({{step}})',
    waiting: 'Đang chờ {{who}}, {{span}}.',
    parallel: 'Các nhánh song song chạy cùng lúc.',
    stuckAt: 'Kẹt {{span}} ở bước {{step}}:',
    editStep: 'Sửa bước này',
    pickHolder: 'Chọn người giữ vai trò',
    openDocument: 'Mở chứng từ',
    tab: { path: 'Đường đi', followUps: 'Việc làm tiếp', log: 'Nhật ký' },
  },
  ai: {
    ask: 'Hỏi AI',
    prompt: 'Vì sao chứng từ {{number}} kẹt, làm gì để đi tiếp?',
    context: 'Lượt chạy {{number}}',
  },
  branch: {
    others: '{{count}} nhánh khác: không khớp',
  },
  card: {
    notTaken: 'Không đi qua',
    atSend: 'Lúc gửi: {{value}}',
    notYet: 'Chưa tới',
    skipped: 'Bỏ qua',
    carried: '{{name}} đã duyệt ở lần trước',
    approved: '{{name}} duyệt {{when}}',
    rejected: '{{name}} từ chối',
    waiting: 'Đang chờ {{name}}, {{span}}',
    stuck: 'Kẹt {{span}}: {{why}}',
  },
  locked: {
    label: 'Gợi ý',
    sentence:
      'đã bị khoá tài khoản nhưng còn ở {{steps}} bước duyệt và có {{tasks}} việc đang chờ.',
    action: 'Thay hẳn bằng người khác',
  },
  replace: {
    open: 'Thay hẳn một người',
    title: 'Thay hẳn một người',
    description:
      'Dùng khi một người nghỉ việc hoặc đổi việc. Đi vắng ít ngày thì dùng Uỷ quyền.',
    from: 'Người nghỉ',
    to: 'Người thay',
    clear: 'Bỏ chọn',
    where: 'Tên người này đang nằm ở',
    noSteps: 'Người này không còn ở bước nào của luồng nào.',
    step: '{{type}}, bước "{{step}}"',
    tasks: '{{count}} việc đang chờ',
    tasksOf: 'của {{name}} ở {{types}} loại.',
    move: 'Chuyển cả {{count}} việc đang chờ sang {{name}}',
    peersFirst: 'Xếp đầu: người đang duyệt cùng loại.',
    theNew: 'người thay',
    note: 'Mỗi luồng bị đổi lưu thành một bản mới và ghi vào Nhật ký của nó.',
    cancel: 'Thôi',
    submit: 'Thay ở {{steps}} bước, chuyển {{tasks}} việc',
    done: 'Đã thay {{from}} bằng {{to}}: {{steps}} bước, {{moved}} việc đã chuyển.',
    failed: 'Không thay được. Thử lại.',
  },
};

export default luotChay;
