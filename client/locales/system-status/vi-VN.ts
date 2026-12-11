/**
 * Cài đặt hệ thống › Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5). One file for the page and for the notices
 * the server writes (`server/locales/*`), so the two never drift.
 */
const systemStatus = {
  title: 'Tình trạng hệ thống',
  description: 'Mọi thứ có đang chạy không.',
  allGood: 'Mọi thứ đang chạy tốt',
  problems_one: '{{count}} chỗ cần xem',
  problems_other: '{{count}} chỗ cần xem',
  checkedAt: 'Kiểm lúc {{time}}',
  recheck: 'Kiểm lại',
  list: 'Các phép kiểm',
  loadFailed: 'Không kiểm được tình trạng hệ thống',
  retry: 'Thử lại',
  levels: { ok: 'Tốt', warn: 'Cần xem', down: 'Hỏng' },
  names: {
    backup: 'Sao lưu',
    email: 'Gửi email',
    jobs: 'Việc chạy nền',
    storage: 'Lưu tệp',
    ai: 'AI',
    disk: 'Dung lượng đĩa',
  },
  details: {
    backup: {
      ok: 'Bản sao lưu gần nhất lúc {{at}}.',
      untracked: 'Chưa theo dõi sao lưu.',
      noOffsite: 'Bản sao lưu lúc {{at}} chưa được chép ra máy khác.',
      failed: 'Lần sao lưu lúc {{at}} bị lỗi.',
      stale: 'Đã hơn 36 giờ chưa có bản mới. Bản gần nhất lúc {{at}}.',
      checkFailed: 'Không đọc được thông tin sao lưu.',
    },
    email: {
      ok: 'Thư gửi đi bình thường.',
      notConfigured: 'Chưa cấu hình máy chủ gửi thư.',
      someFailed_one: '{{count}} thư gửi lỗi trong 24 giờ qua.',
      someFailed_other: '{{count}} thư gửi lỗi trong 24 giờ qua.',
      allFailed_one: 'Thư gửi trong 24 giờ qua đều lỗi ({{count}} thư).',
      allFailed_other: 'Cả {{count}} thư gửi trong 24 giờ qua đều lỗi.',
      checkFailed: 'Không đọc được lịch sử gửi thư.',
    },
    jobs: {
      ok: 'Việc nền đang được xử lý.',
      inProcess: 'Việc nền chạy ngay trong ứng dụng.',
      failed_one: '{{count}} việc bị lỗi trong 24 giờ qua.',
      failed_other: '{{count}} việc bị lỗi trong 24 giờ qua.',
      noWorker: 'Không có tiến trình nào nhận việc.',
      unreachable: 'Không kết nối được hàng đợi việc nền.',
      checkFailed: 'Không xem được hàng đợi việc nền.',
    },
    storage: {
      ok: 'Lưu và đọc tệp được.',
      unreachable: 'Không lưu hoặc không đọc được tệp.',
      checkFailed: 'Không kiểm được nơi lưu tệp.',
    },
    ai: {
      ok_one: '{{count}} máy chạy AI đang kết nối.',
      ok_other: '{{count}} máy chạy AI đang kết nối.',
      none: 'Chưa có máy chạy AI nào kết nối.',
      offline: 'Máy chạy AI mất kết nối từ {{at}}.',
      checkFailed: 'Không đọc được trạng thái máy chạy AI.',
    },
    disk: {
      ok: 'Còn trống {{percent}}% ({{gigabytes}} GB).',
      low: 'Chỉ còn trống {{percent}}% ({{gigabytes}} GB).',
      full: 'Sắp hết chỗ: còn {{percent}}% ({{gigabytes}} GB).',
      checkFailed: 'Không đọc được dung lượng đĩa.',
    },
  },
  actions: {
    emailSettings: 'Xem kênh gửi',
    emailLog: 'Xem thư lỗi',
    jobs: 'Mở Việc nền',
    storage: 'Mở Lưu trữ tệp',
    ai: 'Mở Runner',
  },
  technical: 'Dành cho người kỹ thuật',
  technicalNames: {
    authenticationSettings: 'Xác thực',
    apiKeysSystem: 'API key',
    schedules: 'Tác vụ định kỳ',
    backgroundJobs: 'Việc nền',
    fileStorage: 'Lưu trữ tệp',
    databaseExplorer: 'Cơ sở dữ liệu',
    plugins: 'Plugin',
  },
  technicalLinks: {
    authenticationSettings: 'Cách đăng nhập, mật khẩu',
    apiKeysSystem: 'Cho phần mềm khác kết nối',
    schedules: 'Việc chạy theo lịch',
    backgroundJobs: 'Việc đang chờ, đang chạy, bị lỗi',
    fileStorage: 'Nơi lưu tệp tải lên',
    databaseExplorer: 'Xem các bảng dữ liệu',
    plugins: 'Các phần mở rộng đang cài',
  },
  notices: {
    down: { title: '{{name}} đang hỏng', body: '{{detail}}' },
    recovered: {
      title: '{{name}} đã hết hỏng',
      body: 'Lần kiểm mới nhất không còn thấy lỗi.',
    },
  },
  alerts: {
    backup: 'Sao lưu bị lỗi hoặc đã hơn 36 giờ chưa có bản mới.',
    email: 'Thư gửi trong 24 giờ qua đều lỗi.',
    jobs: 'Việc chạy nền đang không được xử lý.',
    storage: 'Không lưu hoặc không đọc được tệp.',
    ai: 'Máy chạy AI mất kết nối hơn 10 phút.',
    disk: 'Đĩa của máy chủ còn dưới 5% chỗ trống.',
  },
  templates: {
    category: 'Hệ thống',
    recipients: 'Quản trị viên hệ thống',
    down: {
      name: 'Hệ thống có chỗ hỏng',
      trigger: 'Một phép kiểm hỏng hai lần liền (10 phút kiểm một lần)',
    },
    recovered: {
      name: 'Chỗ hỏng đã hết',
      trigger: 'Phép kiểm đã báo hỏng chạy lại được',
    },
    variables: { name: 'Tên chỗ được kiểm', detail: 'Chỗ đó hỏng ra sao' },
    businessRule: 'Mỗi lần hỏng báo một lần, hết hỏng báo một lần.',
    languagePolicy: 'Viết bằng ngôn ngữ mặc định của ứng dụng.',
  },
};

export default systemStatus;
