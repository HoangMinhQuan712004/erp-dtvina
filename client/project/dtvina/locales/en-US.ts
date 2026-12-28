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
};
