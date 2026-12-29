/** The words of DT Vina's own papers (`.agents/rules/project.md`), merged into the language's resource at the paths they name. */
export const dtvinaEn = {
  dtvGoods: {
    // In place of a closed paper no slip stands for (`client/project/dtvina/slip-forward.tsx`).
    forward: {
      title: 'No slip to open',
      text: 'This is an opening debt, or you may not view its slip.',
    },
    noPage: {
      title: 'This screen is not in use here',
      text: 'Collecting, paying and job cards get screens of their own later.',
    },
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
    dtvGoodsIssue: {
      title: 'Goods issue slip',
      lines: { items: 'Goods issued' },
      fields: {
        postingDate: 'Issued on',
        customerId: 'Customer',
        salesOrderId: 'Sales order',
        warehouseId: 'From warehouse',
        address: 'Delivery address',
        remarks: 'Notes',
        totalAmount: 'Total',
        itemId: 'Item',
        qty: 'Quantity',
        rate: 'Unit price',
        vatPercent: 'VAT (%)',
        salesOrderItemId: 'Order line',
      },
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_HIDDEN_VOUCHER:
        'Slip {{number}} wrote this voucher. Cancel slip {{number}} and the voucher goes with it.',
      ACCOUNTING_DTV_NOT_ROUNDING:
        'With this slip the debt would differ from the order by {{difference}}, and not because of rounding. The taxes or the total of the order changed after an earlier slip: cancel the earlier slips of this order and write them again.',
      ACCOUNTING_DTV_NO_VAT_TEMPLATE:
        'The item of this line has a VAT template of its own, and no template says {{rate}}%. Choose a rate there is one for, or ask an administrator to add a {{rate}}% template.',
      ACCOUNTING_DTV_SLIP_PAID:
        'Money paid ahead or paid since is allocated to this slip, so it cannot be cancelled. Ask an administrator to turn on the setting that unlinks payments when an invoice is cancelled, then cancel the slip again.',
      ACCOUNTING_DTV_ROUND_OFF_ACCOUNT:
        'The company has no "Round-off account", so the last slip of the order cannot be confirmed. Declare it on the Company page (usually 811).',
    },
  },
};
