/** The words of docs/design/cai-dat-gon.md: the common tab strips and the pages that left the accounting settings. */
export const pageTabs = {
  exchangeRates: {
    title: '汇率',
    table: '汇率表',
    source: '自动获取',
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
  ai: {
    title: 'AI',
    agents: '智能体',
    models: '模型',
    runtimes: 'Runner',
    skills: '技能',
    usage: '用量',
  },
};

export const ownPages = {
  company: {
    description: '名称、地址、税号、徽标和金额显示方式。',
    numbers: {
      title: '数字显示',
      description: '金额和数量在屏幕和打印件上的显示方式。',
    },
  },
  closing: '禁止在已锁定期间记账和修改单据。',
  loadChart: '把模板或公司自己的文件载入科目表。',
  exchangeRates: '当某一天没有手工录入的汇率时自动获取。',
  excelHistory: '我的导出和导入记录',
};
