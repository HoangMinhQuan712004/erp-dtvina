/** The invoice form, view and payment dialog on the document frame (docs/design/accounting-ui.md, "Làm lại 2"). */

export const doc = {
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
  chooseParty: {
    sales: '请先选择客户再添加明细。',
    purchase: '请先选择供应商再添加明细。',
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
  bar: {
    summary: '{{count}} 个明细行',
  },
  terms: {
    title: '条款与预付款',
  },
  save: '保存发票',
  yes: '是',
  cancelled: '此发票已作废，不再过账。可复制后重新开具。',
  afterApproval: {
    costCenter: '成本中心',
    discountAccount: '折扣科目',
  },
  totalHead: {
    payable: '应付',
    grandTotal: '合计',
    returned: '退还',
  },
};

export const payDialog = {
  title: '登记付款',
  refund: '退款',
  save: '创建付款单',
  saveRefund: '创建退款单',
  amount: '金额',
  date: '日期',
  account: '科目',
  accountReceive: '收入科目',
  accountPay: '付出科目',
  accountRequired: '请选择资金科目。',
  amountRequired: '请输入大于 0 的金额。',
  tooMuch: '超过未付金额。',
  note: '创建草稿，尚未过账。',
  owed: '{{number}} 仍欠 {{amount}}。',
  open: '打开付款单',
};
