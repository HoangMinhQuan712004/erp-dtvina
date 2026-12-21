import { AccountingError } from '../accounting/errors.js';
import { MATERIAL_ERRORS } from './material-reasons.js';

export { MATERIAL_ERRORS };

export type MaterialErrorReason = keyof typeof MATERIAL_ERRORS;

export const materialError = (
  reason: MaterialErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): AccountingError => new AccountingError(reason, message, field, metadata);
