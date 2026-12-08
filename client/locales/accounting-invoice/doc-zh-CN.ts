/** The invoice form, view and payment dialog on the document frame (docs/design/accounting-ui.md, "Làm lại 2"). */

export const doc = {
  chargesLine:
    '商品 {{item}}，税行 {{tax}}：{{taxable}} × {{rate}}% = {{amount}}',
  notDeductible: '否',
  datePlaceholder: '选择日期',
  dueBeyond:
    '到期日比付款条款多出 {{days}} 天，条款允许到 {{date}}。可以保存草稿，但只有信用管控人员可保留此日期。',
  kinds: {
    label: '发票类型',
    sales: '销售',
    purchase: '采购',
    return: '退货',
    debitNote: '借项通知单',
  },
  items: {
    title: '明细行',
    add: '添加明细',
    row: '第 {{row}} 行',
  },
  columns: {
    item: '品项',
    qty: '数量',
    rate: '单价',
    percent: '折扣 %',
    amount: '金额',
    addDeduct: '加或减',
    vatDeductible: '可抵扣',
    chargeType: '计算方式',
    account: '科目',
    taxAmount: '税额',
    netAmount: '净额',
    itemRow: '明细行',
    taxRow: '税行',
    taxable: '计税金额',
    term: '条款',
    scheduleAmount: '金额',
    mode: '方式',
    left: '未付',
    paid: '已付',
    advanceAmount: '预付款',
    allocated: '冲抵本发票',
  },
  discount: {
    title: '整单折扣',
    percent: '折扣 %',
    amount: '折扣（金额）',
  },
  row: '行',
  rowOf: {
    items: '明细行 {{row}}',
    taxes: '税行 {{row}}',
    paymentSchedule: '第 {{row}} 期',
    advances: '预付款 {{row}}',
  },
  referenceRow: '来源单据第 {{row}} 行',
  rowGroups: {
    accountsTax: '科目与税',
    asset: '资产',
    deferredRevenue: '递延收入',
    deferredExpense: '递延费用',
    dimensions: '部门与项目',
  },
  bar: {
    dueShort: '到期 {{date}}',
    summary: '{{count}} 个明细行',
  },
  terms: {
    title: '条款与预付款',
  },
  progressPaid: '已付 {{percent}}%',
  save: '保存发票',
  yes: '是',
  cancelled: '此发票已作废，不再过账。可复制后重新开具。',
  afterApproval: {
    costCenter: '成本中心',
  },
  totalHead: {
    payable: '应付',
    grandTotal: '合计',
    returned: '退还',
  },
};
