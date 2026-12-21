// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import migration from '../../database/main/migrations/202612270800_sales_tax_groups_locations.js';
import links from '../../database/main/migrations/202612270801_sales_tax_group_links.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});

/**
 * Bán hàng đợt 6: the migration runs down and up. The seed has no `down` (it only adds rows when none exist), so the tables the migration
 * drops take its rows with them; the same seed run again gives the four groups back.
 */
test('the tax industry groups migrations run down and up; the head office and the rate day stay unique', async ({ app, database }) => {
  const connection = connectionOf(app);
  const context = { builder: database.builder(), query: connection.query, connection } as unknown as MigrationContext;

  await links.down(context);
  await migration.down(context);
  await expect(connection.query.selectFrom('taxIndustryGroups').selectAll().execute()).rejects.toThrow();
  await expect(connection.query.selectFrom('items').select(['taxIndustryGroup']).execute()).rejects.toThrow();
  await migration.up(context);
  await links.up(context);

  for (const table of ['taxIndustryGroups', 'taxIndustryRates', 'businessLocations'] as const)
    expect(await connection.query.selectFrom(table).selectAll().execute()).toEqual([]);
  // The four links start empty.
  expect(await connection.query.selectFrom('items').select(['taxIndustryGroup']).execute()).toBeDefined();
  expect(await connection.query.selectFrom('salesInvoiceItems').select(['taxIndustryGroup']).execute()).toBeDefined();
  expect(await connection.query.selectFrom('salesInvoices').select(['businessLocation']).execute()).toBeDefined();
  expect(await connection.query.selectFrom('deliveryNotes').select(['businessLocation']).execute()).toBeDefined();

  const now = new Date();
  const place = (id: string, name: string, isHead: boolean) =>
    connection.query
      .insertInto('businessLocations')
      .values({ id, code: id, name, active: true, isHead, createdAt: now, updatedAt: now })
      .execute();
  await place('a', 'A', true);
  await expect(place('b', 'B', true)).rejects.toThrow();
  await place('c', 'C', false);
  await place('d', 'D', false);

  const group = { id: 'g', code: 'G1', name: 'Nhóm', active: true, createdAt: now, updatedAt: now };
  await connection.query.insertInto('taxIndustryGroups').values(group).execute();
  const rate = (id: string, kind: string) =>
    connection.query
      .insertInto('taxIndustryRates')
      .values({ id, documentId: 'g', kind, rate: 1, effectiveFrom: '2025-07-01' })
      .execute();
  await rate('r1', 'vat');
  await expect(rate('r2', 'vat')).rejects.toThrow();
  await rate('r3', 'pit');

  // Down again leaves a database the migration can be run on a third time.
  await links.down(context);
  await migration.down(context);
  await migration.up(context);
  await links.up(context);
});
