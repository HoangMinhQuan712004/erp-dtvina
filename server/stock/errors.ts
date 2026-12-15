import { AccountingError } from '../accounting/errors.js';
import type { StockErrorReason } from './error-reasons.js';

/** A refusal of the stock ledger as the API answers it (an `AccountingError` with a stock reason). */
export const stockError = (
  reason: StockErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): AccountingError => new AccountingError(reason, message, field, metadata);
