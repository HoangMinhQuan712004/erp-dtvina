/** The words of DT Vina's own papers (`.agents/rules/project.md`), merged into the language's resource at the paths they name. */
export const dtvinaEn = {
  appearance: { themes: { dtvina: 'DT Vina' } },
  dtvGoods: {
    // In place of a closed paper no slip stands for (`client/project/dtvina/slip-forward.tsx`).
    forward: {
      title: 'No slip to open',
      text: 'This is an opening debt, or you may not view its slip.',
    },
    receipt: {
      make: 'Receive goods',
      newTitle: 'New receipt slip',
      new: 'New receipt slip',
      done: 'Received',
      empty: 'No receipt slips yet',
      emptyHint:
        'Open a purchase order and press Receive goods, or write a slip for goods of no order.',
    },
    issue: {
      make: 'Issue goods',
      newTitle: 'New issue slip',
      new: 'New issue slip',
      done: 'Issued',
      empty: 'No issue slips yet',
      emptyHint:
        'Open a sales order and press Issue goods, or write a slip for goods of no order.',
    },
    list: { search: 'Number, note' },
    form: {
      saveDraft: 'Save draft',
      saved: '{{number}} saved',
      saveFailed: 'The slip was not saved. Try again.',
      saveFirstFailed: 'The draft was not saved, so it was not confirmed.',
      orderFailed: 'The goods of this order could not be read.',
      nothingLeft:
        'Nothing of this order is waiting: the confirmed slips cover it.',
      pickItem: 'Choose an item',
      pickWarehouse: 'Choose a warehouse',
      pickCustomer: 'Choose a customer',
      noSupplier: 'No supplier',
      openOrder: 'Open the order',
      followHead: 'As the slip',
      addLine: 'Add a line',
      rowLabel: 'Line {{number}}',
      lineError: 'Line {{row}}, {{field}}: {{message}}',
      goods: 'Goods',
      vat: 'VAT',
      estimate: 'Estimate, before the order’s discount',
      total: 'Total',
      empty: {
        address: 'The customer’s address',
        remarks: 'Add a note',
      },
      columns: {
        item: 'Item',
        left: 'Waiting',
        qty: 'Quantity',
        uom: 'Unit',
        stock: 'In stock',
        rate: 'Price',
        vatPercent: 'VAT %',
        amount: 'Amount',
        warehouse: 'Own warehouse',
      },
    },
    noPage: {
      title: 'This screen is not in use here',
      text: 'The application writes this by itself, or a screen of its own comes later.',
    },
    opening: {
      title: 'An opening debt, with no slip',
      text: 'It was entered from before the application. The table of opening debts shows its amount and due date.',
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
      ACCOUNTING_DTV_HIDDEN_COPY:
        'This paper belongs to receipt slip {{number}}, so it is not copied or amended. Write a new receipt slip.',
      ACCOUNTING_DTV_REFERENCE_RESERVED:
        'This reference number is kept for the application. Type another one.',
      ACCOUNTING_DTV_SLIP_PAID:
        'Money paid ahead or paid since is allocated to this slip, so it cannot be cancelled. Ask an administrator to turn on the setting that unlinks payments when an invoice is cancelled, then cancel the slip again.',
      ACCOUNTING_DTV_ROUND_OFF_ACCOUNT:
        'The company has no "Round-off account", so the last slip of the order cannot be confirmed. Declare it on the Company page (usually 811).',
    },
  },
};
