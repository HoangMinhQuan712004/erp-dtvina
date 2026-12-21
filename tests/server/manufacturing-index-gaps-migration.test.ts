// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import gaps from '../../database/main/migrations/202612270610_manufacturing_index_gaps.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});

const NAMES: [string, string, string][] = [
  ['manufactureTransfers', 'ix_manufacture_transfers_is_return', 'is_return'],
  ['manufactureTransfers', 'ix_manufacture_transfers_is_additional_transfer', 'is_additional_transfer'],
  ['manufactureEntryCosts', 'ix_manufacture_entry_costs_expense_account_id', 'expense_account_id'],
  ['jobCards', 'ix_job_cards_last_worker_id', 'last_worker_id'],
  ['jobCards', 'ix_job_cards_work_status', 'work_status'],
  ['productionCostings', 'ix_production_costings_period_to', 'period_to'],
  ['productionCostingLines', 'ix_production_costing_lines_item_id', 'item_id'],
  ['productionCostingLines', 'ix_production_costing_lines_uom_id', 'uom_id'],
];

test('the Sản xuất index gaps go down and up: each named index leads its column and is gone after down', async ({ app, testApp, database }) => {
  await buildWorld(app, testApp, 'vn_tt99_2025');
  const connection = connectionOf(app);
  const context = { builder: database.builder(), query: connection.query, connection } as unknown as MigrationContext;
  const has = async (collection: string, name: string, column: string): Promise<boolean> => {
    const physical = await connection.collections.getPhysical(collection);
    return Boolean(physical?.indexes.some((index) => index.name === name && index.keys[0]?.columnName === column));
  };
  for (const [collection, name, column] of NAMES) expect(await has(collection, name, column), `${name} before`).toBe(true);
  await gaps.down(context);
  for (const [collection, name, column] of NAMES) expect(await has(collection, name, column), `${name} after down`).toBe(false);
  await gaps.up(context);
  for (const [collection, name, column] of NAMES) expect(await has(collection, name, column), `${name} after up`).toBe(true);
  // On PostgreSQL the searched text columns carry a trigram index, and it goes with `down` too.
  if (connection.dialect === 'postgres') {
    const trigram = async (collection: string, column: string): Promise<boolean> => {
      const physical = await connection.collections.getPhysical(collection);
      return Boolean(physical?.indexes.some((index) => index.method === 'gin' && index.keys.some((key) => key.expression?.includes(column))));
    };
    expect(await trigram('jobCards', 'last_worker_id')).toBe(true);
    await gaps.down(context);
    expect(await trigram('jobCards', 'last_worker_id')).toBe(false);
    expect(await trigram('manufactureEntries', 'work_order_id')).toBe(false);
    await gaps.up(context);
    expect(await trigram('manufactureEntries', 'work_order_id')).toBe(true);
  }
});
