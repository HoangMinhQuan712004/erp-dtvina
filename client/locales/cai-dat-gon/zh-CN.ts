/** The words of docs/design/cai-dat-gon.md: the common tab strips and the pages that left the accounting settings. */
export const pageTabs = {
  quotes: {
    title: '询价与比价',
    rfq: '询价单',
    quotation: '报价单',
  },
  exchangeRates: {
    title: '汇率',
    table: '汇率表',
    source: '自动获取',
  },
  process: {
    title: '审批流程',
    types: '审批流程',
    delegations: '委托',
    runs: '运行记录',
  },
  inbox: {
    title: '收件箱和我的待办',
    inbox: '收件箱',
    todos: '我的待办',
  },
  print: {
    title: '打印',
    templates: '打印模板',
    letterHeads: '信头',
    terms: '条款',
    headings: '打印标题',
    tags: '数据标签',
    log: '日志',
  },
  audit: {
    title: '日志',
    events: '操作记录',
    excel: 'Excel 导入导出',
    retention: '保留期限',
    excelSettings: 'Excel 限制',
  },
  system: {
    title: '系统状态',
    status: '状态',
    jobs: '后台任务',
    schedules: '定时任务',
    storage: '文件存储',
    authentication: '身份验证',
    apiKeys: 'API 密钥',
    database: '数据库',
    plugins: '插件',
  },
  ai: {
    title: 'AI',
    agents: '总览',
    models: '模型服务',
    runtimes: '运行位置',
    skills: '技能',
    usage: '用量',
    chat: {
      questionsHint: '询问公司的数据。选择一个问题放入输入框，再发送。',
      questions: {
        payable: '应付账款逾期情况如何？',
        profit: '今年的收入和费用如何？',
        position: '目前的财务状况如何？',
        margin: '本期毛利和净利是多少？',
      },
      reading: '正在读取报表…',
      read: '已读取：{{source}}',
      truncated: '结果较长，只取了前一部分。请缩短期间或增加筛选后再问。',
      failed: '无法读取报表。',
    },
    setup: {
      title: '开始使用 AI 助手',
      done: '已完成',
      pending: '未完成',
      error: '无法读取设置状态。',
      retry: '重试',
      connect: {
        title: '连接 runner 或模型服务',
        description:
          'runner 是装有 Claude Code 或 Codex 的机器。也可以在“模型服务”标签添加模型服务。',
        action: '添加 runner',
      },
      agent: {
        title: '启用智能体并设置团队默认智能体',
        description: '员工不必每次都选择智能体。',
        action: '打开智能体标签',
      },
      grant: {
        title: '授予人员“使用 AI 助手”权限',
        description: '在“角色”的“权限”中找到“AI 助手”，再把角色分配给人员。',
        action: '打开角色',
      },
      try: {
        title: '问一个问题',
        description: '点击页面顶部的 ✦。',
        action: '打开助手',
      },
    },
    usageNote:
      '登录 Claude 或 ChatGPT 订阅的 runner 不按 token 计费，所以费用列显示“—”。只有在“价格”标签填写了价格的模型服务才有费用。',
  },
};

export const ownPages = {
  company: {
    description: '名称、地址、税号、徽标和金额显示方式。',
    numbers: {
      title: '所有界面和打印件中的数字显示方式',
      description: '金额和数量在屏幕和打印件上的显示方式。',
    },
  },
  closing: '禁止在已锁定期间记账和修改单据。',
  loadChart: '把模板或公司自己的文件载入科目表。',
  exchangeRates: '当某一天没有手工录入的汇率时自动获取。',
  excelHistory: '我的导出和导入记录',
};
