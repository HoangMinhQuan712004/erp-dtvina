import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'role-profile-tone-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// A role's identity tone (visual-language.md step 5): nullable, so existing roles keep the hashed tone.
describeMigration('202611212100_role_profile_tone', {
  sources,
  up: async ({ connection, expectCollection }) => {
    await expectCollection('erpRoleProfiles').toHaveField('tone', {
      type: 'string',
      nullable: true,
    });
    const now = new Date();
    await connection.query
      .insertInto('erpRoleProfiles')
      .values({ key: 'tone-a', description: null, updatedAt: now })
      .execute();
    await connection.query
      .insertInto('erpRoleProfiles')
      .values({ key: 'tone-b', description: 'B', tone: 'teal', updatedAt: now })
      .execute();
    const rows = await connection.query
      .selectFrom('erpRoleProfiles')
      .select(['key', 'tone'])
      .where('key', 'in', ['tone-a', 'tone-b'])
      .orderBy('key', 'asc')
      .execute<{ key: string; tone: string | null }>();
    expect(rows.map((row) => row.tone ?? null)).toEqual([null, 'teal']);
    // `up` runs again after `down`: leave the table as it was found.
    await connection.query
      .deleteFrom('erpRoleProfiles')
      .where('key', 'in', ['tone-a', 'tone-b'])
      .execute();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('erpRoleProfiles').not.toHaveField('tone');
  },
});
