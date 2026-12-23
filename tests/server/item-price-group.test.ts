// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, send } from './accounting-fx-world.js';
import { buildWorld, strangerOf, type World } from './purchasing-cases.js';

/**
 * Owner 2026-12-21: a worker sees no money in Sản xuất. The price an item is sold at (`standardPrice`) and the rate it is valued
 * at (`valuationRate`) are in the group `price` of the item, so a role without it neither reads nor writes them, and the stock
 * panels (item, layers, warehouse) carry no value or rate for it.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

async function person(
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  actions: readonly string[],
) {
  const who = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `itm${randomUUID().slice(0, 8)}`;
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  await authz.permissionSets.create({
    key,
    grants: ['item', 'warehouse', 'uom'].map((type) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: (type === 'item' ? actions : ['view']).map((action) => ({
        action,
        policy: all,
      })),
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  return who;
}

test('the item group "Giá và chi phí": a person without it sees no item price or stock value, cannot write it, and the admin still sees it', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const item = await create(w.admin, 'item', {
    name: `Hang ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    standardPrice: '125000',
    valuationRate: '90000',
  });
  const worker = await person(app, testApp, w, ['view', 'update']);
  const holder = await person(app, testApp, w, [
    'view',
    'update',
    'group.price.edit',
    'group.cost.edit',
  ]);
  const seller = await person(app, testApp, w, [
    'view',
    'update',
    'group.price.edit',
  ]);

  // The record: the admin and a holder read both; the worker has neither key.
  for (const who of [w.admin, holder]) {
    const seen = (await call(who, `/documents/item/records/${item}`)).body
      .data as unknown as Record<string, unknown>;
    // The values may be stored empty (the item's price is kept for a sales item only): what matters is that the keys are there.
    expect('standardPrice' in seen).toBe(true);
    expect('valuationRate' in seen).toBe(true);
  }
  // The selling price alone: the standard price, not the valuation rate, and no stock value in the panel.
  const sold = (await call(seller, `/documents/item/records/${item}`)).body
    .data as unknown as Record<string, unknown>;
  expect('standardPrice' in sold).toBe(true);
  expect('valuationRate' in sold).toBe(false);
  expect(
    (
      (await call(seller, `/stock/items/${item}/panel`)).body.data as unknown as {
        priced?: boolean;
      }
    ).priced,
  ).toBe(false);
  const seen = await call(worker, `/documents/item/records/${item}`);
  expect(seen.status).toBe(200);
  const record = seen.body.data as unknown as Record<string, unknown>;
  expect('standardPrice' in record).toBe(false);
  expect('valuationRate' in record).toBe(false);

  // The list and the description.
  const list = (await call(worker, '/documents/item/records?limit=50')).body
    .data as unknown as { items: Record<string, unknown>[] };
  for (const row of list.items) {
    expect('standardPrice' in row).toBe(false);
    expect('valuationRate' in row).toBe(false);
  }
  const description = (await call(worker, '/documents/item')).body
    .data as unknown as { fields: { name: string }[] };
  expect(
    description.fields.some((f) =>
      ['standardPrice', 'valuationRate'].includes(f.name),
    ),
  ).toBe(false);

  // Writing it: refused with GROUP_NOT_EDITABLE; the name is still writable.
  const denied = await call(
    worker,
    `/documents/item/records/${item}`,
    send({ values: { standardPrice: 1 } }, 'PATCH'),
  );
  expect(denied.status).toBe(403);
  expect(denied.body.error?.reason).toBe('GROUP_NOT_EDITABLE');
  const ok = await call(
    worker,
    `/documents/item/records/${item}`,
    send({ values: { note: 'ghi chu' } }, 'PATCH'),
  );
  expect(ok.status).toBe(200);

  // A filter or a sort by the hidden field answers like a field that does not exist for them.
  const sorted = await call(
    worker,
    '/documents/item/records?limit=3&sort=-valuationRate',
  );
  expect(sorted.status).toBe(400);

  // The stock panel: no money for the worker, money for the admin.
  const panel = (await call(worker, `/stock/items/${item}/panel`)).body
    .data as unknown as Record<string, unknown>;
  expect(panel.priced).toBe(false);
  expect(panel.valuationRate).toBeNull();
  expect(panel.totalValue).toBe(0);
  expect(panel.factors).toEqual([]);
  for (const row of panel.balances as { value: number; rate: number }[]) {
    expect(row.value).toBe(0);
    expect(row.rate).toBe(0);
  }
  const mine = (await call(w.admin, `/stock/items/${item}/panel`)).body
    .data as unknown as Record<string, unknown>;
  expect(mine.priced).toBeUndefined();
  expect('valuationRate' in mine).toBe(true);
  expect(mine.valuationRate).not.toBeUndefined();
  const theirs = (await call(holder, `/stock/items/${item}/panel`)).body
    .data as unknown as Record<string, unknown>;
  expect(theirs.priced).toBeUndefined();
});
