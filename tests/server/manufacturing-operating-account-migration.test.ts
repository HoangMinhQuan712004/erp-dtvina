// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import fill from '../../database/main/migrations/202612290100_manufacturing_operating_account_default.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { worldFor } from './manufacturing-material-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the default operating cost account is filled from the chart (TT99: the last detail account of 627) where it is empty, and a chosen one is kept', async ({
  app,
  testApp,
  database,
}) => {
  await worldFor('vn_tt99_2025')(app, testApp);
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const knex = await connection.client<Knex>();
  const value = async () =>
    (
      (await knex('manufacturing_settings')
        .where({ id: 'main' })
        .first('default_operating_cost_account_id')) as {
        default_operating_cost_account_id: string | null;
      }
    ).default_operating_cost_account_id;
  await knex('manufacturing_settings')
    .where({ id: 'main' })
    .update({ default_operating_cost_account_id: null });
  await fill.up(context);
  const chosen = await value();
  const account = (await knex('accounts').where({ id: chosen }).first(
    'account_number',
    'is_group',
  )) as { account_number: string; is_group: boolean | number };
  expect(account.account_number.startsWith('627')).toBe(true);
  expect(Boolean(account.is_group)).toBe(false);
  // Another account chosen by a person stays.
  const other = (await knex('accounts')
    .where({ account_number: '622', is_group: false })
    .first('id')) as { id: string };
  await knex('manufacturing_settings')
    .where({ id: 'main' })
    .update({ default_operating_cost_account_id: other.id });
  await fill.up(context);
  expect(await value()).toBe(other.id);
});
