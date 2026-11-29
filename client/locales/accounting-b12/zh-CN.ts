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

/** 两个新目录页面（税务类别、税务规则）的文字（U11-B12）。 */
export const catalogScreens = {
  taxCategory: {
    title: '税务类别',
    description:
      '按计税方式给客户和供应商分类（境内、出口、免税…）。税务规则依据它选择税费模板。',
    new: '添加税务类别',
    newTitle: '新税务类别',
    emptyTitle: '暂无税务类别',
    emptyText: '添加税务类别，再指定给客户、供应商或发票。',
  },
  taxRule: {
    title: '税务规则',
    description:
      '发票自动选择税费模板的条件：按客户或客户组、供应商或供应商组、税务类别、商品和日期区间。匹配条件最多的规则优先，其次是优先级更高的。',
    new: '添加税务规则',
    newTitle: '新税务规则',
    emptyTitle: '暂无税务规则',
    emptyText: '发票目前不会自动选择税费模板。添加规则后，选择客户或供应商时模板会自动填入税表。',
  },
};

/** 总账重新过账与付款账重新过账（U11-B12）。 */
export const repostScreen = {
  types: {
    salesInvoice: '销售发票',
    purchaseInvoice: '采购发票',
    journalEntry: '记账凭证',
    paymentEntry: '收付款单',
  },
  new: '添加重新过账单',
  newTitle: '新重新过账单',
  created: '已保存重新过账单 {{number}}。',
  createFailed: '无法保存重新过账单。',
  infoTab: '信息',
  cancelNote: '取消只会停止重新过账，已重新过账的单据保持不变。',
  save: '保存',
  saveApprove: '保存并审批',
  vouchers: '单据',
  add: '添加单据',
  row: '单据 {{row}}',
  max: '每次重新过账最多 {{max}} 张单据。',
  type: '单据类型',
  voucher: '单据',
  voucherNoun: '单据',
  state: '状态',
  pickTypeFirst: '请先选择单据类型',
  noTypes: '尚无允许重新过账的单据类型。请在会计设置的“允许重新过账的单据类型”中添加。',
  autoNote: '保存时会自动取单据：该类型从过账日期起所有已审批的单据。打开“手动添加”可自行选择。',
  autoCount: '已取 {{count}} 张单据。',
  progress: {
    title: '重新过账进度',
    run: '运行',
    retry: '重试',
    queued: '排队中',
    running: '运行中',
    completed: '已完成',
    failed: '出错',
    partial: '部分已重新过账',
    cancelled: '已取消',
    rowsFailed: '{{count}} 张单据出错',
    startFailed: '无法运行，请稍后再试。',
  },
  setting: {
    none: '尚未选择类型',
    add: '添加单据类型',
    remove: '移除 {{name}}',
  },
};

/** 科目合并（U11-B12）。 */
export const ledgerMergeScreen = {
  new: '添加科目合并',
  newTitle: '新科目合并',
  created: '已保存科目合并。',
  createFailed: '无法保存科目合并。',
  infoTab: '信息',
  save: '保存',
  rootType: '根类型',
  accountNoun: '科目',
  targetAccount: '目标科目',
  targetNote: '仅限 {{root}} 类科目',
  rowNote: '与目标科目根类型相同，且同为组或明细',
  kind: '科目种类',
  kindGroup: '组科目',
  kindLedger: '明细科目',
  accounts: '要合并的科目',
  mergeAccount: '合并的科目',
  state: '状态',
  add: '添加科目',
  row: '科目 {{row}}',
  pickTargetFirst: '请先选择目标科目',
  rowState: { pending: '待合并', merged: '已合并', failed: '出错' },
  progress: {
    title: '合并进度',
    start: '开始合并',
    retry: '重试',
    waiting: '待运行',
    running: '合并中',
    success: '成功',
    partialSuccess: '部分成功',
    error: '出错',
    summary: '已合并 {{merged}} / {{total}} 个科目。出错的科目在其行中保留原因，修正后重试。',
    startFailed: '无法运行，请稍后再试。',
  },
  confirm: {
    eyebrow: '科目合并',
    title: '将 {{count}} 个科目合并到 {{account}}？',
    description: '使用这些科目的所有分录、余额和设置都会转到目标科目，被合并的科目随后删除。',
    note: '无法撤销',
    confirm: '合并科目',
  },
};

/** 税务规则选了模板但税表已手工修改时发票上的提示（U11-B12）。 */
export const taxOffer = {
  text: '税务规则选了模板“{{name}}”，但税表已手工修改，因此保持不变。',
  use: '使用模板 {{name}}',
};
