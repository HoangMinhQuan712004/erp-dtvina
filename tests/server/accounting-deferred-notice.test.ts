// @vitest-environment node
import { expect, test } from 'vitest';

import { settleAfterCommit } from '../../server/accounting/deferred-rules.js';

// F66: `send_mail(deferred_process)` of ERPNext (deferred_revenue.py:594-602) writes to the System Managers, not to whoever made the run.
test('the failed rows of a deferral run are mailed to every system administrator, one notice each', async () => {
  const sent: Record<string, unknown>[] = [];
  const mailer = {
    toPerson: (kind: string, input: Record<string, unknown>) => {
      sent.push({ kind, ...input });
      return Promise.resolve();
    },
  };
  await settleAfterCommit(
    {
      booking: () => {
        throw new Error('not used');
      },
      connection: () => {
        throw new Error('not used');
      },
      mailer: () => mailer as never,
      administrators: () =>
        Promise.resolve([
          { id: 'a1', email: 'a1@example.test' },
          { id: 'a2', email: null },
        ]),
    },
    {
      id: 'run-1',
      type: 'income',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      postingDate: '2026-10-31',
      account: null,
      actorId: 'maker',
    } as never,
    'PDA-1',
    [{ voucher: 'INV-1', period: '2026-10', message: 'closed' } as never],
  );
  expect(sent.map((item) => [item.kind, item.userId, item.address, item.key])).toEqual([
    ['deferredFailed', 'a1', 'a1@example.test', 'run-1:a1'],
    ['deferredFailed', 'a2', null, 'run-1:a2'],
  ]);
  expect(sent.every((item) => item.path === '/accounting/process-deferred/run-1')).toBe(true);
  // The person who made the run is not written to.
  expect(sent.some((item) => item.userId === 'maker')).toBe(false);
});
