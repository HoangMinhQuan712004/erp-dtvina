import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'role-rebinds-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The revision a role's naming replaced (server/permissions/service.ts, `bindRole`): one row per role.
describeMigration('202611231600_create_role_rebinds', {
  sources,
  up: async ({ connection, expectCollection }) => {
    const table = await expectCollection('erpRoleRebinds').toExist();
    expect(table.primaryKey).toEqual(['permissionSet']);
    for (const field of [
      'permissionSet',
      'fromRevision',
      'toRevision',
      'createdAt',
    ])
      await expectCollection('erpRoleRebinds').toHaveField(field, {
        nullable: false,
      });
    const row = {
      permissionSet: 'acct',
      fromRevision: 'r0',
      toRevision: 'r1',
      createdAt: new Date(),
    };
    await connection.query.insertInto('erpRoleRebinds').values(row).execute();
    // One row per role.
    await expect(
      connection.query.insertInto('erpRoleRebinds').values(row).execute(),
    ).rejects.toThrow();
    await connection.query
      .deleteFrom('erpRoleRebinds')
      .where('permissionSet', '=', 'acct')
      .execute();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('erpRoleRebinds').not.toExist();
  },
});
