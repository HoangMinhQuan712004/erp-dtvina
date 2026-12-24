import { AsyncLocalStorage } from 'node:async_hooks';
import type { DatabaseConnection } from '@nocobase/db';
import { vi } from 'vitest';

import { NotificationSettingsService } from '../../server/notification-settings/service.js';

/**
 * Catches a read of the notification settings made while a transaction is open. SQLite has one connection: the read
 * waits for the transaction that waits for it, 60 seconds, and only when the settings cache is cold.
 */
export function guardSettingsReads(connection: DatabaseConnection) {
  const open = new AsyncLocalStorage<{ open: boolean }>();
  const seen = { transactions: 0, inside: [] as string[] };
  const transaction = connection.transaction.bind(connection) as (
    work: (tx: unknown) => Promise<unknown>,
    ...rest: unknown[]
  ) => Promise<unknown>;
  vi.spyOn(connection, 'transaction').mockImplementation(((
    work: (tx: unknown) => Promise<unknown>,
    ...rest: unknown[]
  ) => {
    seen.transactions += 1;
    const state = { open: true };
    return transaction(
      (tx) => open.run(state, () => work(tx)),
      ...rest,
    ).finally(() => {
      state.open = false;
    });
  }) as never);
  const service = NotificationSettingsService.prototype as unknown as {
    snapshot(): Promise<unknown>;
  };
  const read = service.snapshot;
  vi.spyOn(service, 'snapshot').mockImplementation(function (this: unknown) {
    if (open.getStore()?.open)
      seen.inside.push(new Error('read inside a transaction').stack ?? '');
    return read.call(this);
  });
  return seen;
}
