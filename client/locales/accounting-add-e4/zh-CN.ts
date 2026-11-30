/** add-e4: 仓库树、客户和供应商的开票币种、默认银行账户、网站和备注。 */

export const catalogFields = {
  emailId: '电子邮箱',
  phoneNo: '电话',
  mobileNo: '手机',
  addressLine1: '地址第一行',
  addressLine2: '地址第二行',
  city: '城市',
  state: '省 / 州',
  pin: '邮政编码',
  parentWarehouse: '上级仓库',
  accountManager: '客户经理',
  defaultCurrency: '开票币种',
  defaultBankAccount: '公司银行账户',
  customerDetails: '客户备注',
  supplierDetails: '供应商备注',
};

export const errors = {
  ACCOUNTING_PARTY_BANK_ACCOUNT_NOT_COMPANY:
    '这不是公司的银行账户，请选择公司自己的账户。',
  ACCOUNTING_PARTY_BILLING_CURRENCY:
    '开票币种必须是公司币种或往来方科目的币种。',
};

/** 订阅的账单热力图（`render_billing_heatmap`，subscription.js 105 至 228）：标题、图例和格子里的文字。 */
export const subscriptionHeatmap = {
  heatmap: {
    title: '账单历史',
    scrollHint: '左右滑动查看其余月份。',
    aria: '十二个月的账单历史，按天显示',
    outside: '不在订阅期内',
    invoice: '发票 {{number}}',
    draft: '草稿发票',
    status: {
      paid: '已付款',
      unpaid: '未付款',
      overdue: '已逾期',
      cancelled: '已取消',
      refunded: '已退款',
      planned: '计划中',
    },
  },
};

/** The list of every bank transaction (ERPNext's Bank Transaction list view). */
export const bankMessages = {
  transactions: { title: '银行交易' },
};
