// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, send, type Row } from './accounting-fx-world.js';
import { buildWorld, strangerOf, today } from './purchasing-cases.js';

/**
 * A warehouse keeper (no right to see costs) receives an item that has no cost yet: the confirm is refused naming the
 * item, the draft stays, nothing they are sent carries a cost, and whoever sees costs fills the price and confirms.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const COSTS =
  /"(basicRate|basicAmount|valuationRate|amount|additionalCost|totalIncomingValue|totalAmount|valueDifference)"/u;
const PATH = '/documents/stockEntry/records';

test('a keeper keeps the draft of an unpriced receipt; who sees costs prices and confirms it', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
  });
  const keeper = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `kho${randomUUID().slice(0, 8)}`;
  const types: Record<string, readonly string[]> = {
    stockEntry: ['view', 'create', 'edit', 'submit'],
    stockEntryType: ['view'],
    item: ['view'],
    warehouse: ['view'],
    uom: ['view'],
  };
  await authz.permissionSets.create({
    key,
    grants: Object.entries(types).map(([type, actions]) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: actions.map((action) => ({
        action,
        policy: {
          type: 'composite',
          scopes: action === 'create' ? {} : { records: 'erp.all' },
        },
      })),
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: keeper.userId },
  });

  const made = await call(
    keeper,
    PATH,
    send({
      values: {
        stockEntryType: 'stock-entry-type-receipt',
        postingDate: today,
        toWarehouse: w.warehouse,
      },
      lines: {
        items: [
          { values: { itemCode: item, qty: 5, tWarehouse: w.warehouse } },
        ],
      },
    }),
  );
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  expect(JSON.stringify(made.body.data)).not.toMatch(COSTS);
  const id = made.body.data!.id;
  const submit = `${PATH}/${id}/transitions/submit`;

  const refused = await call(keeper, submit, send({}));
  expect(refused.body.error?.reason).toBe('ACCOUNTING_STOCK_RECEIPT_PRICE');
  // The screen names the item and marks the line from this.
  const metadata = (refused.body.error as { metadata?: Row }).metadata;
  expect(typeof metadata?.item).toBe('string');
  expect(metadata?.location).toMatchObject({ field: 'basicRate', row: 1 });
  expect(JSON.stringify(refused.body)).not.toMatch(/"basicRate"\s*:/u);

  const kept = await call(keeper, `${PATH}/${id}`);
  expect(kept.body.data).toMatchObject({ status: 'draft' });
  expect(JSON.stringify(kept.body.data)).not.toMatch(COSTS);

  const changed = await call(
    w.admin,
    `${PATH}/${id}`,
    send(
      {
        values: {},
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 5,
                tWarehouse: w.warehouse,
                basicRate: 12000,
              },
            },
          ],
        },
      },
      'PATCH',
    ),
  );
  expect([changed.status, changed.body.error]).toEqual([200, undefined]);
  const done = await call(w.admin, submit, send({}));
  expect([done.status, done.body.error]).toEqual([200, undefined]);

  const after = await call(keeper, `${PATH}/${id}`);
  expect(after.body.data).toMatchObject({ status: 'approved' });
  expect(JSON.stringify(after.body.data)).not.toMatch(COSTS);

  // "Sổ kho" names the unit beside the quantity, and still carries no cost to the keeper.
  const book = await call(keeper, `/stock/entries/${id}/ledger`);
  const { rows } = book.body.data as unknown as { rows: Row[] };
  expect(rows).toHaveLength(1);
  expect(typeof rows[0]!.uomName).toBe('string');
  expect(rows[0]).toMatchObject({ batchId: null, expiryDate: null });
  expect(rows[0]).not.toHaveProperty('stockValueDifference');
  expect(rows[0]).not.toHaveProperty('valuationRate');
});
