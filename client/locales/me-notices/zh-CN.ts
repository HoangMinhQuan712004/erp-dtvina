/** `vi-VN.ts` 的中文。 */
const meNotices = {
  title: '个人通知',
  templates: {
    category: '账户',
    recipients: '密钥的持有人',
    adminRecipients: '系统管理员',
    apiKeyExpiring: {
      name: 'API 密钥即将到期',
      trigger: '某人的密钥到期前七天',
    },
    adminReport: {
      name: '有人请管理员处理',
      trigger: '未分配单位的人点击“通知管理员”',
    },
    accountRecipients: '账户所有者',
    passwordReset: {
      name: '密码被他人重置',
      trigger: '他人为账户设置新密码',
    },
    emailChanged: {
      name: '邮箱被他人更改',
      trigger: '他人更改账户邮箱',
    },
    variables: {
      name: '密钥名称',
      days: '剩余天数',
      person: '提出请求的人',
    },
  },
  notices: {
    passwordReset: {
      title: '您的密码已被重置',
      body: '{{person}} 为您的账户设置了新密码，登录会话已结束。如果不是您请求的，请告知管理员。',
    },
    emailChanged: {
      title: '您的邮箱已被更改',
      body: '{{person}} 更改了您账户的邮箱，登录会话已结束。如果不是您请求的，请告知管理员。',
    },
    apiKeyExpiring: {
      title: 'API 密钥即将到期',
      body: '密钥“{{name}}”将在 {{days}} 天后到期。请重新签发，以免使用它的程序中断。',
    },
    adminReport: {
      title: '{{person}} 请求处理账户',
      body: '{{person}} 尚未分配到任何单位。请在“设置”的“组织”中为其分配单位。',
    },
  },
};

export default meNotices;
