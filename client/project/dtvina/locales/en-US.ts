/** The words of DT Vina's own papers (`.agents/rules/project.md`), merged into the language's resource at the paths they name. */
export const dtvinaEn = {
  dtvGoods: {
    dtvGoodsReceipt: {
      title: 'Goods received slip',
      lines: { items: 'Goods received' },
      fields: {
        postingDate: 'Received on',
        supplierId: 'Supplier',
        purchaseOrderId: 'Purchase order',
        warehouseId: 'Into warehouse',
        remarks: 'Notes',
        totalAmount: 'Total',
        itemId: 'Item',
        qty: 'Quantity',
        rate: 'Unit price',
        vatPercent: 'VAT (%)',
        purchaseOrderItemId: 'Order line',
      },
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_HIDDEN_VOUCHER:
        'Slip {{number}} wrote this voucher. Cancel slip {{number}} and the voucher goes with it.',
      ACCOUNTING_DTV_NOT_ROUNDING:
        'With this slip the debt would differ from the order by {{difference}}, and not because of rounding. The taxes or the total of the order changed after an earlier slip: cancel the earlier slips of this order and write them again.',
      ACCOUNTING_DTV_ROUND_OFF_ACCOUNT:
        'The company has no "Round-off account", so the last slip of the order cannot be confirmed. Declare it on the Company page (usually 811).',
    },
  },
};
