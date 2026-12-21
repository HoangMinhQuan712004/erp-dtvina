import { AccountingError } from '../accounting/errors.js';
import { COSTING_ERRORS } from './costing-reasons.js';

export { COSTING_ERRORS };

export type CostingErrorReason = keyof typeof COSTING_ERRORS;

export const costingError = (
  reason: CostingErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): AccountingError => new AccountingError(reason, message, field, metadata);
