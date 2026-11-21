import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'role-profiles-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Role descriptions beside the plugin's Permission Sets (server/permissions/service.ts).
describeMigration('202611211400_create_role_profiles', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('erpRoleProfiles').toExist()).primaryKey,
    ).toEqual(['key']);
    const row = { key: 'sales', description: 'Lập A', updatedAt: new Date() };
    await connection.query.insertInto('erpRoleProfiles').values(row).execute();
    await expect(
      connection.query.insertInto('erpRoleProfiles').values(row).execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('erpRoleProfiles').not.toExist();
  },
});
