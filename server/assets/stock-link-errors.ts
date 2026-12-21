import { AccountingError } from '../accounting/errors.js';
import type { AssetStockReason } from './stock-link-names.js';

/** The refusal of the Kho link of the assets (K57d); its reasons are in `ASSET_STOCK_ERRORS`, part of `ACCOUNTING_ERRORS`. */
export const assetStockError = (
  reason: AssetStockReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): AccountingError => new AccountingError(reason, message, field, metadata);
