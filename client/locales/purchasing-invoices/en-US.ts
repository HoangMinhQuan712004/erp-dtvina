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
  serialNo: 'Serial numbers',
  manufacturingDate: 'Manufacturing date',
  expiryDate: 'Expiry date',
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
  returnDocumentNo: 'Return note number',
  collectedBy: 'Collected by',
  adjustmentBy: 'Invoice for the returned goods',
  adjustmentReceivedDate: 'Adjustment invoice received on',
  offsetAmount: 'Taken off the original invoice',
  returnBooking: 'Booked figures of the return',
  returnLostVat: 'Returned tax already taken as cost',
  returnAgainstItem: 'Returned line',
  returnReason: 'Return reason',
  returnShares: 'Return figures by line',
  purchaseKind: 'Kind',
  sellerName: 'Seller',
  sellerAddress: 'Seller address',
  sellerIdNumber: 'Identity number',
  sellerPhone: 'Phone number',
  buyingPlace: 'Place of buying',
  buyerName: 'Prepared by',
  signerName: 'Approved by',
  cashWarning: 'Cash reminder shown',
  lineNote: 'Note',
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
  PURCHASING_BL_OFF: 'Buying lists are switched off.',
  PURCHASING_BL_TAX: 'A buying list has no deductible tax.',
  PURCHASING_BL_SELLER:
    'A buying list needs the address and identity number of the seller.',
  PURCHASING_BL_NAME: 'Enter the seller’s name.',
  PURCHASING_BL_PLACE: 'Choose the place of buying.',
  PURCHASING_BL_FOREIGN: 'A buying list is made in Vietnamese dong only.',
  PURCHASING_BL_SOURCE:
    'A buying list is not made from an order or a receipt, and is not a return.',
  PURCHASING_BL_KIND: 'The kind of a saved document cannot change.',
  PURCHASING_BL_RETURN: 'Goods of a buying list cannot be returned yet.',
  PURCHASING_BL_DENIED: 'You may not see identity numbers.',
  PURCHASING_BL_IDENTITY:
    'You need the right to see identity numbers to make a buying list.',
};

export const invoiceOptions = {
  purchaseKind: {
    invoice: 'Invoice',
    buyingList: 'Buying list',
  },
  adjustmentBy: {
    supplier: 'The supplier issues an adjustment invoice',
    buyer: 'We issue a return invoice',
  },
};
