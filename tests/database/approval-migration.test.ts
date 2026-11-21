import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'approval-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'approvalFlows',
  'approvalFlowVersions',
  'approvalRuns',
  'approvalTasks',
  'approvalDelegations',
];

// The approval engine (build-plan.md, phase 9): flows and their immutable versions, runs, tasks and delegations.
describeMigration('202611211900_create_approval', {
  sources,
  up: async ({ connection, expectCollection }) => {
    for (const name of TABLES)
      expect((await expectCollection(name).toExist()).primaryKey).toEqual([
        'id',
      ]);
    // The indexes of the plan: the Inbox, the sweep and the run's tasks.
    await expectCollection('approvalTasks').toHaveIndex([
      'assigneeId',
      'status',
    ]);
    await expectCollection('approvalTasks').toHaveIndex(['status', 'dueAt']);
    await expectCollection('approvalTasks').toHaveIndex(['status', 'remindAt']);
    await expectCollection('approvalTasks').toHaveIndex(['runId']);
    await expectCollection('approvalRuns').toHaveIndex(
      ['type', 'recordId', 'round'],
      { unique: true },
    );
    await expectCollection('approvalFlowVersions').toHaveIndex(
      ['flowId', 'version'],
      { unique: true },
    );
    await expectCollection('approvalDelegations').toHaveIndex([
      'fromUserId',
      'endsAt',
    ]);
    // `up` runs again after `down`: fresh ids each time.
    const run = {
      id: randomUUID(),
      type: 'A',
      recordId: randomUUID(),
      round: 1,
      number: null,
      flowId: null,
      flowVersionId: null,
      flowTitle: null,
      state: JSON.stringify({ levels: [] }),
      level: null,
      status: 'running',
      submitterId: 'u1',
      submittedAt: new Date(),
      endedAt: null,
      returnedLevel: null,
      notifiedAt: null,
    };
    await connection.query.insertInto('approvalRuns').values(run).execute();
    // One run per round of a document.
    await expect(
      connection.query
        .insertInto('approvalRuns')
        .values({ ...run, id: randomUUID() })
        .execute(),
    ).rejects.toThrow();
    const version = {
      id: randomUUID(),
      flowId: randomUUID(),
      version: 1,
      title: 'Flow',
      definition: JSON.stringify({ conditions: [], levels: [] }),
      savedById: 'u1',
      savedAt: new Date(),
    };
    await connection.query
      .insertInto('approvalFlowVersions')
      .values(version)
      .execute();
    await expect(
      connection.query
        .insertInto('approvalFlowVersions')
        .values({ ...version, id: randomUUID() })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
  },
});
