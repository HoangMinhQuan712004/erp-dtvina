import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'process-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const transition = (recordId: string, version: number, requestKey: string) => ({
  lifecycle: 'doc.A.v1',
  recordId,
  transition: 'submit',
  from: 'draft',
  to: 'approved',
  actorId: 'u1',
  input: JSON.stringify({}),
  at: new Date(),
  version,
  requestId: null,
  requestKey,
});

// The document process (build-plan.md, phase 8): the lifecycle's log and follow-up runs, and the parameter versions.
describeMigration('202611211800_create_process', {
  sources,
  up: async ({ connection, expectCollection }) => {
    await expectCollection('lifecycleTransitions').toExist();
    await expectCollection('lifecycleEffectRuns').toExist();
    expect(
      (await expectCollection('processParameterVersions').toExist()).primaryKey,
    ).toEqual(['id']);
    // The two unique indexes the Repository store relies on, and the run history's.
    await expectCollection('lifecycleTransitions').toHaveIndex(
      ['lifecycle', 'recordId', 'version'],
      { unique: true },
    );
    await expectCollection('lifecycleTransitions').toHaveIndex(
      ['lifecycle', 'recordId', 'requestKey'],
      { unique: true },
    );
    await expectCollection('lifecycleEffectRuns').toHaveIndex(['status', 'id']);
    await expectCollection('lifecycleEffectRuns').toHaveIndex([
      'lifecycle',
      'recordId',
      'id',
    ]);
    await expectCollection('processParameterVersions').toHaveIndex(
      ['type', 'version'],
      { unique: true },
    );
    // `up` runs again after `down`: fresh ids each time.
    const run = randomUUID().slice(0, 8);
    await connection.query
      .insertInto('lifecycleTransitions')
      .values(transition(`r-${run}`, 1, '$v:1'))
      .execute();
    // One entry per version of a record: a second writer of the same step is refused by the index.
    await expect(
      connection.query
        .insertInto('lifecycleTransitions')
        .values(transition(`r-${run}`, 1, '$v:1b'))
        .execute(),
    ).rejects.toThrow();
    const version = {
      id: randomUUID(),
      type: `A${run}`,
      version: 1,
      values: JSON.stringify({ overrunB: 5 }),
      savedById: 'u1',
      savedAt: new Date(),
    };
    await connection.query
      .insertInto('processParameterVersions')
      .values(version)
      .execute();
    await expect(
      connection.query
        .insertInto('processParameterVersions')
        .values({ ...version, id: randomUUID() })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'lifecycleTransitions',
      'lifecycleEffectRuns',
      'processParameterVersions',
    ])
      await expectCollection(name).not.toExist();
  },
});
