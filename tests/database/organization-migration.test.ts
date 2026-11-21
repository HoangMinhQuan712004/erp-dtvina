import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'organization-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The organisation tables (server/organization/service.ts).
describeMigration('202611211200_create_organization', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect((await expectCollection('orgUnits').toExist()).primaryKey).toEqual([
      'id',
    ]);
    expect(
      (await expectCollection('orgUnitDeputies').toExist()).primaryKey,
    ).toEqual(['unitId', 'userId']);
    expect(
      (await expectCollection('orgMemberships').toExist()).primaryKey,
    ).toEqual(['unitId', 'userId']);
    await expectCollection('orgState').toExist();
    const now = new Date();
    await connection.query
      .insertInto('orgUnits')
      .values({ id: 'p1', title: 'Phòng 1', createdAt: now, updatedAt: now })
      .execute();
    const unit = await connection.query
      .selectFrom('orgUnits')
      .select(['active', 'sortOrder', 'parentId', 'headId'])
      .where('id', '=', 'p1')
      .executeTakeFirst<Record<string, unknown>>();
    // A new unit is on, first in order, a root without a head.
    expect(Boolean(unit?.active)).toBe(true);
    expect(Number(unit?.sortOrder)).toBe(0);
    expect(unit?.parentId ?? null).toBeNull();
    const member = { unitId: 'p1', userId: 'u1', createdAt: now };
    await connection.query
      .insertInto('orgMemberships')
      .values(member)
      .execute();
    // One membership per person and unit.
    await expect(
      connection.query.insertInto('orgMemberships').values(member).execute(),
    ).rejects.toThrow();
    await connection.query
      .insertInto('orgUnitDeputies')
      .values({ unitId: 'p1', userId: 'u2' })
      .execute();
    await expect(
      connection.query
        .insertInto('orgUnitDeputies')
        .values({ unitId: 'p1', userId: 'u2' })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'orgUnits',
      'orgUnitDeputies',
      'orgMemberships',
      'orgState',
    ])
      await expectCollection(name).not.toExist();
  },
});
