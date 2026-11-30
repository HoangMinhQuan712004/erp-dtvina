/** B18 words (screen part): the budget's screens, its report and the notices on a voucher; the server's field words are `accounting-b18`. */

/** 预算界面 (`accounting.budgetScreen`)。 */
export const budgetScreen = {
  new: '新增预算',
  newTitle: '新预算',
  created: '预算已创建',
  createFailed: '无法创建预算',
  infoTab: '详情',
  distributionTab: '分配期间',
  cancelNote: '作废预算后不再检查支出，总账不变。',
  save: '保存草稿',
  saveApprove: '保存并审批',
  control: '超出预算时',
  actionAnnual: '超出年度预算',
  actionMonthly: '超出累计月度预算',
  actionStop: '停止',
  actionWarn: '警告',
  actionIgnore: '忽略',
  groups: {
    materialRequest: '物料申请',
    purchaseOrder: '采购订单',
    actual: '实际费用',
    cumulative: '累计费用',
  },
  cumulativeNote: '合并采购订单、物料申请和实际费用。',
  needStock: '需要库存模块',
  revisionOf: '修订自',
  revisedTo: '已修订为',
  openBudget: '打开 {{number}}',
  revise: '修订',
  reviseTitle: '修订此预算？',
  reviseText: '当前预算将被作废，并生成一份新的草稿供您修改。',
  reviseConfirm: '修订',
  reviseKeep: '保持不变',
  revised: '已创建修订草稿',
  reviseFailed: '无法修订预算',
  afterApprovalTitle: '审批后修改动作',
  afterApprovalHint: '审批后只能修改动作。要改金额或期间，请修订预算。',
  afterApprovalSave: '保存动作',
  afterApprovalSaved: '动作已保存',
  afterApprovalFailed: '无法保存动作',
  distribution: {
    title: '预算期间',
    emptyTitle: '还没有期间',
    emptyText: '保存预算时会生成各期间。',
    equalNote: '各期间平均分配。关闭“平均分配”后可逐期修改。',
    manualNote: '修改每期的金额或百分比，另一项会自动计算。',
    start: '开始',
    end: '结束',
    amount: '金额',
    percent: '百分比',
    total: '合计',
    mismatchAmount: '各期合计为 {{total}}，必须等于预算金额 {{budget}}。',
    mismatchPercent: '百分比合计为 {{total}}，必须等于 100。',
    unsaved: '已修改。保存预算后生效。',
  },
};

/** 预算与实际报表 (`accounting.budgetReport`)。 */
export const budgetReport = {
  menu: '预算与实际',
  title: '预算与实际',
  groupTitle: '预算',
  filters: {
    fromYear: '起始年度',
    toYear: '截止年度',
    period: '期间',
    against: '预算对象',
    values: '值',
    addValue: '添加{{name}}',
    cumulative: '累计',
    cumulativeChip: '累计',
    cumulativeHint: '每期加上之前各期。',
  },
  periods: {
    monthly: '按月',
    quarterly: '按季',
    halfYearly: '按半年',
    yearly: '按年',
  },
  columns: {
    account: '科目',
    budget: '预算',
    actual: '实际',
    variance: '差异',
    total: '合计',
  },
  label: {
    month: '{{year}}年{{month}}月',
    span: '{{year}}年{{from}}-{{to}}月',
    spanAcross: '{{fromYear}}年{{from}}月-{{toYear}}年{{to}}月',
    year: '{{year}}年',
  },
  chart: {
    title: '各期预算与实际',
    budget: '预算',
    actual: '实际',
    summary: '{{count}} 个期间的预算与实际柱状图，为所有行之和。',
  },
  emptyTitle: '此范围内没有预算',
  emptyText: '请选择其他年度，或为这些年度建立已审批的预算。',
  noYears: '还没有会计年度',
  openLedger: '打开 {{account}} 的总账',
};

/** 凭证上的预算超出提示与错误 (`accounting.budgetNotice`)。 */
export const budgetNotice = {
  warningTitle: '此凭证使预算超支',
  warningTitleMany: '此凭证使 {{count}} 项预算超支',
  blockedTitle: '无法审批：超出预算',
  previewTitle: '审批将使预算超支',
  openBudget: '打开预算 {{number}}',
  open: '打开预算',
  exceptionRole: '预算设为停止，但您的例外角色允许审批。',
  sentence: {
    annual:
      '科目 {{account}} 在{{against}} {{value}} 的预算 {{number}} 全年为 {{limit}}。此凭证超出 {{excess}}。',
    monthly:
      '科目 {{account}} 在{{against}} {{value}} 的预算 {{number}} 累计至本月为 {{limit}}。此凭证超出 {{excess}}。',
    cumulativeAnnual:
      '科目 {{account}} 在{{against}} {{value}} 的预算 {{number}} 全年为 {{limit}}。连同采购订单和物料申请合计，此凭证超出 {{excess}}。',
    cumulativeMonthly:
      '科目 {{account}} 在{{against}} {{value}} 的预算 {{number}} 累计至本月为 {{limit}}。连同采购订单和物料申请合计，此凭证超出 {{excess}}。',
  },
  against: {
    costCenter: '成本中心',
    project: '项目',
    dimension: '维度',
  },
};
