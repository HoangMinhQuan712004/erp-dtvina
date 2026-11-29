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
  lines: { allocationPercentages: '分摊' },
};
