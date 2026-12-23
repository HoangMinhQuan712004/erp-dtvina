/** Lời của thông báo cá nhân: khoá API sắp hết hạn và nhờ quản trị xử lý tài khoản. */
const meNotices = {
  title: 'Thông báo cá nhân',
  templates: {
    category: 'Tài khoản',
    recipients: 'Người sở hữu khoá',
    adminRecipients: 'Quản trị hệ thống',
    apiKeyExpiring: {
      name: 'Khoá API sắp hết hạn',
      trigger: 'Bảy ngày trước khi khoá của một người hết hạn',
    },
    adminReport: {
      name: 'Một người nhờ quản trị xử lý',
      trigger: 'Người chưa được xếp đơn vị bấm "Báo quản trị"',
    },
    accountRecipients: 'Chủ tài khoản',
    passwordReset: {
      name: 'Mật khẩu bị người khác đặt lại',
      trigger: 'Người khác đặt mật khẩu mới cho tài khoản',
    },
    emailChanged: {
      name: 'Email bị người khác đổi',
      trigger: 'Người khác đổi email của tài khoản',
    },
    variables: {
      name: 'Tên khoá',
      days: 'Số ngày còn lại',
      person: 'Người nhờ',
    },
  },
  notices: {
    passwordReset: {
      title: 'Mật khẩu của bạn vừa được đặt lại',
      body: '{{person}} vừa đặt mật khẩu mới cho tài khoản của bạn, các phiên đăng nhập đã kết thúc. Nếu bạn không nhờ việc này, báo quản trị viên.',
    },
    emailChanged: {
      title: 'Email của bạn vừa được đổi',
      body: '{{person}} vừa đổi email của tài khoản bạn, các phiên đăng nhập đã kết thúc. Nếu bạn không nhờ việc này, báo quản trị viên.',
    },
    apiKeyExpiring: {
      title: 'Khoá API sắp hết hạn',
      body: 'Khoá "{{name}}" hết hạn sau {{days}} ngày. Cấp lại khoá để các chương trình đang dùng nó không bị dừng.',
    },
    adminReport: {
      title: '{{person}} nhờ xử lý tài khoản',
      body: '{{person}} chưa được xếp vào đơn vị nào. Hãy xếp vào đơn vị trong Cài đặt, mục Tổ chức.',
    },
  },
};

export default meNotices;
