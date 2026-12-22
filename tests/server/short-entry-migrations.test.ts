// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import cards from '../../database/main/migrations/202612290300_assets_item_optional.js';
import warehouses from '../../database/main/migrations/202612290400_manufacturing_default_warehouses.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the item of an asset card is optional after up, required again after down', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const knex = await connection.client<Knex>();
  const nullable = async (): Promise<boolean> =>
    (await knex('assets').columnInfo())['item_code']!.nullable;
  expect(await nullable()).toBe(true);
  await cards.down!(context);
  expect(await nullable()).toBe(false);
  await cards.up(context);
  expect(await nullable()).toBe(true);
});

test('empty default warehouses of manufacturing are filled with the two of a new company; a chosen one and a missing one are left', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const knex = await connection.client<Knex>();
  const values = async () =>
    (await knex('manufacturing_settings')
      .where({ id: 'main' })
      .first('default_wip_warehouse_id', 'default_fg_warehouse_id')) as {
      default_wip_warehouse_id: string | null;
      default_fg_warehouse_id: string | null;
    };
  const wip = 'default-warehouse-kho-san-xuat-do-dang';
  const fg = 'default-warehouse-kho-thanh-pham';
  await knex('warehouses').whereIn('id', [wip, fg]).delete();
  await knex('manufacturing_settings').where({ id: 'main' }).update({
    default_wip_warehouse_id: null,
    default_fg_warehouse_id: 'chosen',
  });
  // Neither warehouse is there: nothing is filled.
  await warehouses.up(context);
  expect(await values()).toEqual({
    default_wip_warehouse_id: null,
    default_fg_warehouse_id: 'chosen',
  });
  const now = new Date();
  await knex('warehouses').insert(
    [wip, fg].map((id) => ({
      id,
      code: id,
      name: id,
      active: true,
      is_group: false,
      created_at: now,
      updated_at: now,
    })),
  );
  await warehouses.up(context);
  expect(await values()).toEqual({
    default_wip_warehouse_id: wip,
    default_fg_warehouse_id: 'chosen',
  });
  // `down` leaves what is filled: a choice of a person cannot be told from it.
  await warehouses.down!(context);
  expect((await values()).default_wip_warehouse_id).toBe(wip);
});
