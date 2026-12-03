// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { MigrationContext } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import migration from '../../database/main/migrations/202612030200_accounts_code_length.js';

/**
 * The Thông tư 99 chart has account names of 94 characters, and an account's code is "number - name"; the column held 100.
 * SQLite let it pass, PostgreSQL refused the whole chart (found on the Docker staging environment, 2026-12-03). Run on
 * PostgreSQL with NOCOBASE_TEST_DB_DIALECT=postgres; on SQLite the chart loads either way.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the migration widens accounts.code up, down and up again, and the real chart then loads', async ({
  testApp,
  database,
  connection,
}) => {
  const length = async () => {
    const knex = await connection.client<any>();
    const rows = (await knex('information_schema.columns')
      .select('character_maximum_length')
      .where({ table_name: 'accounts', column_name: 'code' })
      // PostgreSQL gives each test file a schema of its own in one database; without this the first `accounts` of
      // any file running in parallel answers.
      .whereRaw('table_schema = current_schema()')) as {
      character_maximum_length: number | null;
    }[];
    return rows[0]?.character_maximum_length;
  };
  const context = { builder: database.builder() } as unknown as MigrationContext;
  const postgres = connection.dialect === 'postgres';
  if (postgres) expect(await length()).toBe(400);
  await migration.down(context);
  if (postgres) expect(await length()).toBe(100);
  await migration.up(context);
  if (postgres) expect(await length()).toBe(400);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const reply = await admin.fetch('/accounting/charts/load', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
    },
    body: JSON.stringify({ template: 'vn_tt99_2025' }),
  });
  expect({ status: reply.status, body: await reply.text() }).toMatchObject({
    status: 200,
  });
});
