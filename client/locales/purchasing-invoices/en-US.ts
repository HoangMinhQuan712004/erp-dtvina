/** Hoá đơn mua nối đơn và phiếu nhận (server/purchasing/invoice-*.ts). */
export const invoiceFields = {
  updateStock: 'Receive into stock',
  setWarehouse: 'Receiving warehouse',
  progressReceived: 'Received',
  awaitingAdjustment: 'Awaiting adjusting invoice',
  isSupplierAdjustment: "Supplier's adjusting invoice",
  goodsCaptured: 'Goods matched',
  vatDirect: 'VAT in cost',
  purchaseOrder: 'Purchase order',
  purchaseOrderItem: 'Purchase order line',
  purchaseReceipt: 'Goods receipt',
  purchaseReceiptItem: 'Goods receipt line',
  warehouse: 'Warehouse',
  batchNo: 'Batch number',
  documentQty: 'Quantity on the delivery note',
  rejectedQty: 'Rejected quantity',
  rejectedReason: 'Reason for rejection',
  surplusQty: 'Surplus quantity',
  surplusHandling: 'Surplus handling',
  missingHandling: 'Missing goods handling',
  orderRate: 'Price on the order',
  matchedQty: 'Quantity matched to receipts',
  provisionalAmount: 'Value received',
  provisionalDocAmount: 'Value received in invoice currency',
  missingQty: 'Not received',
  waitingAmount: 'Value not received',
  awaitingQty: 'Awaiting delivery',
  taxShares: 'Tax by line',
  stockSpread: 'Stock value difference',
};

export const errors = {
  PURCHASING_PI_RECEIPT_NOT_APPROVED:
    'A receipt of this invoice is not approved or was cancelled.',
  PURCHASING_PI_RECEIPT_SUPPLIER:
    'Order or receipt {{number}} is of another supplier.',
  PURCHASING_PI_CURRENCY: 'The currency must be that of {{number}}.',
  PURCHASING_PI_ACCOUNT:
    'The invoice must book the debt the way the receipt did.',
  PURCHASING_PI_FULLY_INVOICED:
    '{{item}}: the receipt is already invoiced in full.',
  PURCHASING_PI_RATE_DIFFERS: "{{item}}: the price differs from the order's.",
  PURCHASING_PI_PO_REQUIRED: '{{item}}: make a purchase order first.',
  PURCHASING_PI_PR_REQUIRED: '{{item}}: receive the goods first.',
  PURCHASING_PI_OVER_ORDER:
    '{{item}}: more than the order still waits for ({{remaining}}).',
  PURCHASING_PI_MISSING_HANDLING:
    '{{item}}: choose what happens to the part not received.',
  PURCHASING_PI_HANDLING: 'This handling of missing goods is not available.',
  PURCHASING_PI_DEFERRED_GOODS:
    '{{item}} goes into the warehouse, so its cost cannot be spread over months. Turn the spreading off on this row, or do not receive it into stock.',
  PURCHASING_PI_STOCK_AND_RECEIPT:
    'Goods of a receipt are already in the warehouse.',
  PURCHASING_PI_RECEIVED_LATER:
    'The goods were received by {{list}}: cancel it first.',
  PURCHASING_PI_RETURN_LATER:
    'Returning goods of this invoice is not available yet.',
  PURCHASING_PI_NOT_APPROVED: 'The invoice is not approved or was cancelled.',
  PURCHASING_PI_NOTHING_TO_AWAIT:
    'No row of this invoice waits for an adjusting invoice.',
  PURCHASING_PR_NOT_AWAITED: 'No invoice waits for these goods.',
  PURCHASING_PR_OVER_AWAITED:
    '{{item}}: the invoice waits for {{remaining}} only.',
};
