/** The refusals of the stock core (server/stock/error-reasons.ts) and the permission titles of its tables. */

export const errors = {
  ACCOUNTING_STOCK_NEGATIVE: 'Stock would go below zero.',
  ACCOUNTING_STOCK_FROZEN: 'Stock transactions on this date are frozen.',
  ACCOUNTING_STOCK_BACKDATED: 'You are not allowed to create or change stock transactions with a past date.',
  ACCOUNTING_STOCK_CLOSED: 'Stock transactions on this date are closed by a stock closing voucher.',
  ACCOUNTING_STOCK_EMPTY: 'A stock voucher has no rows.',
  ACCOUNTING_STOCK_QTY_ZERO: 'The quantity of a stock row is not zero.',
  ACCOUNTING_STOCK_NOT_STOCK_ITEM: 'The item is not kept in stock.',
  ACCOUNTING_STOCK_ITEM_EXPIRED: 'The item is past its end of life.',
  ACCOUNTING_STOCK_WAREHOUSE_GROUP: 'A group of warehouses cannot hold stock; choose a warehouse that is not a group.',
  ACCOUNTING_STOCK_RATE_MISSING: 'The valuation rate of the item is missing.',
  ACCOUNTING_STOCK_ACCOUNT_MISSING: 'No stock account is set for the item or the warehouse.',
  ACCOUNTING_STOCK_UNKNOWN_ITEM: 'The item does not exist.',
  ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE: 'The warehouse does not exist.',
  ACCOUNTING_STOCK_METHOD_INVALID: 'This valuation method is not allowed for this item under the accounting regime.',
  ACCOUNTING_STOCK_METHOD_UNSUPPORTED: 'This valuation method is not supported yet.',
  ACCOUNTING_STOCK_METHOD_LOCKED: 'The valuation method of an item that has stock entries cannot be changed.',
  ACCOUNTING_STOCK_ITEM_LOCKED: 'This field of an item that has stock entries cannot be changed.',
  ACCOUNTING_STOCK_REPOST_PENDING: 'Stock is still being valued again; try again when it is done.',
  ACCOUNTING_STOCK_CLOSING_DATE: 'The closing date is not valid.',
  ACCOUNTING_STOCK_CLOSING_STATE: 'The stock closing voucher is not in a state that allows this.',
  ACCOUNTING_STOCK_SETTING_INVALID: 'This stock setting is not valid.',
};

export const permissions = {
  stockLedger: 'Stock ledger',
  stockRepost: 'Stock valuation orders',
  stockClosing: 'Stock closing vouchers',
  warehouseTypes: 'Warehouse types',
};

export const catalogFields = {
  isStockItem: 'Kept in stock',
  valuationMethod: 'Valuation method',
  valuationRate: 'Valuation rate',
  endOfLife: 'End of life',
  allowNegativeStock: 'Allow negative stock',
  defaultInventoryAccount: 'Stock account',
  warehouseType: 'Warehouse type',
};
