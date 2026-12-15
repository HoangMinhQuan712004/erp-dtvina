/**
 * The refusals of the stock ledger (K1a; docs/design/kho-fields/k1-loi.md). The value is the category the API answers with, as in
 * `server/accounting/errors.ts`, which spreads this object into `ACCOUNTING_ERRORS`. A reason is added here, to
 * `accounting.errors.*` of the three locale files (`client/locales/stock-core/`), and to a test.
 */
export const STOCK_ERRORS = {
  // `validate_negative_stock`: the message lists every place the stock goes below zero, not the first.
  ACCOUNTING_STOCK_NEGATIVE: 'FAILED_PRECONDITION',
  // `check_stock_frozen_date`, `validate_with_last_transaction_posting_time`, `validate_stock_frozen_by_closing_entry`.
  ACCOUNTING_STOCK_FROZEN: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_BACKDATED: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_CLOSED: 'FAILED_PRECONDITION',
  // The entry itself.
  ACCOUNTING_STOCK_EMPTY: 'INVALID_ARGUMENT',
  ACCOUNTING_STOCK_QTY_ZERO: 'INVALID_ARGUMENT',
  ACCOUNTING_STOCK_NOT_STOCK_ITEM: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_ITEM_EXPIRED: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_WAREHOUSE_GROUP: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_RATE_MISSING: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_ACCOUNT_MISSING: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_UNKNOWN_ITEM: 'INVALID_ARGUMENT',
  ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE: 'INVALID_ARGUMENT',
  // The valuation method of an item (k1-phuong-phap.md 1.2) and what may change once the ledger has rows.
  ACCOUNTING_STOCK_METHOD_INVALID: 'INVALID_ARGUMENT',
  ACCOUNTING_STOCK_METHOD_UNSUPPORTED: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_METHOD_LOCKED: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_ITEM_LOCKED: 'FAILED_PRECONDITION',
  // Cancelling and closing.
  ACCOUNTING_STOCK_REPOST_PENDING: 'FAILED_PRECONDITION',
  ACCOUNTING_STOCK_CLOSING_DATE: 'INVALID_ARGUMENT',
  ACCOUNTING_STOCK_CLOSING_STATE: 'FAILED_PRECONDITION',
  // Settings and warehouses.
  ACCOUNTING_STOCK_SETTING_INVALID: 'INVALID_ARGUMENT',
} as const satisfies Record<string, 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION'>;

export type StockErrorReason = keyof typeof STOCK_ERRORS;
