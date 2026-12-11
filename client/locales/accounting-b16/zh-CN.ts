/** B16 第一部分用语(服务器部分):科目类别与财务报表模板。 */

export const errors = {
  ACCOUNTING_NOTE_FORM:
    '该附注表格不属于所选会计年度所用的报表组合（微型企业：B09-DNSN；不满足持续经营：B09-DNNKLT；其余：B09-DNN），或公司未采用第133号通知。',
  ACCOUNTING_NOTE_LOCKED: '已建立的附注，其会计年度和表格不能更改。',
  ACCOUNTING_NOTE_FINAL: '附注已定稿。请先重新打开再修改。',
  ACCOUNTING_NOTE_STALE: '附注已被他人修改。请重新加载后再修改。',
  ACCOUNTING_NOTE_CELL: '该单元格不可手工填写，或所填数字无效。',
  ACCOUNTING_ACCOUNT_CATEGORY_IN_USE:
    '该类别正被科目或模板行使用,请先更改它们。',
  ACCOUNTING_REPORT_TEMPLATE_CODE_INVALID:
    '引用代码只能包含字母、数字和下划线,且不能以数字开头。',
  ACCOUNTING_REPORT_TEMPLATE_CODE_RESERVED:
    '该引用代码是公式语言的保留名称,请换一个。',
  ACCOUNTING_REPORT_TEMPLATE_CODE_DUPLICATE:
    '该引用代码已被本模板的其他行使用。',
  ACCOUNTING_REPORT_TEMPLATE_REQUIRED: '此行需要填写所指的字段。',
  ACCOUNTING_REPORT_TEMPLATE_FILTER: '无法读取此行的科目筛选条件。',
  ACCOUNTING_REPORT_TEMPLATE_FORMULA: '无法读取此行的公式。',
  ACCOUNTING_REPORT_TEMPLATE_FORMULA_NAME: '公式引用了本模板中不存在的行。',
  ACCOUNTING_REPORT_TEMPLATE_CYCLE: '公式之间循环引用。',
  ACCOUNTING_REPORT_TEMPLATE_SOURCE_UNKNOWN: '此行的自定义来源尚未注册。',
  ACCOUNTING_REPORT_TEMPLATE_SOURCE_PARAMS: '自定义来源的参数无效。',
  ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND: '未找到报表模板。',
  ACCOUNTING_REPORT_TEMPLATE_DISABLED: '该报表模板已停用。',
  ACCOUNTING_REPORT_TEMPLATE_DIVIDE_BY_ZERO: '某个公式除以零,请检查所指的行。',
  ACCOUNTING_REPORT_RUN_NOT_FOUND: '未找到报表运行记录。',
  ACCOUNTING_REPORT_UNASSIGNED_ACCOUNTS:
    '有余额的科目尚未分配 TT99 类别,请在会计设置中分配。',
};

export const catalogTypes = {
  accountCategory: '科目报表类别',
  financialReportTemplate: '财务报表模板',
};

/** `accounting.fields` of the account catalog. */
export const accountFields = {
  accountCategory: '报表类别',
};

/** `accounting.financialReport`: the fields, options and lines of the two catalogs. */
export const financialReport = {
  fields: {
    description: '说明',
    rootType: '根类型',
    reportType: '报表类型',
    columnLayout: '列布局',
    compareDefault: '对比',
    negativeStyle: '负数',
    rows: '行',
    referenceCode: '引用代码',
    displayName: '显示名称',
    indentationLevel: '缩进级别',
    dataSource: '数据来源',
    balanceType: '余额类型',
    boldText: '加粗',
    italicText: '斜体',
    hiddenCalculation: '隐藏计算',
    hideWhenEmpty: '为空时隐藏',
    reverseSign: '反转符号',
    calculationFormula: '公式',
    includeInCharts: '显示在图表中',
    color: '颜色',
    fieldtype: '值类型',
    advancedFiltering: '高级筛选',
  },
  options: {
    rootType: {
      asset: '资产',
      liability: '负债',
      equity: '所有者权益',
      income: '收入',
      expense: '费用',
    },
    reportType: {
      profitAndLoss: '利润表',
      balanceSheet: '资产负债表',
      cashFlow: '现金流量表',
      customFinancialStatement: '自定义财务报表',
    },
    columnLayout: {
      period: '按期间',
      asAt: '某一日期',
    },
    compareDefault: {
      none: '无',
      openingOfYear: '年初',
      priorYear: '去年同期',
      previousPeriod: '上一期间',
    },
    negativeStyle: {
      minus: '-1,000',
      parentheses: '(1,000)',
    },
    dataSource: {
      accountData: '科目数据',
      calculatedAmount: '计算金额',
      customSource: '自定义来源',
      blankLine: '空行',
      columnBreak: '分列',
      sectionBreak: '分节',
    },
    balanceType: {
      openingBalance: '期初余额',
      closingBalance: '期末余额',
      periodMovement: '期间发生额',
    },
    fieldtype: {
      currency: '货币',
      float: '数字',
      int: '整数',
      percent: '百分比',
    },
  },
  lines: {
    rows: '行',
  },
};
