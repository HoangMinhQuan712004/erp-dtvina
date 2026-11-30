/**
 * The names of the three documents of B20-4 (docs/design/accounting-fields/gd3-tai-san.md 6, 7, 8): the value adjustment of a card, the
 * repair of a card, and the capitalisation of services and cards into a composite card. The tables are
 * `database/main/migrations/202611302000_accounting_asset_adjustments.ts`.
 */
export const ASSET_VALUE_ADJUSTMENT = 'assetValueAdjustment';
export const ASSET_VALUE_ADJUSTMENT_COLLECTION = 'assetValueAdjustments';

export const ASSET_REPAIR = 'assetRepair';
export const ASSET_REPAIR_COLLECTION = 'assetRepairs';
export const ASSET_REPAIR_INVOICES = 'invoices';
export const ASSET_REPAIR_INVOICES_COLLECTION = 'assetRepairInvoices';

export const ASSET_CAPITALIZATION = 'assetCapitalization';
export const ASSET_CAPITALIZATION_COLLECTION = 'assetCapitalizations';
export const ASSET_CAPITALIZATION_ASSET_ITEMS = 'assetItems';
export const ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION =
  'assetCapitalizationAssetItems';
export const ASSET_CAPITALIZATION_SERVICE_ITEMS = 'serviceItems';
export const ASSET_CAPITALIZATION_SERVICE_ITEMS_COLLECTION =
  'assetCapitalizationServiceItems';

/** asset_repair.json `repair_status`. */
export const REPAIR_STATUSES = ['pending', 'completed', 'cancelled'] as const;
export type RepairStatus = (typeof REPAIR_STATUSES)[number];
