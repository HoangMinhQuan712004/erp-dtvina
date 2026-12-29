/** The words of DT Vina's own papers (`.agents/rules/project.md`), merged into the language's resource at the paths they name. */
export const dtvinaZh = {
  dtvGoods: {
    // In place of a closed paper no slip stands for (`client/project/dtvina/slip-forward.tsx`).
    forward: {
      title: '没有可打开的单据',
      text: '这是期初欠款，或者您无权查看该单据。',
    },
    noPage: {
      title: '此页面暂未启用',
      text: '收款、付款和工作卡将在后续提供单独的页面。',
    },
    dtvGoodsReceipt: {
      title: '入库单',
      lines: { items: '入库货物' },
      fields: {
        postingDate: '入库日期',
        supplierId: '供应商',
        purchaseOrderId: '采购订单',
        warehouseId: '入库仓库',
        remarks: '备注',
        totalAmount: '总金额',
        itemId: '货物',
        qty: '数量',
        rate: '单价',
        vatPercent: '增值税 (%)',
        purchaseOrderItemId: '订单行',
      },
    },
    dtvGoodsIssue: {
      title: '出库单',
      lines: { items: '出库货物' },
      fields: {
        postingDate: '出库日期',
        customerId: '客户',
        salesOrderId: '销售订单',
        warehouseId: '出库仓库',
        address: '送货地址',
        remarks: '备注',
        totalAmount: '总金额',
        itemId: '货物',
        qty: '数量',
        rate: '单价',
        vatPercent: '增值税 (%)',
        salesOrderItemId: '订单行',
      },
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_HIDDEN_VOUCHER:
        '此凭证由单据 {{number}} 生成。请取消单据 {{number}},此凭证会随之取消。',
      ACCOUNTING_DTV_NOT_ROUNDING:
        '确认此单后,欠款与订单总额相差 {{difference}},且并非四舍五入所致。订单的税或总额在之前的单据之后有变动:请取消并重做该订单之前的单据。',
      ACCOUNTING_DTV_NO_VAT_TEMPLATE:
        '此行物料有自己的税率模板,且没有 {{rate}}% 的模板。请选择已有的税率,或请管理员添加 {{rate}}% 的模板。',
      ACCOUNTING_DTV_SLIP_PAID:
        '此单据已抵扣预付款或已付款,因此不能取消。请管理员开启“取消发票时解除付款关联”的设置,然后再次取消此单据。',
      ACCOUNTING_DTV_ROUND_OFF_ACCOUNT:
        '公司尚未设置“舍入科目”,无法确认订单的最后一张单据。请在公司页面设置该科目(通常为 811)。',
    },
  },
};
