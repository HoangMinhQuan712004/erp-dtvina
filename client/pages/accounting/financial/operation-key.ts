import { createUuid } from '@nocobase/app-client';

/**
 * The `Idempotency-Key` of a write the server keeps a receipt for: a millisecond timestamp and a UUID
 * (`INVALID_OPERATION_KEY` otherwise). One key for each dialog, so a second press is the same operation.
 */
export function operationKey(): string {
  return `${Date.now()}.${createUuid()}`;
}
