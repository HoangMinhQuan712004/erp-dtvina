/**
 * K57d, Kho nối với Tài sản (docs/design/kho-fields/k57d-noi-kho-tai-san.md): the names the three links share. No imports, so the migration
 * test and the screens may read them without reaching the server.
 *
 * The three links:
 *  - the repair of a card takes stock (`assetRepair` + `stockItems`; ERPNext asset_repair_consumed_item);
 *  - the capitalisation of a composite card takes stock (`assetCapitalization` + `stockItems`; ERPNext asset_capitalization_stock_item);
 *  - a goods receipt takes in an item that is a fixed asset: no stock, one draft card for each unit (ERPNext buying_controller
 *    `auto_make_assets`).
 */

export const ASSET_STOCK_FEATURE = 'assetStock';

export const REPAIR_STOCK_LINE = 'stockItems';
export const REPAIR_STOCK_COLLECTION = 'assetRepairStockItems';
export const CAPITALIZATION_STOCK_LINE = 'stockItems';
export const CAPITALIZATION_STOCK_COLLECTION = 'assetCapitalizationStockItems';

/** The voucher types of the stock ledger rows: the document itself, as ERPNext's repair puts its rows under its own Stock Entry. */
export const REPAIR_VOUCHER = 'assetRepair';
export const CAPITALIZATION_VOUCHER = 'assetCapitalization';

/** The reasons of the link, each with the category it answers with. They are added to `server/manufacturing/error-reasons.ts`' sibling list in phase 2. */
export const ASSET_STOCK_ERRORS = {
  // A row of stock items: the item is not goods kept in stock, is itself a fixed asset, is disabled, or the row has no warehouse / quantity.
  ACCOUNTING_ASSET_STOCK_ITEM: 'INVALID_ARGUMENT',
  ACCOUNTING_ASSET_STOCK_WAREHOUSE: 'INVALID_ARGUMENT',
  ACCOUNTING_ASSET_STOCK_QTY: 'INVALID_ARGUMENT',
  // The account the value of a row goes to is missing, or is a group.
  ACCOUNTING_ASSET_STOCK_ACCOUNT: 'INVALID_ARGUMENT',
  // A company that counts at period end has no entry at the issue, so the value cannot be carried into the cost of the card.
  ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE: 'FAILED_PRECONDITION',
  // The same item and warehouse twice on a repair (a row each): ERPNext lets it; kept as a warning only, so there is no reason here.
  // The capitalisation names no source at all (asset_capitalization.py:336).
  ACCOUNTING_ASSET_CAPITALIZATION_NO_SOURCE: 'INVALID_ARGUMENT',
  // A goods receipt row of a fixed asset: no category, no location, a quantity that is not whole, an item that makes no cards by itself.
  ACCOUNTING_ASSET_RECEIPT_LOCATION: 'INVALID_ARGUMENT',
  ACCOUNTING_ASSET_RECEIPT_QTY: 'INVALID_ARGUMENT',
  ACCOUNTING_ASSET_RECEIPT_NAMING_SERIES: 'INVALID_ARGUMENT',
  // A return of a receipt that has approved cards (buying_controller.py:507) and the cancellation of one (`update_fixed_asset`).
  ACCOUNTING_ASSET_RECEIPT_RETURN_LINKED: 'FAILED_PRECONDITION',
  ACCOUNTING_ASSET_RECEIPT_CANCEL_LINKED: 'FAILED_PRECONDITION',
  // The invoice that follows the receipt is priced differently and the card it made already depreciates.
  ACCOUNTING_ASSET_RECEIPT_PRICE_DEPRECIATING: 'FAILED_PRECONDITION',
} as const;

export type AssetStockReason = keyof typeof ASSET_STOCK_ERRORS;
