export const purchasing = {
  permissions: {
    section: '采购',
    settings: '采购设置',
    reports: '采购报表和应付账款',
    reconciliation: '供应商对账',
    actions: {
      view: '查看',
      read: '查看',
      update: '编辑',
      reconcile: '核销',
      unreconcile: '取消核销',
    },
  },
  errors: {
    PURCHASING_SETUP_INCOMPLETE: '采购尚未设置完成。请管理员检查公司设置。',
    PURCHASING_ITEM_TAX_ONE_RATE: '物料税模板只能有一行税率。',
    PURCHASING_PAYMENT_KIND: '此处只能向供应商付款或收取供应商退款。',
  },
};
