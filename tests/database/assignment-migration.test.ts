import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'assignment-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const INTAKE = [
  'intakeMode',
  'intakeAssigneeId',
  'intakeAutoMode',
  'intakeCursor',
];

// Work assignment (build-plan.md, phase 10): steps and their versions, work items, a unit's intake and its people.
describeMigration('202611212200_create_assignment', {
  sources,
  up: async ({ connection, expectCollection }) => {
    for (const field of INTAKE)
      await expectCollection('orgUnits').toHaveField(field, { nullable: true });
    expect(
      (await expectCollection('orgUnitDispatchers').toExist()).primaryKey,
    ).toEqual(['unitId', 'userId']);
    await expectCollection('orgUnitDispatchers').toHaveIndex(['userId']);
    expect(
      (await expectCollection('orgUnitAutoAssignees').toExist()).primaryKey,
    ).toEqual(['unitId', 'userId']);
    for (const name of ['workSteps', 'workStepVersions', 'workItems'])
      expect((await expectCollection(name).toExist()).primaryKey).toEqual([
        'id',
      ]);
    // The three indexes of the plan, and those of the sweep, a source and a document below.
    for (const columns of [
      ['holderUnitId', 'status'],
      ['assigneeId', 'status'],
      ['status', 'dueAt'],
      ['status', 'escalateAt'],
      ['sourceType', 'sourceId'],
      ['downstreamType', 'downstreamId'],
    ])
      await expectCollection('workItems').toHaveIndex(columns);
    await expectCollection('workStepVersions').toHaveIndex(
      ['stepId', 'version'],
      { unique: true },
    );
    // One version number per step.
    const version = {
      id: randomUUID(),
      stepId: 'A.b',
      version: 1,
      definition: JSON.stringify({ enabled: true }),
      savedById: 'u1',
      savedAt: new Date(),
    };
    await connection.query
      .insertInto('workStepVersions')
      .values(version)
      .execute();
    await expect(
      connection.query
        .insertInto('workStepVersions')
        .values({ ...version, id: randomUUID() })
        .execute(),
    ).rejects.toThrow();
    // A unit names a dispatcher once.
    const dispatcher = { unitId: 'u', userId: 'p', createdAt: new Date() };
    await connection.query
      .insertInto('orgUnitDispatchers')
      .values(dispatcher)
      .execute();
    await expect(
      connection.query
        .insertInto('orgUnitDispatchers')
        .values(dispatcher)
        .execute(),
    ).rejects.toThrow();
    // `up` runs again after `down` on the same database: leave nothing behind.
    await connection.query
      .deleteFrom('workStepVersions')
      .where('stepId', '=', 'A.b')
      .execute();
    await connection.query
      .deleteFrom('orgUnitDispatchers')
      .where('unitId', '=', 'u')
      .execute();
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'workSteps',
      'workStepVersions',
      'workItems',
      'orgUnitDispatchers',
      'orgUnitAutoAssignees',
    ])
      await expectCollection(name).not.toExist();
    for (const field of INTAKE)
      await expectCollection('orgUnits').not.toHaveField(field);
  },
});
