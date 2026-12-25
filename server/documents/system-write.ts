/**
 * A write the server makes on a person's behalf to documents they hold no grant on, after the route has checked its own
 * permission: a Purchasing reconciliation makes "Gỡ đối trừ" documents and the debit note of a returned purchase, both of
 * which belong to Kế toán, which may be switched off. Only the named types are opened, only inside `work`.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const writing = new AsyncLocalStorage<ReadonlySet<string>>();

export function asSystemWrite<T>(
  types: readonly string[],
  work: () => Promise<T>,
): Promise<T> {
  return writing.run(new Set(types), work);
}

export function isSystemWrite(type: string): boolean {
  return writing.getStore()?.has(type) ?? false;
}

/**
 * A change the server makes to a document because another one changed (a sales order lowering its work order): the
 * person holds the right to the action, but the document need not be theirs, so "only the maker edits a returned one"
 * does not apply. `reason` is written in the document's log.
 */
const following = new AsyncLocalStorage<string>();

export function asSourceChange<T>(
  reason: string,
  work: () => Promise<T>,
): Promise<T> {
  return following.run(reason, work);
}

export function sourceChange(): string | undefined {
  return following.getStore();
}
