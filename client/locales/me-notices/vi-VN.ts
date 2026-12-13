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
    variables: {
      name: 'Tên khoá',
      days: 'Số ngày còn lại',
      person: 'Người nhờ',
    },
  },
  notices: {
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
