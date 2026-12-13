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
    variables: {
      name: '密钥名称',
      days: '剩余天数',
      person: '提出请求的人',
    },
  },
  notices: {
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
