// @vitest-environment node
import { databaseManagerToken } from '@nocobase/db';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { create } from './accounting-fx-world.js';
import { approve, buildWorld, today } from './purchasing-cases.js';

/**
 * A project of short forms has no "set the day and time" box (features/manifest.ts): the day a person chose on a delivery
 * note must still be the day it is confirmed with (chủ dự án 2026-12-22).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const day = (offset: number): string =>
  new Date(Date.parse(today) + offset * 86_400_000).toISOString().slice(0, 10);

test('a delivery day chosen other than today stays when the note is confirmed', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const query = app.container.resolve(databaseManagerToken).connection().query;
  const values = {
    disabled: JSON.stringify(['fullEntry']),
    enabled: '[]',
    version: Date.now() % 1_000_000_000,
    updatedAt: new Date(),
  };
  const held = await query
    .selectFrom('featureToggles')
    .select(['id'])
    .where('id', '=', 'main')
    .execute();
  if (held.length)
    await query
      .updateTable('featureToggles')
      .set(values)
      .where('id', '=', 'main')
      .execute();
  else
    await query
      .insertInto('featureToggles')
      .values({ id: 'main', ...values })
      .execute();
  const item = await create(w.admin, 'item', {
    name: 'Phí lắp đặt',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const customer = await create(w.admin, 'customer', { name: 'Khách ngày cũ' });
  const note = await create(
    w.admin,
    'deliveryNote',
    { customer, postingDate: day(-2), setWarehouse: w.warehouse },
    { lines: { items: [{ values: { itemCode: item, qty: 1, rate: 1000 } }] } },
  );
  await approve(w, 'deliveryNote', note);
  const stored = await query
    .selectFrom('deliveryNotes')
    .select(['postingDate'])
    .where('id', '=', note)
    .execute<{ postingDate: unknown }>();
  expect(String(stored[0]?.postingDate).slice(0, 10)).toBe(day(-2));
});
