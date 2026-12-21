import { AccountingError } from '../accounting/errors.js';
import { JOB_CARD_ERRORS } from './job-card-reasons.js';

export { JOB_CARD_ERRORS };

export type JobCardErrorReason = keyof typeof JOB_CARD_ERRORS;

export const jobCardError = (
  reason: JobCardErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): AccountingError => new AccountingError(reason, message, field, metadata);
