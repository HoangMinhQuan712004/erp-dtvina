// @vitest-environment node
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import type { DatabaseConnection } from '@nocobase/db';

import {
  NOTICE_OUTBOX_TABLE,
  noticeOutboxToken,
  type NoticeOutbox,
  type QueuedNotice,
} from '../../server/approval/outbox.js';
import { outboxJobsOf } from '../../server/providers/approval.js';
import {
  OperationReceipt,
  receiptCall,
  runReceipt,
  transactionUnder,
} from '../../server/shared/operation-receipt.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { operationKey } from './submission-fixture.js';

/**
 * The notice outbox itself (perf-background.md, B1; `.agents/rules/notifications.md`, "The outbox"): its rows leave on
 * a jobs backend of their own, a rolled-back write leaves nothing behind, the lease is renewed while a long row is sent,
 * and a row that kills its process each time is given up.
 */
vi.setConfig({ testTimeout: 120_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: {
      channels: { inbox: { type: 'in-app' } },
      outboxJobs: 'noticeOutbox',
    },
    jobs: {
      backends: {
        noticeOutbox: {
          adapter: 'memory',
          namespace: 'notice-outbox-test',
          concurrency: 2,
          persistence: {
            path: path.join(os.tmpdir(), `notice-outbox-test-${process.pid}`),
          },
        },
      },
    },
  },
});

const notices = (count: number, tag: string): QueuedNotice[] =>
  Array.from({ length: count }, (_, index) => ({ key: `${tag}:${index}` }));

async function rowsOf(connection: DatabaseConnection, scope: string) {
  return connection.query
    .selectFrom(NOTICE_OUTBOX_TABLE)
    .select([
      'id',
      'status',
      'attempts',
      'abandoned',
      'leaseUntil',
      'leaseToken',
    ])
    .where('scope', '=', scope)
    .execute<{
      id: string;
      status: string;
      attempts: unknown;
      abandoned: unknown;
      leaseUntil: unknown;
      leaseToken: unknown;
    }>();
}

/** Writes `count` notices under `scope` in their own transaction, without handing the rows to a job. */
async function parked(
  outbox: NoticeOutbox,
  connection: DatabaseConnection,
  scope: string,
  count: number,
): Promise<string[]> {
  const enqueue = vi.spyOn(outbox, 'enqueue').mockResolvedValue(undefined);
  try {
    await connection.transaction((tx) =>
      outbox.write(tx, 'comment', scope, notices(count, scope)),
    );
  } finally {
    enqueue.mockRestore();
  }
  return (await rowsOf(connection, scope)).map((row) => row.id);
}

test('the outbox jobs backend is notification.outboxJobs, else the Deliveries’ one, else jobs.default', () => {
  expect(
    outboxJobsOf({ jobs: 'notifications', outboxJobs: 'noticeOutbox' }),
  ).toBe('noticeOutbox');
  expect(outboxJobsOf({ jobs: 'notifications' })).toBe('notifications');
  expect(outboxJobsOf({})).toBeUndefined();
  expect(outboxJobsOf(undefined)).toBeUndefined();
});

test('rows leave as jobs on the dedicated noticeOutbox backend', async ({
  app,
  connection,
}) => {
  const outbox = app.container.resolve(noticeOutboxToken);
  expect(outbox.jobsBackend).toBe('noticeOutbox');
  // The executor of that backend is the one the provider set up: asking for it again answers the same instance.
  const executor = app.container
    .resolve(jobExecutorServiceToken)
    .getJobExecutor('erp2.notices', 'noticeOutbox');
  const added = vi.spyOn(executor, 'addJob');
  const handled: string[] = [];
  const release = outbox.register('comment', async (batch) => {
    handled.push(...batch.map((notice) => notice.key));
    return batch.map((notice) => notice.key);
  });
  try {
    const scope = `comment:${randomUUID()}`;
    await connection.transaction((tx) =>
      outbox.write(tx, 'comment', scope, notices(3, scope)),
    );
    expect(added).toHaveBeenCalledTimes(1);
    await vi.waitFor(
      async () => {
        expect((await rowsOf(connection, scope))[0]?.status).toBe('done');
      },
      { timeout: 10_000, interval: 50 },
    );
    expect(handled.sort()).toEqual(
      notices(3, scope)
        .map((n) => n.key)
        .sort(),
    );
  } finally {
    added.mockRestore();
    release();
  }
  // The first test of the file also boots the app, which alone takes minutes on a loaded machine.
}, 900_000);

test('a rolled-back write leaves no outbox row: a transaction, a receipt, a savepoint inside a receipt', async ({
  app,
  connection,
}) => {
  const outbox = app.container.resolve(noticeOutboxToken);
  const enqueue = vi.spyOn(outbox, 'enqueue');
  const principal = `test:${randomUUID()}`;
  const call = (scope: string) =>
    receiptCall(new OperationReceipt(operationKey(), principal), {
      operation: `test.notice:${scope}`,
      input: { scope },
    });
  const boom = new Error('rolled back');
  try {
    // A plain transaction that throws.
    const plain = `comment:${randomUUID()}`;
    await expect(
      connection.transaction(async (tx) => {
        await outbox.write(tx, 'comment', plain, notices(3, plain));
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(await rowsOf(connection, plain)).toEqual([]);

    // The service's savepoint under the receipt's transaction, both rolled back.
    const receipted = `comment:${randomUUID()}`;
    await expect(
      transactionUnder(connection, call(receipted), async (tx) => {
        await outbox.write(tx, 'comment', receipted, notices(3, receipted));
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(await rowsOf(connection, receipted)).toEqual([]);

    // A savepoint rolled back while the receipt's transaction around it commits.
    const inner = `comment:${randomUUID()}`;
    const answer = await runReceipt(connection, call(inner), async (outer) => {
      await expect(
        outer.transaction(async (savepoint) => {
          await outbox.write(savepoint, 'comment', inner, notices(3, inner));
          throw boom;
        }),
      ).rejects.toBe(boom);
      return 'committed';
    });
    expect(answer).toBe('committed');
    expect(await rowsOf(connection, inner)).toEqual([]);

    // The same, in a plain transaction.
    const nested = `comment:${randomUUID()}`;
    await connection.transaction(async (outer) => {
      await expect(
        outer.transaction(async (savepoint) => {
          await outbox.write(savepoint, 'comment', nested, notices(3, nested));
          throw boom;
        }),
      ).rejects.toBe(boom);
    });
    expect(await rowsOf(connection, nested)).toEqual([]);

    // Nothing was handed to a job for rows that never existed.
    expect(enqueue).not.toHaveBeenCalled();
  } finally {
    enqueue.mockRestore();
  }
});

test('a long row renews its lease after each 50 notices, and stops when another process took it', async ({
  app,
  connection,
}) => {
  const outbox = app.container.resolve(noticeOutboxToken);
  const scope = `comment:${randomUUID()}`;
  const [id] = await parked(outbox, connection, scope, 120);
  const leases: number[] = [];
  let calls = 0;
  const release = outbox.register('comment', async (batch) => {
    calls += 1;
    const [row] = await rowsOf(connection, scope);
    leases.push(new Date(row!.leaseUntil as string).getTime());
    await new Promise((resolve) => setTimeout(resolve, 20));
    return batch.map((notice) => notice.key);
  });
  try {
    expect(await outbox.run(id!)).toBe(true);
    expect(calls).toBe(3);
    expect(leases[1]).toBeGreaterThan(leases[0]!);
    expect(leases[2]).toBeGreaterThan(leases[1]!);
    expect((await rowsOf(connection, scope))[0]?.status).toBe('done');
  } finally {
    release();
  }

  // Taken by another process during the first 50 (its token replaced ours): the rest is left to it.
  const stolen = `comment:${randomUUID()}`;
  const [other] = await parked(outbox, connection, stolen, 120);
  let taken = 0;
  const steal = outbox.register('comment', async (batch) => {
    taken += 1;
    await connection.query
      .updateTable(NOTICE_OUTBOX_TABLE)
      .set({ leaseToken: 'another-process' })
      .where('id', '=', other!)
      .execute();
    return batch.map((notice) => notice.key);
  });
  try {
    expect(await outbox.run(other!)).toBe(true);
    expect(taken).toBe(1);
    const [row] = await rowsOf(connection, stolen);
    expect(row).toMatchObject({
      status: 'pending',
      leaseToken: 'another-process',
    });
  } finally {
    steal();
  }
});

test('a row whose process dies each time it is sent is given up after 3 abandoned claims (failed)', async ({
  app,
  connection,
}) => {
  const outbox = app.container.resolve(noticeOutboxToken);
  const scope = `comment:${randomUUID()}`;
  const [id] = await parked(outbox, connection, scope, 2);
  // The handler never returns, as if the process died while sending: its claim keeps its token.
  let calls = 0;
  const hung: (() => void)[] = [];
  const release = outbox.register('comment', (batch) => {
    calls += 1;
    return new Promise((resolve) => {
      hung.push(() => resolve(batch.map((notice) => notice.key)));
    });
  });
  const running: Promise<boolean>[] = [];
  try {
    const start = Date.now();
    for (let claim = 0; claim < 3; claim += 1) {
      // Each later claim comes after the previous lease (2 minutes) ran out.
      running.push(outbox.run(id!, new Date(start + claim * 3 * 60_000)));
      await vi.waitFor(() => expect(calls).toBe(claim + 1), {
        timeout: 5_000,
        interval: 10,
      });
      const [row] = await rowsOf(connection, scope);
      expect(Number(row!.abandoned)).toBe(claim);
      expect(Number(row!.attempts)).toBe(claim + 1);
    }
    // The fourth finds the third claim abandoned too: the row is given up, nothing is sent again.
    expect(await outbox.run(id!, new Date(start + 9 * 60_000))).toBe(false);
    expect(calls).toBe(3);
    const [row] = await rowsOf(connection, scope);
    expect(row).toMatchObject({ status: 'failed', leaseToken: null });
    expect(Number(row!.abandoned)).toBe(3);

    // The stalled sends finishing late change nothing: their tokens are gone.
    for (const finish of hung) finish();
    expect(await Promise.all(running)).toEqual([true, true, true]);
    const [after] = await rowsOf(connection, scope);
    expect(after?.status).toBe('failed');
  } finally {
    for (const finish of hung) finish();
    release();
  }
});
