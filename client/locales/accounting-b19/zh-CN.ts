/** B19 文案（服务端部分）：递延收入与费用、摊销运行及其错误；见 `vi-VN.ts`。 */

export const errors = {
  ACCOUNTING_DEFERRED_ACCOUNT_REQUIRED: '请选择该行的递延收入或费用科目，或在物料或公司上设置默认科目。',
  ACCOUNTING_DEFERRED_ACCOUNT_INVALID: '递延科目必须是在用的明细科目。',
  ACCOUNTING_DEFERRED_DATES_REQUIRED: '请填写递延行的服务开始日期和结束日期。',
  ACCOUNTING_DEFERRED_START_AFTER_END: '服务开始日期不能晚于服务结束日期。',
  ACCOUNTING_DEFERRED_END_BEFORE_POSTING: '服务结束日期不能早于发票的记账日期。',
  ACCOUNTING_DEFERRED_STOP_BEFORE_START: '服务停止日期不能早于服务开始日期。',
  ACCOUNTING_DEFERRED_STOP_AFTER_END: '服务停止日期不能晚于服务结束日期。',
  ACCOUNTING_DEFERRED_STOP_CHANGED: '服务停止日期一经设置不能更改。',
  ACCOUNTING_DEFERRED_REPOST_BLOCKED: '含递延收入或费用的发票不能重新记账。',
  ACCOUNTING_DEFERRED_PROCESS_DATES: '结束日期不能早于开始日期。',
  ACCOUNTING_DEFERRED_PROCESS_MANUAL: '自动入账开启时不能手工创建摊销运行。请先在会计设置中关闭“自动入账到期的摊销期间”后重试。',
  ACCOUNTING_DEFERRED_PROCESS_FAILED: '摊销运行有部分行未能记账；请查看该运行的错误列表。',
  ACCOUNTING_DEFERRED_CALLER: '没有可执行摊销运行的人员。',
  ACCOUNTING_DEFERRED_SCHEDULE_TYPE: '该发票没有递延行。',
  ACCOUNTING_SETTINGS_DEFERRED_BASIS: '递延分录的计算依据必须是按天或按月。',
};

/** The deferred cells of an invoice row (`accounting.invoice.fields`). */
export const invoiceFields = {
  enableDeferredRevenue: '递延收入',
  deferredRevenueAccount: '递延收入科目',
  enableDeferredExpense: '递延费用',
  deferredExpenseAccount: '递延费用科目',
  serviceStartDate: '服务开始日期',
  serviceEndDate: '服务结束日期',
  serviceStopDate: '服务停止日期',
};

export const processDeferred = {
  title: '摊销运行',
  fields: {
    type: '类型',
    startDate: '开始日期',
    endDate: '结束日期',
    postingDate: '记账日期',
    account: '递延科目',
  },
  options: {
    type: {
      income: '递延收入',
      expense: '递延费用',
    },
  },
};

/** The notice of a run that left rows unbooked; merged into `accounting.notices` by the locale index. */
export const notices = {
  deferredFailed: {
    name: '摊销运行失败',
    trigger: '摊销运行有部分发票行未能记账',
    recipients: '创建该运行的人（每小时后台任务为公司负责人）',
    rule: '站内收件箱；若该人有邮箱地址则同时发邮件。失败的行会在下次运行时重试。',
    title: '摊销运行 {{number}} 有行未能记账',
    body: '截至 {{endDate}} 的{{type}}摊销运行 {{number}} 有 {{count}} 行未记账：\n{{errors}}',
  },
  variables: {
    endDate: '运行的结束日期',
    count: '失败的行数',
    errors: '失败的行及原因',
  },
};
