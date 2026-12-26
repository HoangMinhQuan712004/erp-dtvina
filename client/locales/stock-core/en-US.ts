/** The refusals of the stock core (server/stock/error-reasons.ts) and the permission titles of its tables. */

export const errors = {
  ITEM_UOM_NOT_FOUND:
    'Item {{item}} has no conversion factor for the unit {{uom}}.',
  ITEM_UOM_STOCK:
    '{{uom}} is the stock unit of the item and needs no conversion.',
  ITEM_UOM_DUPLICATE: 'The unit {{uom}} is already in the conversion table.',
  ITEM_UOM_FACTOR: 'The conversion factor must be more than 0.',
  ITEM_UOM_FRACTION: 'The unit {{uom}} takes whole numbers only.',
  ITEM_PURCHASE_UOM:
    'The purchase unit must be the stock unit or a unit of the conversion table.',
  UOM_CONVERSION_SAME: 'Choose another unit.',
  UOM_CONVERSION_DUPLICATE:
    'There is already a conversion between {{from}} and {{to}}.',
  UOM_CONVERSION_NOT_FOUND: 'This conversion no longer exists.',
  ACCOUNTING_STOCK_NEGATIVE: 'Not enough stock (there / needed): {{detail}}.',
  ACCOUNTING_STOCK_FROZEN: 'Stock transactions on this date are frozen.',
  ACCOUNTING_STOCK_BACKDATED:
    'You are not allowed to create or change stock transactions with a past date.',
  ACCOUNTING_STOCK_CLOSED:
    'Stock transactions on this date are closed by a stock closing voucher.',
  ACCOUNTING_STOCK_EMPTY: 'A stock voucher has no rows.',
  ACCOUNTING_STOCK_QTY_ZERO: 'The quantity of a stock row is not zero.',
  ACCOUNTING_STOCK_VALUE_SOURCE:
    'The goods whose value changes are not in the stock ledger (the receipt is not confirmed, or was cancelled).',
  ACCOUNTING_STOCK_NOT_STOCK_ITEM: 'The item is not kept in stock.',
  ACCOUNTING_STOCK_ITEM_EXPIRED: 'The item is past its end of life.',
  ACCOUNTING_STOCK_WAREHOUSE_GROUP:
    'A group of warehouses cannot hold stock; choose a warehouse that is not a group.',
  ACCOUNTING_STOCK_RATE_MISSING: 'The valuation rate of the item is missing.',
  ACCOUNTING_STOCK_RECEIPT_PRICE:
    '{{item}} has no price yet. Someone who can see cost prices must enter it before this receipt is confirmed.',
  ACCOUNTING_STOCK_ACCOUNT_MISSING:
    'No stock account is set for the item or the warehouse.',
  ACCOUNTING_STOCK_UNKNOWN_ITEM: 'The item does not exist.',
  ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE: 'The warehouse does not exist.',
  ACCOUNTING_STOCK_METHOD_INVALID:
    'This valuation method is not allowed for this item under the accounting regime.',
  ACCOUNTING_STOCK_METHOD_UNSUPPORTED:
    'This valuation method is not supported yet.',
  ACCOUNTING_STOCK_METHOD_LOCKED:
    'Stock figures exist, so this cannot be changed.',
  ACCOUNTING_STOCK_METHOD_PER_COMPANY:
    'The valuation method is chosen once for the company at setup; an item has no method of its own.',
  ACCOUNTING_STOCK_PERIOD_VALUATION_OFF:
    'Closing the price by period is switched off: choose a method that needs no close (for example moving average or FIFO).',
  ACCOUNTING_STOCK_ITEM_LOCKED:
    'This field of an item that has stock entries cannot be changed.',
  ACCOUNTING_STOCK_REPOST_PENDING:
    'Stock is still being valued again; try again when it is done.',
  ACCOUNTING_STOCK_CLOSING_DATE: 'The closing date is not valid.',
  ACCOUNTING_STOCK_CLOSING_STATE:
    'The stock closing voucher is not in a state that allows this.',
  ACCOUNTING_STOCK_SETTING_INVALID: 'This stock setting is not valid.',
  ACCOUNTING_STOCK_RETAIL_PRICE_MISSING:
    'The item has no selling price (price list or standard price) to value an issue by the retail method.',
  ACCOUNTING_STOCK_RETAIL_MARGIN_MISSING:
    'No retail margin is set for this warehouse and item group on that day.',
  ACCOUNTING_STOCK_BOOK_RATE_MISSING:
    'The item has no book rate or standard cost in force on that day.',
  ACCOUNTING_STOCK_RATE_INVALID: 'The rate or margin is not valid.',
  ACCOUNTING_STOCK_RATE_NOT_FOUND: 'The rate or margin does not exist.',
  ACCOUNTING_STOCK_PERIOD_INVALID: 'The period is not valid.',
  ACCOUNTING_STOCK_PERIOD_STATE:
    'The period is not in a state that allows this.',
  ACCOUNTING_STOCK_PERIOD_PREVIOUS_OPEN:
    'The previous period has not been closed.',
  ACCOUNTING_STOCK_PERIOD_RATE:
    'A price of the period could not be worked out.',
  ACCOUNTING_STOCK_PERIOD_KIND_LOCKED:
    'A period has been closed, so the period of the average price cannot be changed.',
  ACCOUNTING_STOCK_PERIOD_INVENTORY_METHOD:
    'The period price is closed only for a company that keeps stock continuously (perpetual).',
  ACCOUNTING_STOCK_ENTRY_TYPE:
    'The type of entry is missing or is not one the entry can take.',
  ACCOUNTING_STOCK_ENTRY_WAREHOUSE:
    'The warehouses of the row do not suit the purpose of the entry: a receipt has only a target, an issue only a source, a transfer both.',
  ACCOUNTING_STOCK_ENTRY_SAME_WAREHOUSE:
    'The source and the target warehouse of a transfer are the same.',
  ACCOUNTING_STOCK_ENTRY_TRANSIT:
    'A transfer in two steps goes to a warehouse of type transit, and its receipt comes out of one.',
  ACCOUNTING_STOCK_ENTRY_QTY: 'The quantity of the row must be more than zero.',
  ACCOUNTING_STOCK_ENTRY_ACCOUNT:
    'The account facing the stock account may not be a stock account, and an opening entry takes a balance sheet account.',
  ACCOUNTING_STOCK_ENTRY_COSTS: 'Additional costs go only on a receipt.',
  ACCOUNTING_STOCK_ENTRY_RECEIPT:
    'The receipt does not match the entry it receives: it must be approved, in transit, and not take more than is left.',
  ACCOUNTING_STOCK_ENTRY_HAS_RECEIPTS:
    'Receipts of this entry are still in force: cancel them first.',
  ACCOUNTING_STOCK_ENTRY_TYPE_LOCKED:
    'A standard type of entry cannot be deleted or have its purpose changed.',
  ACCOUNTING_STOCK_COUNT_DUPLICATE:
    'An item and a warehouse appear twice in the count.',
  ACCOUNTING_STOCK_COUNT_NEGATIVE:
    'The counted quantity and the rate are not negative.',
  ACCOUNTING_STOCK_COUNT_OPENING_USED:
    'An opening stock is only for an item and warehouse with no stock transaction yet.',
  ACCOUNTING_STOCK_COUNT_ACCOUNT:
    'The count needs an account for the shortage and one for the surplus (an opening stock, one for its offset).',
  ACCOUNTING_STOCK_COUNT_NO_CHANGE:
    'Nothing in the count differs from the book, so there is nothing to post.',
  ACCOUNTING_STOCK_BATCH_REQUIRED:
    'The item is kept by batch: the row must name a batch.',
  ACCOUNTING_STOCK_BATCH_REQUIRED_named:
    'Row {{row}}: {{itemName}} is kept by batch, choose a batch.',
  ACCOUNTING_STOCK_BATCH_UNKNOWN:
    'This batch does not exist for the item. A batch is made only by a receipt.',
  ACCOUNTING_STOCK_BATCH_SHORTAGE:
    'The batch does not hold enough to issue here. Specific identification allows no negative stock in a batch.',
  ACCOUNTING_STOCK_BATCH_RATE:
    'A batch has one price. A receipt into an existing batch must be at its price, or start a new batch.',
  ACCOUNTING_STOCK_BATCH_NOT_TRACKED:
    'Specific identification prices by batch: turn on "Managed by batch" for the item first.',
  ACCOUNTING_STOCK_CLOSING_COUNT_MISSING:
    'Some items have no posted count for the end of the period.',
  ACCOUNTING_STOCK_CLOSING_PERIOD: 'The period to close is not valid.',
  ACCOUNTING_STOCK_CLOSING_NOT_PERIODIC:
    'Only a company that counts at the end of the period closes the period.',
  ACCOUNTING_STOCK_CLOSING_BUSY:
    'A repost or another closing is still running up to the end of the period.',
  ACCOUNTING_STOCK_CLOSING_ORDER:
    'The period before is not closed, or the one after already is.',
  ACCOUNTING_STOCK_CLOSING_SPLIT:
    'The split of the issued value by use must add up to the issued value.',
  ACCOUNTING_STOCK_CLOSING_BALANCE:
    'Account 611 still has a balance after the closing, so it is not posted.',
};

export const permissions = {
  stockSettings: 'Stock settings',
  stockSection: 'Stock',
  stockPeriodClosing: 'Stock period-end closing',
  stockLedger: 'Stock ledger',
  stockComparison: 'Stock value against the general ledger',
  stockRepost: 'Stock valuation orders',
  stockClosing: 'Stock closing vouchers',
  warehouseTypes: 'Warehouse types',
  stockValuationPeriods: 'Price periods',
  stockRetailMargins: 'Retail margins',
  stockStandardCosts: 'Standard costs and book rates',
};

export const catalogFields = {
  purchaseUom: 'Default purchase unit',
  conversionFactor: 'Conversion factor',
  itemCode: 'Item',
  unitCost: 'Batch cost',
  receiptVoucherType: 'Receipt type',
  receiptVoucherNo: 'Receipt no.',
  hasBatchNo: 'Managed by batch',
  isStockItem: 'Kept in stock',
  valuationMethod: 'Valuation method',
  valuationRate: 'Valuation rate',
  endOfLife: 'End of life',
  allowNegativeStock: 'Allow negative stock',
  defaultInventoryAccount: 'Stock account',
  warehouseType: 'Warehouse type',
  defaultInTransitWarehouse: 'Default in-transit warehouse',
  vatMethod: 'VAT method',
};

/** The words of the unit conversion tables, spread into `catalogs`. */
export const unitCatalogs = {
  itemUoms: {
    factor: 'How many {{unit}}',
  },
  uomConversions: {
    title: 'Unit conversions',
    empty: 'No conversions yet.',
    factorOf: 'How many {{to}} in 1 {{from}}',
    newFactor: 'Quantity equal to 1 of this unit',
    otherUnit: 'Unit',
    add: 'Add',
    remove: 'Delete the conversion {{from}} to {{to}}',
    failed: 'Could not save, try again.',
  },
};
