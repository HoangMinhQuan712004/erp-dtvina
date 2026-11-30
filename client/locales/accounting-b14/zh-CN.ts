/** B14 words (server part): the letters, journal entry template, auto repeat and subscription; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_MAIL_NOT_CONFIGURED: '尚未为通知配置邮件渠道。',
  ACCOUNTING_MAIL_SWITCHED_OFF: '此通知的邮件已在系统设置 › 通知中关闭。',
  ACCOUNTING_MAIL_RECIPIENT: '请至少填写一个有效的邮箱地址。',
  ACCOUNTING_DUNNING_MAIL_STATE: '发送前请先批准催款单。',
  ACCOUNTING_PAYREQ_MAIL_STATE: '无法发送付款链接:请求必须已批准、为收款类型,且尚未发起或已付款。',
  ACCOUNTING_JET_PARTY_TYPE: '往来方类型仅适用于应收或应付科目。',
  ACCOUNTING_JET_PARTY: '请先选择往来方类型再选往来方。',
  ACCOUNTING_AR_DOCTYPE: '此类单据不能自动重复。',
  ACCOUNTING_AR_REFERENCE: '请选择存在的单据。',
  ACCOUNTING_AR_ALREADY_REPEATING: '该单据已被另一个自动重复使用。',
  ACCOUNTING_AR_END_BEFORE_START: '结束日期不能早于开始日期。',
  ACCOUNTING_AR_END_TODAY: '结束日期不能是今天。',
  ACCOUNTING_AR_END_START_SAME: '结束日期不能与开始日期相同。',
  ACCOUNTING_AR_RECIPIENTS_MISSING: '请填写邮件通知的收件人。',
  ACCOUNTING_AR_RECIPIENT_INVALID: '有收件人不是有效的邮箱地址。',
  ACCOUNTING_AR_DAY_REPEATED: '星期中的某一天重复列出。',
  ACCOUNTING_AR_NEXT_AFTER_END: '下次执行日期晚于结束日期。',
  ACCOUNTING_AR_REPEAT_DAY: '每月的日期必须在 1 到 31 之间。',
  ACCOUNTING_SUBPLAN_INTERVAL_COUNT: '计费间隔数至少为 1。',
  ACCOUNTING_SUBPLAN_PRICE: '套餐价格不能为负,按价目表定价的套餐必须有价目表。',
  ACCOUNTING_SUB_PARTY: '往来方必须是存在的客户或供应商。',
  ACCOUNTING_SUB_PLANS: '请至少添加一个套餐。',
  ACCOUNTING_SUB_PLAN_REPEATED: '套餐重复列出。',
  ACCOUNTING_SUB_BILLING_CYCLE: '所有套餐的计费周期和间隔数必须相同。',
  ACCOUNTING_SUB_TRIAL_ORDER: '试用结束不能早于试用开始。',
  ACCOUNTING_SUB_TRIAL_END_REQUIRED: '有试用开始日期时必须填写试用结束日期。',
  ACCOUNTING_SUB_TRIAL_AFTER_START: '试用不能晚于订阅开始。',
  ACCOUNTING_SUB_END_DATE: '结束日期必须晚于第一个计费周期。',
  ACCOUNTING_SUB_CALENDAR_END: '按日历月计费必须填写结束日期。',
  ACCOUNTING_SUB_CALENDAR_MONTH: '按日历月计费要求计费周期为月。',
  ACCOUNTING_SUB_CURRENCY: '往来方的结算币种必须与套餐币种一致。',
  ACCOUNTING_SUB_DAYS: '期前天数不能为负。',
  ACCOUNTING_SUB_LOCKED: '已有发票的订阅不能更改套餐或开始日期。',
  ACCOUNTING_SUB_ALREADY_CANCELLED: '订阅已取消。',
  ACCOUNTING_SUB_NOT_CANCELLED: '只有已取消的订阅才能重新启动。',
  ACCOUNTING_SUB_BUSY: '订阅正在处理,请稍后再试。',
  ACCOUNTING_SUB_FUTURE: '下一个周期尚未开始。',
};

export const notices = {
  category: '会计',
  contributor: '会计',
  languagePolicy: '所有收件人均使用应用的默认语言。',
  dunningLetter: {
    name: '催款函',
    trigger: '有人将已批准的催款单发给客户',
    recipients: '发送对话框中填写的地址(默认为催款单的联系邮箱)',
    rule: '仅邮件。包含催款类型的信函正文、逾期款项和合计;有人操作前不会发送。',
    title: '{{type}} {{number}}',
    body: '尊敬的 {{customerName}}:\n\n{{bodyText}}\n\n逾期款项(发票 | 级别 | 到期日 | 天数 | 未付 | 利息):\n{{overduePayments}}\n\n未付总额:{{totalOutstanding}}\n催款费:{{dunningFee}}\n利息:{{totalInterest}}\n总计:{{grandTotal}}\n\n{{closingText}}',
  },
  paymentRequest: {
    name: '付款请求邮件',
    trigger: '有人发送(或重发)已批准的付款请求',
    recipients: '付款请求上的邮箱',
    rule: '仅邮件。付款请求的主题和内容;有人操作前不会发送。',
    title: '{{subject}}',
    body: '{{message}}',
    defaultSubject: '付款请求 {{invoiceNumber}}',
    defaultMessage:
      '尊敬的 {{partyName}}，请就 {{invoiceNumber}} 支付 {{amount}} {{currency}}。',
  },
  autoRepeatCreated: {
    name: '自动重复已创建单据',
    trigger: '启用邮件通知的自动重复已创建下一张单据',
    recipients: '自动重复上设置的收件人',
    rule: '仅邮件,且仅当自动重复启用邮件通知时。',
    title: '新{{doctype}}:{{number}}',
    body: '{{message}}\n\n{{doctype}} {{number}} 由自动重复 {{autoRepeat}} 创建。',
  },
  autoRepeatFailed: {
    name: '自动重复失败',
    trigger: '自动重复无法创建单据,已被停用',
    recipients: '创建该自动重复的人',
    rule: '收件箱;若该人有邮箱则同时发邮件。自动重复保持停用,直至有人修复。',
    title: '自动重复 {{autoRepeat}} 失败',
    body: '{{doctype}} {{reference}} 无法重复,自动重复已停用:{{error}}',
  },
  variables: {
    type: '催款类型',
    number: '单据编号',
    postingDate: '过账日期',
    customerName: '客户名称',
    addressDisplay: '客户地址',
    bodyText: '信函正文',
    closingText: '信函结尾',
    overduePayments: '逾期款项,每行一笔',
    totalOutstanding: '未付总额',
    dunningFee: '催款费',
    totalInterest: '利息合计',
    grandTotal: '总计',
    subject: '主题',
    invoiceType: '发票类型',
    invoiceNumber: '发票编号',
    partyName: '往来方名称',
    message: '内容',
    doctype: '单据类型',
    autoRepeat: '自动重复',
    reference: '源单据',
    error: '失败原因',
  },
};

/** The catalog type names of the B14 screens (`catalogs.types`). */
export const catalogTypes = {
  journalEntryTemplate: '日记账模板',
  autoRepeat: '自动重复',
  subscriptionPlan: '订阅计划',
  subscription: '订阅',
};

export const paymentEntryFields = {
  autoRepeat: '自动重复',
};

export const paymentRequestLines = {
  subscriptionPlans: '订阅计划',
};

export const invoiceFields = {
  subscription: '订阅',
  fromDate: '计费期起',
  toDate: '计费期止',
};

export const journalEntryFields = {
  fromTemplate: '来自模板',
  autoRepeat: '自动重复',
};

export const journalEntryTemplate = {
  fields: {
    voucherType: '凭证类型',
    isOpening: '期初凭证',
    multiCurrency: '多币种',
    account: '科目',
    partyType: '往来类型',
    party: '往来方',
    costCenter: '成本中心',
  },
  options: {
    voucherType: {
      journalEntry: '日记账凭证',
      interCompanyJournalEntry: '公司间日记账',
      bankEntry: '银行凭证',
      cashEntry: '现金凭证',
      creditCardEntry: '信用卡凭证',
      debitNote: '借项通知单',
      creditNote: '贷项通知单',
      contraEntry: '对销凭证',
      exciseEntry: '消费税凭证',
      writeOffEntry: '核销凭证',
      openingEntry: '期初凭证',
      depreciationEntry: '折旧凭证',
      exchangeRateRevaluation: '汇率重估',
    },
    partyType: {
      customer: '客户',
      supplier: '供应商',
    },
  },
  lines: {
    accounts: '科目',
  },
};

export const autoRepeat = {
  fields: {
    referenceDoctype: '单据类型',
    referenceDocument: '单据',
    startDate: '开始日期',
    endDate: '结束日期',
    disabled: '停用',
    frequency: '频率',
    repeatOnDay: '每月重复日',
    nextScheduleDate: '下次日期',
    notifyByEmail: '邮件通知',
    recipients: '收件人',
    template: '邮件模板',
    subject: '主题',
    message: '内容',
    printFormat: '打印格式',
    repeatStatus: '状态',
    repeatOnLastDay: '每月最后一天重复',
    submitOnCreation: '创建时提交',
    attachPrint: '附上打印件',
    lastError: '最近错误',
    day: '星期',
    user: '被分配人',
    generateSeparateDocumentsForEachAssignee: '为每个被分配人分别生成单据',
  },
  options: {
    referenceDoctype: {
      journalEntry: '日记账凭证',
      paymentEntry: '付款凭证',
    },
    frequency: {
      daily: '每天',
      weekly: '每周',
      fortnightly: '每两周',
      monthly: '每月',
      quarterly: '每季度',
      halfYearly: '每半年',
      yearly: '每年',
    },
    repeatStatus: {
      active: '启用',
      disabled: '已停用',
      completed: '已完成',
    },
    day: {
      monday: '星期一',
      tuesday: '星期二',
      wednesday: '星期三',
      thursday: '星期四',
      friday: '星期五',
      saturday: '星期六',
      sunday: '星期日',
    },
  },
  lines: {
    repeatOnDays: '重复的星期',
    assignee: '被分配人',
  },
};

export const subscriptionPlan = {
  fields: {
    currency: '币种',
    item: '物料',
    priceDetermination: '定价方式',
    cost: '价格',
    priceList: '价格表',
    billingInterval: '计费周期',
    billingIntervalCount: '周期数',
    costCenter: '成本中心',
  },
  options: {
    priceDetermination: {
      fixedRate: '固定价格',
      basedOnPriceList: '按价格表',
      monthlyRate: '按月计价',
    },
    billingInterval: {
      day: '日',
      week: '周',
      month: '月',
      year: '年',
    },
  },
};

export const subscription = {
  fields: {
    partyType: '往来类型',
    party: '往来方',
    startDate: '开始日期',
    endDate: '结束日期',
    trialPeriodStart: '试用开始',
    trialPeriodEnd: '试用结束',
    subscriptionStatus: '状态',
    cancelationDate: '取消日期',
    cancelAtPeriodEnd: '期末取消',
    currentInvoiceStart: '当前发票起',
    currentInvoiceEnd: '当前发票止',
    nextBillingPeriodStart: '下个计费期起',
    nextBillingPeriodEnd: '下个计费期止',
    daysUntilDue: '到期天数',
    generateInvoiceAt: '开票时间',
    numberOfDays: '期前天数',
    generateNewInvoicesPastDueDate: '发票逾期后仍生成新发票',
    submitInvoice: '提交发票',
    followCalendarMonths: '按日历月',
    costCenter: '成本中心',
    salesTaxTemplate: '销售税费模板',
    purchaseTaxTemplate: '采购税费模板',
    applyAdditionalDiscount: '附加折扣基于',
    additionalDiscountPercentage: '附加折扣(%)',
    additionalDiscountAmount: '附加折扣金额',
    plan: '计划',
    qty: '数量',
  },
  options: {
    partyType: {
      customer: '客户',
      supplier: '供应商',
    },
    subscriptionStatus: {
      trialing: '试用中',
      active: '有效',
      gracePeriod: '宽限期',
      cancelled: '已取消',
      unpaid: '未付款',
      completed: '已完成',
      refunded: '已退款',
    },
    generateInvoiceAt: {
      endOfPeriod: '后付(期末开票)',
      beginningOfPeriod: '预付(期初开票)',
      daysBefore: '期前 N 天开票',
    },
    applyAdditionalDiscount: {
      grandTotal: '总计',
      netTotal: '净额',
    },
  },
  lines: {
    plans: '计划',
  },
};
