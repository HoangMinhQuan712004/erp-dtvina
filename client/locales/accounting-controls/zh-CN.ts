/** B8 控制项的中文：冻结日期、信用额度与逾期额度、期初发票工具；见 `vi-VN.ts`。 */

export const errors = {
  ACCOUNTING_PE_ACCOUNT_MONEY_TYPE: '收付款科目必须是现金或银行科目，这个科目不是。',
  ACCOUNTING_FROZEN_POSTING:
    '账簿已冻结至该日期，不能新增或修改该日期及以前的分录。',
  ACCOUNTING_FROZEN_CANCEL: '账簿已冻结至该日期，不能作废该日期及以前的分录。',
  ACCOUNTING_FROZEN_UNRECONCILE: '账簿已冻结至该凭证的日期，不能取消核销。',
  ACCOUNTING_CREDIT_LIMIT_EXCEEDED:
    '该客户的欠款将超过信用额度。请信用控制人批准，或提高额度。',
  ACCOUNTING_CREDIT_LIMIT_BELOW_OUTSTANDING: '信用额度不能低于客户现有的欠款。',
  ACCOUNTING_OVERDUE_LIMIT_EXCEEDED:
    '该客户的逾期发票超过允许金额。请先催收，或申请批准。',
  ACCOUNTING_RECON_NOTE_FORBIDDEN:
    '您无权创建并批准该通知单所需的记账凭证，因此未做任何核销。',
  ACCOUNTING_OPENING_NO_ROWS: '请至少添加一张发票。',
  ACCOUNTING_OPENING_TOO_MANY_ROWS: '一次提交的行数过多，请拆分。',
  ACCOUNTING_OPENING_KEY_SCOPE: '该请求键已用于另一个请求。',
  ACCOUNTING_OPENING_TYPE_INVALID: '发票类型必须是销售或采购。',
  ACCOUNTING_OPENING_ROW_QTY: '数量必须大于零。',
  ACCOUNTING_OPENING_ROW_PARTY_REQUIRED: '请选择客户或供应商。',
  ACCOUNTING_OPENING_ROW_PARTY_NOT_FOUND: '未找到该客户或供应商。',
  ACCOUNTING_OPENING_ROW_PARTY_AMBIGUOUS:
    '有多个客户或供应商同名，请按编码选择。',
  ACCOUNTING_OPENING_ROW_AMOUNT_REQUIRED: '请输入未结金额。',
  ACCOUNTING_OPENING_ROW_ACCOUNT_REQUIRED:
    '没有可记入期初余额的临时科目，请先创建。',
  ACCOUNTING_OPENING_ROW_ACCOUNT_NOT_TEMPORARY:
    '期初科目必须是临时（Temporary）类型。',
  ACCOUNTING_OPENING_ROW_COST_CENTER_REQUIRED: '请选择成本中心。',
  ACCOUNTING_OPENING_SUPPLIER_GROUP_REQUIRED:
    '要创建缺少的供应商，请选择其所属的供应商组。',
  ACCOUNTING_OPENING_RUN_NOT_FOUND: '未找到该次运行。',
  ACCOUNTING_OPENING_ROW_FAILED: '无法生成该行。',
  ACCOUNTING_REPORTS_FORBIDDEN: '您无权查看会计报表。',
  ACCOUNTING_REPORT_DATE_ORDER: '开始日期晚于结束日期。',
  ACCOUNTING_REPORT_ACCOUNT_NOT_FOUND: '筛选条件中的某个科目不存在。',
  ACCOUNTING_REPORT_CURSOR_INVALID: '该分页链接已失效，请重新打开报表。',
  ACCOUNTING_REPORT_FISCAL_YEAR_REQUIRED: '请选择会计年度。',
  ACCOUNTING_REPORT_FISCAL_YEAR_NOT_FOUND: '找不到该会计年度。',
  ACCOUNTING_REPORT_AGEING_RANGE:
    '账龄区间必须是递增的天数，例如 30、60、90、120。',
  ACCOUNTING_REPORT_TOO_LARGE:
    '报表行数过多无法显示。请缩小筛选范围或导出到 Excel。',
};

export const permissions = {
  openingInvoices: '期初发票工具',
  reports: '会计报表',
  reportActions: {
    view: '查看',
    viewFinancial: '查看财务报表',
    viewStatutory: '查看法定报表',
    viewAudit: '查看审计报表',
    finalizeTaxReturn: '定稿纳税申报表',
  },
};
