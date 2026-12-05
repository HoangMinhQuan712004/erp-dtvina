/** 记账凭证在通用单据框架上的中文文案（docs/design/accounting-ui.md，"Làm lại 2"，任务 D）。 */

export const messages = {
  save: '保存草稿',
  kindsOther: '其他',
  kindsOtherLabel: '其他凭证类型',
  kinds: {
    journalEntry: '记账凭证',
    bankEntry: '银行',
    cashEntry: '现金',
    openingEntry: '期初余额',
    writeOffEntry: '核销',
  },
  linesTitle: '分录行',
  columns: {
    account: '科目',
    party: '往来对象',
    debit: '借方',
    credit: '贷方',
  },
  rowLabel: '第 {{number}} 行',
  addLine: '添加一行',
  partyNone: '不适用',
  againstShort: '对方科目',
  partyFor: {
    customer: '选择客户',
    supplier: '选择供应商',
  },
  reference: {
    noun: '凭证',
    needAccount: '请先选择本行科目',
    needType: '请先选择凭证类型',
  },
  needAccount: '请先选择科目',
  moreTitle: '更多信息',
  moreSummary: {
    bill: '发票 {{no}}',
    opening: '期初',
    reversal: '冲销凭证',
    custom: '自写摘要',
    none: '暂无',
  },
  chequeTitle: '银行单据',
  view: {
    cancelled: '凭证已作废',
    yes: '是',
    bankRef: '{{no}}，日期 {{date}}',
    paidTo: '付给或收自',
    lineCount: '{{count}} 行',
  },
  balanceGone: '凭证还没有分录行。',
  errors: {
    rows: '第 {{row}} 行，{{field}}：{{message}}',
  },
  createFailed: '无法保存记账凭证。',
};
