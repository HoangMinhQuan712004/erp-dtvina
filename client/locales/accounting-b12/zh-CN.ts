/** B12（服务端部分）的中文：税类别与税则、过账重做工具、科目合并；见 `en-US.ts`。 */

export const errors = {
  ACCOUNTING_TAX_CATEGORY_NAME_TAKEN: '已有同名的税类别。',
  ACCOUNTING_TAX_RULE_TEMPLATE_REQUIRED: '请选择此税则要选用的税费模板。',
  ACCOUNTING_TAX_RULE_DATES: '结束日期不能早于开始日期。',
  ACCOUNTING_TAX_RULE_CONFLICT:
    '已有条件和优先级都相同的税则。请修改优先级或某个条件。',
  ACCOUNTING_TAX_TEMPLATE_CATEGORY_USED:
    '已有同类模板用于该税类别。每个税类别只允许一个模板。',
  ACCOUNTING_TAX_PARTY_NOT_FOUND: '客户或供应商不存在。',
  ACCOUNTING_REPOST_NO_VOUCHERS: '请至少添加一张要重做的凭证。',
  ACCOUNTING_REPOST_TOO_MANY: '每次最多重做 50 张凭证。',
  ACCOUNTING_REPOST_TYPE_NOT_ALLOWED:
    '该凭证类型不允许重做。请在会计设置的允许类型中添加。',
  ACCOUNTING_REPOST_DUPLICATE: '同一凭证列了两次。',
  ACCOUNTING_REPOST_VOUCHER_NOT_FOUND: '凭证不存在。',
  ACCOUNTING_REPOST_VOUCHER_NOT_APPROVED: '只有已批准的凭证才能重做。',
  ACCOUNTING_REPOST_PERIOD_CLOSED: '有凭证落在已结账的会计年度内。',
  ACCOUNTING_REPOST_IN_PROGRESS: '正在重做，请等待完成。',
  ACCOUNTING_REPOST_FINISHED: '此次重做已完成或已取消，不能再次启动。',
  ACCOUNTING_REPOST_NOT_APPROVED: '启动前请先批准重做单。',
  ACCOUNTING_REPOST_PAYMENT_TYPE:
    '只有销售发票、采购发票、会计凭证和付款单有往来账行，且所有凭证必须是所选类型。',
  ACCOUNTING_MERGE_ACCOUNT_LOCKED: '保存后不能更改目标科目。',
  ACCOUNTING_MERGE_BALANCE:
    '合并后余额方向将与目标科目的“余额必须为”设置相反。',
  ACCOUNTING_MERGE_CLOSING_RUNNING: '期末结转凭证正在处理，请等待完成后再合并科目。',
  ACCOUNTING_MERGE_IN_PROGRESS: '正在合并，或已合并完毕，无需再合并。',
  ACCOUNTING_MERGE_NOT_IDLE: '系统正在使用：5 分钟内有分录写入。请稍后再试。',
  ACCOUNTING_MERGE_ROW_DUPLICATE: '同一科目列了两次。',
  ACCOUNTING_MERGE_ROW_TARGET:
    '只能合并分组标志、根类型相同的科目；明细科目还须科目类型相同。',
  ACCOUNTING_MERGE_SAME_ACCOUNT: '不能把科目合并到它自己。',
};

export const catalogTypes = {
  taxCategory: '税类别',
  taxRule: '税则',
  ledgerMerge: '科目合并',
};

export const catalogFields = {
  salesTaxTemplate: '销售税费模板',
  purchaseTaxTemplate: '采购税费模板',
  taxCategory: '税类别',
  customer: '客户',
  supplier: '供应商',
  fromDate: '起始日期',
  toDate: '截止日期',
  priority: '优先级',
  accountName: '科目名称',
  merged: '已合并',
  error: '错误',
  mergeStartedAt: '开始时间',
  ledgerMergeStatus: '状态',
};

export const catalogLines = {
  mergeAccounts: '待合并科目',
};

export const catalogOptions = {
  taxType: { sales: '销售', purchase: '采购' },
  ledgerMergeStatus: {
    pending: '待处理',
    success: '成功',
    partialSuccess: '部分成功',
    error: '错误',
  },
};

const rowFields = {
  voucherType: '凭证类型',
  voucherNo: '凭证',
  voucherNumber: '凭证编号',
  status: '状态',
  traceback: '错误',
};
const rowOptions = {
  pending: '待处理',
  running: '运行中',
  reposted: '已重做',
  skipped: '已跳过',
  failed: '失败',
};

export const repostAccountingLedger = {
  title: '重做总账',
  lines: { vouchers: '凭证' },
  fields: {
    deleteCancelledEntries: '删除已取消的分录',
    repostStatus: '状态',
    errorLog: '错误日志',
    ...rowFields,
  },
  options: {
    repostStatus: {
      queued: '排队中',
      inProgress: '进行中',
      partiallyReposted: '部分重做',
      completed: '已完成',
      failed: '失败',
      cancelled: '已取消',
    },
    status: rowOptions,
  },
  followUps: { runRepost: '重做凭证的账' },
};

export const repostPaymentLedger = {
  title: '重做往来账',
  lines: { repostVouchers: '凭证' },
  fields: {
    postingDate: '过账日期',
    voucherType: '凭证类型',
    addManually: '手动添加凭证',
    repostStatus: '状态',
    repostErrorLog: '错误日志',
    voucherNo: '凭证',
    voucherNumber: '凭证编号',
    status: '状态',
    traceback: '错误',
  },
  options: {
    voucherType: {
      salesInvoice: '销售发票',
      purchaseInvoice: '采购发票',
      journalEntry: '会计凭证',
      paymentEntry: '付款单',
    },
    repostStatus: {
      queued: '排队中',
      completed: '已完成',
      failed: '失败',
    },
    status: rowOptions,
  },
  followUps: { runRepost: '重做往来账' },
};
