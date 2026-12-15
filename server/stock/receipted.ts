import type { DatabaseConnection } from '@nocobase/db';

import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
} from '../shared/operation-receipt.js';

/**
 * One write of the stock rates, periods and method changes under the caller's `Idempotency-Key` (architecture.md 5): a retry with the same
 * key answers the first result before any check, and the transaction is a savepoint of the receipt's, so the receipt, the rows and the
 * audit row commit or roll back together. Without a receipt (a sweep, a test of the service) it is a plain transaction.
 */
export async function receipted<T>(
  connection: DatabaseConnection,
  receipt: OperationReceipt | undefined,
  operation: string,
  input: unknown,
  work: (tx: DatabaseConnection) => Promise<T>,
  /** Reads and refuses before the transaction opens, after a retry has been answered from its receipt. */
  precheck?: () => Promise<void>,
): Promise<T> {
  const call = receiptCall(receipt, { operation, input });
  const prior = await replayReceipt<T>(connection, call);
  if (prior) return prior.data;
  await precheck?.();
  return transactionUnder(connection, call, work);
}
