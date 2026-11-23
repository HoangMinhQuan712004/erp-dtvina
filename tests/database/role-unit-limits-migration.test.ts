import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'role-unit-limits-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Roles held "tại đơn vị" (access-redesign.md): one row per role, person and unit, read by person and by unit.
describeMigration('202611231300_create_role_unit_limits', {
  sources,
  up: async ({ connection, expectCollection }) => {
    const table = await expectCollection('erpRoleUnitLimits').toExist();
    expect(table.primaryKey).toEqual(['permissionSet', 'userId', 'unitId']);
    for (const field of [
      'permissionSet',
      'userId',
      'unitId',
      'assignedAt',
      'createdAt',
    ])
      await expectCollection('erpRoleUnitLimits').toHaveField(field, {
        nullable: false,
      });
    await expectCollection('erpRoleUnitLimits').toHaveIndex(['userId']);
    await expectCollection('erpRoleUnitLimits').toHaveIndex(['unitId']);
    const now = new Date();
    const row = {
      permissionSet: 'acct',
      userId: 'u1',
      unitId: 'pa',
      assignedAt: now,
      createdAt: now,
    };
    await connection.query
      .insertInto('erpRoleUnitLimits')
      .values(row)
      .execute();
    // The same role, person and unit twice is one row.
    await expect(
      connection.query.insertInto('erpRoleUnitLimits').values(row).execute(),
    ).rejects.toThrow();
    await connection.query
      .insertInto('erpRoleUnitLimits')
      .values({ ...row, unitId: 'pb' })
      .execute();
    const rows = await connection.query
      .selectFrom('erpRoleUnitLimits')
      .select(['unitId'])
      .where('userId', '=', 'u1')
      .orderBy('unitId', 'asc')
      .execute<{ unitId: string }>();
    expect(rows.map((item) => item.unitId)).toEqual(['pa', 'pb']);
    // `up` runs again after `down`, but leave the table as it was found anyway.
    await connection.query
      .deleteFrom('erpRoleUnitLimits')
      .where('userId', '=', 'u1')
      .execute();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('erpRoleUnitLimits').not.toExist();
  },
});
