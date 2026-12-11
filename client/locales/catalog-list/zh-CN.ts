/** Words of the catalog lists' quick tabs (docs/design/accounting-ui.md, "Làm lại 4"). */
export const messages = {
  tabs: {
    all: '全部',
    item: { goods: '货物', service: '服务' },
    customer: { company: '公司', individual: '个人' },
    supplier: { company: '公司', individual: '个人' },
    bankAccount: { true: '公司的', false: '合作方的' },
  },
  tree: { kind: '类型', group: '分组', leaf: '明细' },
  home: {
    attention: '需要关注',
    attentionNone: '没有需要关注的事项。',
    quickActions: '快速新建',
    capped: '{{count}}+',
    items: {
      overdueSales: '逾期销售发票',
      draftSales: '草稿销售发票',
      unallocatedPayments: '有未分配金额的付款',
      draftVouchers: '草稿会计凭证',
      purchaseDueSoon: '7 天内到期的采购发票',
      draftPurchase: '草稿采购发票',
    },
  },
  groups: { catalogs: '主数据', count_one: '{{count}} 项', count_other: '{{count}} 项' },
};
