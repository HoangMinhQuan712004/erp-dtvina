// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import migration from '../../database/main/migrations/202612040200_audit_object_id_length.js';

/**
 * An audit row can name a background job ("jobs/<base64 name>/<uuid>", 72 characters in the development data). SQLite lets it
 * pass; PostgreSQL refused the copy of the development database into the Docker environment (2026-12-04). Run on PostgreSQL
 * with NOCOBASE_TEST_DB_DIALECT=postgres for the length checks; on SQLite the migration still has to run up and down.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the migration widens audit_events.object_id up, down and up again', async ({
  database,
  connection,
}) => {
  const length = async () => {
    const knex = await connection.client<any>();
    const rows = (await knex('information_schema.columns')
      .select('character_maximum_length')
      .where({ table_name: 'audit_events', column_name: 'object_id' })
      .whereRaw('table_schema = current_schema()')) as {
      character_maximum_length: number | null;
    }[];
    return rows[0]?.character_maximum_length;
  };
  const context = { builder: database.builder() } as unknown as MigrationContext;
  const postgres = connection.dialect === 'postgres';
  if (postgres) expect(await length()).toBe(255);
  await migration.down(context);
  if (postgres) expect(await length()).toBe(64);
  await migration.up(context);
  if (postgres) expect(await length()).toBe(255);
});
