import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-add-e3-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// add-e3: `create_pr_in_draft_status` of Accounts Settings. The row that existed reads ERPNext's default (on), and `down` removes the column.
describeMigration('202611302400_accounting_add_e3_payment_request_setting', {
  sources,
  up: async ({ connection, expectCollection }) => {
    await expectCollection('accountSettings').toHaveField(
      'createPrInDraftStatus',
    );
    const row = await connection.query
      .selectFrom('accountSettings')
      .select(['createPrInDraftStatus'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ createPrInDraftStatus: unknown }>();
    expect(Boolean(row?.createPrInDraftStatus)).toBe(true);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountSettings').not.toHaveField(
      'createPrInDraftStatus',
    );
    await expectCollection('accountSettings').toExist();
  },
});
