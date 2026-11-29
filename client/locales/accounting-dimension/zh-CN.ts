/** B11 的中文文案：会计维度、维度过滤器、成本中心分摊和项目；英文版见 `en-US.ts`。 */

export const errors = {
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE:
    '不能用这个目录建立会计维度。请选择不属于账簿的目录。',
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE_USED: '这个目录已经是一个会计维度。',
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE_LOCKED: '会计维度的目录创建后不能更改。',
  ACCOUNTING_DIMENSION_DEFAULTS_ONE: '默认值只能有一行：应用只有一家公司。',
  ACCOUNTING_DIMENSION_DEFAULT_VALUE: '默认值不是该维度目录中的记录。',
  ACCOUNTING_DIMENSION_OFFSETTING_ACCOUNT_REQUIRED:
    '要自动生成平衡分录，请选择对冲科目。',
  ACCOUNTING_DIMENSION_NO_FREE_SLOT:
    '五个会计维度位置已用完（含已停用的）：维度会为已记账的分录保留位置。',
  ACCOUNTING_DIMENSION_SLOT_LOCKED: '维度的位置由系统分配，不能更改。',
  ACCOUNTING_DIMENSION_IN_USE: '这个维度在总账中已有分录。请停用而不是删除。',
  ACCOUNTING_DIMENSION_FORBIDDEN: '您无权修改会计维度。',
  ACCOUNTING_DIMENSION_VALUE_UNKNOWN: '这个值不是该维度中的记录。',
  ACCOUNTING_DIMENSION_FILTER_DIMENSION: '请选择成本中心、项目或某个会计维度。',
  ACCOUNTING_DIMENSION_FILTER_ACCOUNT_USED:
    '这个科目已在同一维度的另一个过滤器中。',
  ACCOUNTING_DIMENSION_REQUIRED_PL: '收入或费用分录必须填写这个维度的值。',
  ACCOUNTING_DIMENSION_REQUIRED_BS:
    '资产、负债或权益分录必须填写这个维度的值。',
  ACCOUNTING_DIMENSION_MANDATORY_ACCOUNT:
    '过滤器要求这个科目必须填写该维度。请填写。',
  ACCOUNTING_DIMENSION_VALUE_NOT_ALLOWED:
    '过滤器不允许这个科目使用该维度的这个值。',
  ACCOUNTING_CCA_PERCENTAGE: '每个比例必须大于 0 且不超过 100。',
  ACCOUNTING_CCA_PERCENTAGE_TOTAL: '比例之和必须正好是 100。',
  ACCOUNTING_CCA_VALID_FROM: '生效日期必须晚于主成本中心的最后一笔分录。',
  ACCOUNTING_CCA_DUPLICATE:
    '已有一份已批准的分摊，主成本中心和开始日期都相同。',
  ACCOUNTING_CCA_COST_CENTER_GROUP: '不能分摊给分组。请选择可记账的成本中心。',
  ACCOUNTING_CCA_COST_CENTER_DISABLED: '这个成本中心已停用。',
  ACCOUNTING_CCA_MAIN_IN_CHILDREN:
    '主成本中心不能出现在接收分摊的成本中心列表里。',
  ACCOUNTING_CCA_MAIN_IS_CHILD: '这个成本中心已是另一份已批准分摊的接收方。',
  ACCOUNTING_CCA_CHILD_IS_MAIN:
    '列表中的某个成本中心是另一份已批准分摊的主成本中心。',
  ACCOUNTING_CCA_FORBIDDEN: '您无权修改成本中心分摊。',
  ACCOUNTING_PROJECT_DATES: '预计结束日期不能早于预计开始日期。',
};

export const catalogTypes = {
  project: '项目',
  accountingDimension: '会计维度',
  accountingDimensionFilter: '会计维度过滤器',
};
export const catalogFields = {
  status: '状态',
  expectedStartDate: '预计开始日期',
  expectedEndDate: '预计结束日期',
  notes: '备注',
  slot: '位置',
  accountingDimension: '维度',
  fieldname: '字段',
  allowOrRestrict: '允许或限制',
  applyRestrictionOnValues: '应用于下面的值',
  defaultDimension: '默认值',
  mandatoryForBs: '资产负债科目必填',
  mandatoryForPl: '收入和费用科目必填',
  automaticallyPostBalancingAccountingEntry: '自动生成平衡分录',
  offsettingAccount: '对冲科目',
  filterAccount: '科目',
  isMandatory: '必填',
  dimensionValue: '值',
};
export const catalogLines = {
  dimensionDefaults: '默认值',
  dimensionFilterAccounts: '适用科目',
  dimensionFilterValues: '值',
};
export const catalogOptions = {
  status: {
    open: '进行中',
    onHold: '暂停',
    completed: '已完成',
    cancelled: '已取消',
  },
  allowOrRestrict: { allow: '仅允许', restrict: '限制' },
};

export const dimension = {
  source: {
    placeholder: '选择目录',
    none: '没有可选的目录',
    loading: '加载中',
    valuePlaceholder: '选择取值',
    needDimension: '请先选择维度',
  },
  fold: {
    title: '会计维度',
    none: '未选择',
    fromHead: '同表头',
  },
  fields: {
    dimension1: '维度 1',
    dimension2: '维度 2',
    dimension3: '维度 3',
    dimension4: '维度 4',
    dimension5: '维度 5',
    project: '项目',
  },
};

export const costCenterAllocation = {
  title: '成本中心分摊',
  fields: {
    mainCostCenter: '主成本中心',
    validFrom: '生效日期',
    costCenter: '成本中心',
    percentage: '比例',
  },
  screen: {
    createFailed: '分配没有保存。',
    created: '分配 {{number}} 已保存。',
    save: '保存',
    saveApprove: '保存并审核',
    infoTab: '信息',
    cancelNote: '取消后，之后做的凭证不再按此分配拆分；已记账的分录不变。',
    later: '分配 {{allocation}} 从 {{from}} 起适用于同一个主成本中心，所以这一条只适用到前一天。',
    totalOk: '合计 {{total}}%',
    totalOff: '合计 {{total}}%，相差 {{rest}}%。合计必须为 100%。',
    totalHint: '各行占比合计必须为 100%。',
    new: '添加分配',
    newTitle: '新成本中心分配',
  },
  lines: { allocationPercentages: '分摊' },
};

/** `catalogs.<key>`: the texts of the three catalog screens. */
export const catalogScreens = {
  project: {
    title: '项目',
    description:
      '可记在凭证上的项目，用来按项目查看损益。',
    new: '添加项目',
    newTitle: '新项目',
    emptyTitle: '还没有项目',
    emptyText: '添加项目，记在发票、付款凭证和会计分录上。',
  },
  accountingDimension: {
    title: '会计维度',
    description:
      '除科目和成本中心之外的维度（部门、地区、销售渠道……），记在凭证上，也可用来筛选报表。最多 5 个。',
    new: '添加维度',
    newTitle: '新会计维度',
    emptyTitle: '还没有会计维度',
    emptyText: '添加第一个维度，然后在会计设置中启用会计维度。',
  },
  accountingDimensionFilter: {
    title: '会计维度筛选',
    description:
      '按科目限制某个维度的取值：只允许或禁止部分值，或要求必须选择该维度。',
    new: '添加筛选',
    newTitle: '新维度筛选',
    emptyTitle: '还没有维度筛选',
    emptyText: '添加筛选，在某些科目上限制维度的取值。',
  },
};

export const catalogGroups = { accountingDimensions: '会计维度' };
