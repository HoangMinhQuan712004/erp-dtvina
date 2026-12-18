// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, send, type Row } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  newItem,
  today,
  type World,
} from './purchasing-cases.js';
import {
  draft,
  made,
  makeRequest,
  viewOf,
} from './purchasing-requests-cases.js';

/** "Lấy từ yêu cầu vật tư" on a saved draft order: saving links the chain, taking the lines out unlinks it. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const save = (w: World, id: string, rows: Row[]) =>
  call(
    w.admin,
    `/documents/purchaseOrder/records/${id}`,
    send({ lines: { items: rows.map((values) => ({ values })) } }, 'PATCH'),
  );

test('a saved draft order takes a request and lets it go', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const sand = await newItem(w);
  const steel = await newItem(w);
  const request = await makeRequest(w, [{ itemCode: sand, qty: 10 }]);
  await approve(w, 'materialRequest', request);
  const line = (await viewOf(w, request)).lines[0];
  const own = { itemCode: steel, qty: 1, rate: 100, warehouse: w.warehouse };
  const taken = {
    itemCode: sand,
    qty: 10,
    rate: 50,
    warehouse: w.warehouse,
    materialRequest: request,
    materialRequestItem: line.id,
  };
  const order = await made(
    draft(
      w,
      'purchaseOrder',
      {
        supplier: w.supplier,
        transactionDate: today,
        scheduleDate: today,
      },
      [own],
    ),
  );
  const links = async () =>
    (
      (await connectionOf(app)
        .query.selectFrom('docLinks')
        .select(['sourceKey'])
        .where('targetKey', '=', `purchaseOrder:${order}`)
        .execute<Row>()) as Row[]
    ).map((row) => String(row.sourceKey));
  expect(await links()).toEqual([]);

  const added = await save(w, order, [own, taken]);
  expect({ status: added.status, error: added.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(await links()).toEqual([`materialRequest:${request}`]);
  // Saved again: still one link.
  await save(w, order, [own, taken]);
  expect(await links()).toEqual([`materialRequest:${request}`]);
  // A draft orders nothing yet, and the request names it as waiting.
  expect((await viewOf(w, request)).lines[0]).toMatchObject({
    orderedQty: 0,
    draftQty: 10,
  });

  await save(w, order, [own]);
  expect(await links()).toEqual([]);

  await save(w, order, [own, taken]);
  await approve(w, 'purchaseOrder', order);
  expect((await viewOf(w, request)).progressOrdered).toBe(100);

  // A request that is not approved cannot be taken by saving either.
  const open = await makeRequest(w, [{ itemCode: sand, qty: 2 }]);
  const openLine = (await viewOf(w, open)).lines[0];
  const second = await made(
    draft(
      w,
      'purchaseOrder',
      {
        supplier: w.supplier,
        transactionDate: today,
        scheduleDate: today,
      },
      [own],
    ),
  );
  const refused = await save(w, second, [
    own,
    { ...taken, materialRequest: open, materialRequestItem: openLine.id },
  ]);
  expect(refused.body.error?.reason).toBe('PURCHASING_MR_LINK');
}, 600_000);
