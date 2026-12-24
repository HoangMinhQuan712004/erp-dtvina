// @vitest-environment node
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  newItem,
  strangerOf,
} from './purchasing-cases.js';

/** The overview of Mua hàng: a step counts exactly what its list shows, and nothing for who may not see it. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Condition {
  field: string;
  op: string;
  value: unknown;
}
interface Board {
  open: string;
  total: number;
  steps: { key: string; count: number; filter: Condition[] }[];
  rows: {
    step: string;
    qty: number | null;
    action: { key: string; to: string } | null;
  }[];
}

const TYPES: Record<string, string> = {
  requests: 'materialRequest',
  orders: 'purchaseOrder',
  receipts: 'purchaseReceipt',
  invoices: 'purchaseInvoice',
  pay: 'purchaseInvoice',
  prepaid: 'purchaseOrder',
  rejects: 'purchaseReceipt',
};

test('counts equal the lists, and a stranger sees nothing', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  const order = await makeOrder(w, [{ itemCode: item, qty: 5, rate: 1000 }]);
  await approve(w, 'purchaseOrder', order);

  const reply = await call(w.admin, '/purchasing/home/board?step=orders');
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  const board = reply.body.data as unknown as Board;
  expect(board.open).toBe('orders');
  expect(board.rows.map((row) => [row.step, row.qty])).toEqual([['orders', 5]]);
  expect(board.rows[0]!.action?.to).toBe(
    `/purchasing/purchase-receipts/new?order=${order}`,
  );
  const listed = board.steps.filter((step) => TYPES[step.key]);
  expect(listed.map((step) => step.key)).toEqual(Object.keys(TYPES));
  for (const step of listed) {
    const list = await call(
      w.admin,
      `/documents/${TYPES[step.key]}/records?${new URLSearchParams({ filter: JSON.stringify(step.filter), count: 'true' }).toString()}`,
    );
    expect(list.status, `${step.key} ${JSON.stringify(list.body)}`).toBe(200);
    expect(JSON.stringify(list.body), step.key).toContain(
      `"total":${step.count}`,
    );
  }

  // Who may only look at orders: that step alone, and no button on its rows.
  const looker = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'xemdonmua',
    grants: [
      {
        resource: {
          type: 'composite',
          id: registry.get('purchaseOrder')!.compositeId,
        },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.all' } },
          },
        ],
      },
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: 'xemdonmua',
    subject: { type: 'user', id: looker.userId },
  });
  const seen = (await call(looker, '/purchasing/home/board?step=orders')).body
    .data as unknown as Board;
  expect(
    seen.steps.map((step) => step.key).filter((key) => TYPES[key]),
  ).toEqual(['orders']);
  expect(seen.rows.length).toBeGreaterThan(0);
  expect(seen.rows.map((row) => row.action)).toEqual(seen.rows.map(() => null));

  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/purchasing/home/board')).status).toBe(403);
  expect((await call(w.admin, '/purchasing/home/board?step=x')).status).toBe(
    400,
  );
});
