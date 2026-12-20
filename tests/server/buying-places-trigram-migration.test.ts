// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import trigram from '../../database/main/migrations/202612250600_buying_places_trigram.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});

test('the places of buying get their trigram indexes on PostgreSQL and the migration goes down and up on both databases', async ({ app, testApp, database }) => {
  await buildWorld(app, testApp, 'vn_tt99_2025');
  const connection = connectionOf(app);
  const context = { builder: database.builder(), query: connection.query, connection } as unknown as MigrationContext;
  const present = async (): Promise<string[]> => {
    if (connection.dialect !== 'postgres') return [];
    const knex = await connection.client<import('knex').Knex>();
    const rows = await knex.raw<{ rows: { indexname: string }[] }>(
      "SELECT indexname FROM pg_indexes WHERE tablename = 'buying_places' AND (indexname LIKE '%trgm' OR indexname LIKE '%search_text')",
    );
    return rows.rows.map((row) => row.indexname).sort();
  };
  const both = connection.dialect === 'postgres' ? ['ix_buying_places_name_trgm', 'ix_buying_places_search_text'] : [];
  await trigram.up(context);
  expect(await present()).toEqual(both);
  await trigram.down(context);
  expect(await present()).toEqual([]);
  await trigram.up(context);
  expect(await present()).toEqual(both);
});
