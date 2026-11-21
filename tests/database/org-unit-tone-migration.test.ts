import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'org-unit-tone-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// A unit's identity tone (visual-language.md step 5): nullable, so existing units keep the hashed tone.
describeMigration('202611212000_org_unit_tone', {
  sources,
  up: async ({ connection, expectCollection }) => {
    await expectCollection('orgUnits').toHaveField('tone', {
      type: 'string',
      nullable: true,
    });
    const now = new Date();
    await connection.query
      .insertInto('orgUnits')
      .values({ id: 't1', title: 'T1', createdAt: now, updatedAt: now })
      .execute();
    await connection.query
      .insertInto('orgUnits')
      .values({
        id: 't2',
        title: 'T2',
        tone: 'violet',
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    const rows = await connection.query
      .selectFrom('orgUnits')
      .select(['id', 'tone'])
      .where('id', 'in', ['t1', 't2'])
      .orderBy('id', 'asc')
      .execute<{ id: string; tone: string | null }>();
    expect(rows.map((row) => row.tone ?? null)).toEqual([null, 'violet']);
    // `up` runs again after `down`: leave the table as it was found.
    await connection.query
      .deleteFrom('orgUnits')
      .where('id', 'in', ['t1', 't2'])
      .execute();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('orgUnits').not.toHaveField('tone');
  },
});
