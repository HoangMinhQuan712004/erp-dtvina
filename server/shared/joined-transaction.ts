import { AsyncLocalStorage } from 'node:async_hooks';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

/**
 * A document made, approved or cancelled inside the open transaction of another document (khung chứng từ 2;
 * ERPNext makes the child document in the parent's database transaction, `accounts/utils.py`
 * `make_exchange_gain_loss_journal`, `payment_reconciliation.py` `reconcile_dr_cr_note`).
 *
 * Why it used to hang. The document service reads through the manager's default connection (scopes, the organisation,
 * the numbering plan, the caller's permissions) before it opens its own transaction. Called from inside another
 * transaction, those reads and the new transaction asked the pool for a second connection; SQLite has one, which the
 * outer transaction holds, so the call waited for the pool's 60 second timeout. On PostgreSQL the second connection
 * exists but cannot see what the outer transaction wrote and does not commit or roll back with it.
 *
 * The fix is to run the call *joined* to the outer transaction: inside {@link joinTransaction}, `manager.connection()`
 * answers that transaction, so every read and the service's own `transaction()` (a savepoint then) use the one
 * connection. The call commits with the outer transaction, and a failure rolls back to the savepoint.
 *
 * Scope: only code inside `joinTransaction` is affected; a transaction does not join its callees on its own. The context is per
 * process and per call chain (`AsyncLocalStorage`), so another request, job or process is never routed into it, and a
 * transaction that has ended is never answered (a promise started inside it that outlives it falls back to the pool).
 */
const joined = new AsyncLocalStorage<DatabaseConnection>();
const INSTALLED = Symbol.for('erp2.joinedTransaction.installed');

type Completable = { isCompleted?: () => boolean };

/** The joined transaction of this call chain, when it is of `root`'s connection and still open. */
function ambient(root: DatabaseConnection): DatabaseConnection | undefined {
  const transaction = joined.getStore();
  if (!transaction || transaction.name !== root.name) return undefined;
  try {
    const client = (
      transaction as unknown as { getClient(): Completable }
    ).getClient();
    return client.isCompleted?.() ? undefined : transaction;
  } catch {
    return undefined;
  }
}

/** What a holder of the root connection uses to read, write and open a transaction. */
const DELEGATED = [
  'query',
  'repository',
  'createRepository',
  'transaction',
  'getClient',
  'client',
  'afterCommit',
  'afterRollback',
  'repositoryEvents',
  'withPolicies',
  'restrict',
] as const;

/**
 * Makes the application's default root connection answer the joined transaction. Other holders keep a reference to this
 * very object (the authorization plugin's permission store does), so it is changed in place: no copy, no new manager.
 * Idempotent.
 */
export function installJoinedTransaction(manager: DatabaseManager): void {
  const root = manager.connection() as DatabaseConnection & {
    [INSTALLED]?: true;
  };
  if (root[INSTALLED]) return;
  root[INSTALLED] = true;
  const record = root as unknown as Record<string, unknown>;
  for (const key of DELEGATED) {
    const original = record[key];
    if (typeof original === 'function') {
      record[key] = function (this: unknown, ...args: unknown[]) {
        const transaction = ambient(root);
        const target = transaction
          ? (transaction as unknown as Record<string, unknown>)
          : record;
        const method = transaction ? target[key] : original;
        return (method as (...a: unknown[]) => unknown).apply(
          transaction ?? root,
          args,
        );
      };
    } else if (original !== undefined) {
      Object.defineProperty(root, key, {
        configurable: true,
        get: () =>
          ambient(root)
            ? (ambient(root) as unknown as Record<string, unknown>)[key]
            : original,
      });
    }
  }
}

/** Runs `work` joined to `transaction` (see the file comment). */
export function joinTransaction<T>(
  transaction: DatabaseConnection,
  work: () => Promise<T>,
): Promise<T> {
  return joined.run(transaction, work);
}
