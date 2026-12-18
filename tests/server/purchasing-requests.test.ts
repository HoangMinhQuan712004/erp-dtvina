// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, rowOf, send, step } from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  makeReceipt,
  newItem,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';
import {
  draft,
  entryType,
  made,
  makeRequest,
  orderFrom,
  requestValues,
  stockUp,
  viewOf,
} from './purchasing-requests-cases.js';

type TestApp = Parameters<typeof strangerOf>[0];

/** Yêu cầu vật tư, its checks and its chain to orders, receipts and stock entries (dot-3, mục 1). */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

/** The checks of a request, then order, receive, cancel and close. */
async function checksAndChain(app: Application, testApp: TestApp, w: World) {
  const sand = await newItem(w);
  const steel = await newItem(w);
  const service = await create(w.admin, 'item', {
    name: 'Vận chuyển',
    uom: w.uom,
    itemGroup: w.itemGroup,
    itemType: 'service',
  });
  const notBought = await create(w.admin, 'item', {
    name: 'Không mua',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isPurchaseItem: false,
  });
  const refused = async (
    values: Record<string, unknown>,
    rows: Record<string, unknown>[],
    reason: string,
  ) => {
    const reply = await draft(
      w,
      'materialRequest',
      requestValues(w, values),
      rows,
    );
    expect(reply.body.error?.reason).toBe(reason);
  };
  await refused({}, [], 'PURCHASING_MR_NO_ITEMS');
  await refused({}, [{ itemCode: sand, qty: 0 }], 'PURCHASING_MR_QTY');
  await refused(
    { scheduleDate: '2000-01-01' },
    [{ itemCode: sand, qty: 1 }],
    'PURCHASING_MR_SCHEDULE_DATE',
  );
  await refused(
    { setWarehouse: null },
    [{ itemCode: sand, qty: 1 }],
    'PURCHASING_MR_WAREHOUSE',
  );
  await refused(
    {},
    [{ itemCode: notBought, qty: 1 }],
    'PURCHASING_MR_ITEM_PURPOSE',
  );
  await refused(
    { purpose: 'issue' },
    [{ itemCode: service, qty: 1 }],
    'PURCHASING_MR_ITEM_STOCK',
  );
  await refused(
    { purpose: 'transfer', setFromWarehouse: w.warehouse },
    [{ itemCode: sand, qty: 1 }],
    'PURCHASING_MR_SAME_WAREHOUSE',
  );

  const id = await makeRequest(w, [
    { itemCode: sand, qty: 10 },
    { itemCode: steel, qty: 4 },
  ]);
  const header = await rowOf(app, 'materialRequests', id);
  expect(String(header.number)).toMatch(/^YCVT-\d{4}-\d{5}$/u);

  // Not approved: nothing can be made from it.
  const early = await orderFrom(w, id, [{ lineId: 'x', supplier: w.supplier }]);
  expect(early.body.error?.reason).toBe('PURCHASING_MR_NOT_APPROVED');
  await approve(w, 'materialRequest', id);

  let view = await viewOf(w, id);
  expect(view).toMatchObject({ status: 'approved', stage: 'waiting' });
  expect(view.actions.createOrders).toMatchObject({
    shown: true,
    enabled: false,
    reason: 'noSupplier',
  });
  const [first, second] = view.lines;
  const unsupplied = await orderFrom(w, id, [{ lineId: first.id }]);
  expect(unsupplied.body.error?.reason).toBe('PURCHASING_MR_NO_SUPPLIER');

  const chosen = await call(
    w.admin,
    `/purchasing/requests/${id}/suppliers`,
    send({
      lines: [
        { lineId: first.id, supplier: w.supplier },
        { lineId: second.id, supplier: w.supplier },
      ],
    }),
  );
  expect(chosen.status).toBe(200);
  view = await viewOf(w, id);
  expect(view.actions.createOrders).toMatchObject({ enabled: true, count: 1 });

  const ordered = await orderFrom(w, id, [
    { lineId: first.id },
    { lineId: second.id },
  ]);
  expect({ status: ordered.status, error: ordered.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const orders = ordered.body.data as unknown as { id: string }[];
  expect(orders).toHaveLength(1);
  const orderId = orders[0].id;

  // The draft counts as taken, and is not yet "ordered".
  view = await viewOf(w, id);
  expect(
    view.lines.map((line) => [
      line.orderedQty,
      line.draftQty,
      line.remainingQty,
    ]),
  ).toEqual([
    [0, 10, 0],
    [0, 4, 0],
  ]);
  const again = await orderFrom(w, id, [{ lineId: first.id }]);
  expect(again.body.error?.reason).toBe('PURCHASING_MR_NOTHING_LEFT');

  await approve(w, 'purchaseOrder', orderId);
  view = await viewOf(w, id);
  expect(view).toMatchObject({
    stage: 'awaiting',
    progressOrdered: 100,
    progressReceived: 0,
    orderedLines: { done: 2, total: 2 },
  });

  // A second order for the same lines is more than the request asks.
  const extra = await made(
    call(
      w.admin,
      '/documents/purchaseOrder/records',
      send({
        values: {
          supplier: w.supplier,
          transactionDate: today,
          scheduleDate: today,
          setWarehouse: w.warehouse,
        },
        sources: [{ type: 'materialRequest', id }],
        lines: {
          items: [
            {
              values: {
                itemCode: sand,
                qty: 1,
                rate: 1000,
                materialRequest: id,
                materialRequestItem: first.id,
              },
            },
          ],
        },
      }),
    ),
  );
  const over = await step(w.admin, 'purchaseOrder', extra, 'submit');
  expect(over.body.error?.reason).toBe('PURCHASING_PO_OVER_REQUEST');

  // A request with a confirmed order is not cancelled.
  const cancel = await step(w.admin, 'materialRequest', id, 'cancel');
  expect(cancel.body.error?.reason).toBe('PURCHASING_MR_HAS_DOCUMENTS');

  const receipt = await makeReceipt(app, w, orderId, [
    { qty: 10, rate: 1000 },
    { from: 1, qty: 1, rate: 1000 },
  ]);
  await approve(w, 'purchaseReceipt', receipt);
  view = await viewOf(w, id);
  // 10 of 10 and 1 of 4: (1 + 0.25) / 2.
  expect(view.progressReceived).toBe(62.5);
  expect(view.lines.map((line) => line.receivedQty)).toEqual([10, 1]);

  expect(
    (await step(w.admin, 'purchaseReceipt', receipt, 'cancel')).status,
  ).toBe(200);
  expect((await viewOf(w, id)).progressReceived).toBe(0);
  expect((await step(w.admin, 'purchaseOrder', orderId, 'cancel')).status).toBe(
    200,
  );
  view = await viewOf(w, id);
  expect(view).toMatchObject({ stage: 'waiting', progressOrdered: 0 });

  // Closed: no more documents; reopened: again.
  expect(
    (
      await call(
        w.admin,
        `/documents/materialRequest/records/${id}/transitions/close`,
        send({ reason: 'đủ hàng' }),
      )
    ).status,
  ).toBe(200);
  view = await viewOf(w, id);
  expect(view).toMatchObject({ status: 'closed' });
  expect(view.actions.createOrders).toMatchObject({ reason: 'closed' });
  const closed = await orderFrom(w, id, [{ lineId: first.id }]);
  expect(closed.body.error?.reason).toBe('PURCHASING_MR_CLOSED');
}

/** The average of the lines, and the list with its tabs. */
async function averageAndList(app: Application, testApp: TestApp, w: World) {
  const items = [await newItem(w), await newItem(w), await newItem(w)];
  const id = await makeRequest(
    w,
    items.map((itemCode) => ({ itemCode, qty: 10, supplier: w.supplier })),
  );
  await approve(w, 'materialRequest', id);
  const view = await viewOf(w, id);
  const ordered = await orderFrom(w, id, [
    { lineId: view.lines[0].id },
    { lineId: view.lines[1].id, qty: 6.8 },
  ]);
  const orderId = (ordered.body.data as unknown as { id: string }[])[0].id;
  await approve(w, 'purchaseOrder', orderId);
  // (1 + 0.68 + 0) / 3.
  const after = await viewOf(w, id);
  expect(after.progressOrdered).toBe(56);
  expect(after).toMatchObject({
    stage: 'partly',
    orderedLines: { done: 1, total: 3 },
  });

  const list = await call(w.admin, '/purchasing/requests?tab=toOrder');
  expect(list.body.data).toMatchObject({
    total: 1,
    counts: { all: 1, toOrder: 1, waiting: 1, draft: 0 },
  });
  const searched = await call(
    w.admin,
    `/purchasing/requests?search=${encodeURIComponent('không có')}`,
  );
  expect(searched.body.data).toMatchObject({ total: 0 });
  const home = await call(w.admin, '/purchasing/home');
  expect(home.body.data).toMatchObject({
    requests: { count: 1, earliest: today },
  });
}

/** A transfer in one step and in two, and an issue. */
async function transferAndIssue(app: Application, testApp: TestApp, w: World) {
  const other = await create(w.admin, 'warehouse', { name: 'Kho công trình' });
  const item = await newItem(w);
  await stockUp(app, w, item, 100);

  const transfer = async (qty: number, purpose = 'transfer') => {
    const id = await makeRequest(w, [{ itemCode: item, qty }], {
      purpose,
      setWarehouse: purpose === 'transfer' ? other : w.warehouse,
      ...(purpose === 'transfer' ? { setFromWarehouse: w.warehouse } : {}),
    });
    await approve(w, 'materialRequest', id);
    return id;
  };
  const entryFrom = async (id: string) => {
    const reply = await call(
      w.admin,
      `/purchasing/requests/${id}/createEntry`,
      send({}),
    );
    expect({ status: reply.status, error: reply.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    return (reply.body.data as unknown as { id: string }).id;
  };

  const one = await transfer(30);
  const entry = await entryFrom(one);
  await approve(w, 'stockEntry', entry);
  expect(await viewOf(w, one)).toMatchObject({
    stage: 'done',
    progressOrdered: 100,
    progressReceived: 100,
  });
  expect((await step(w.admin, 'stockEntry', entry, 'cancel')).status).toBe(200);
  expect((await viewOf(w, one)).progressOrdered).toBe(0);
  // Its transfer cancelled, it has everything left to do, and still is nothing to order.
  const toOrder = await call(w.admin, '/purchasing/requests?tab=toOrder');
  expect(
    (toOrder.body.data as unknown as { rows: { id: string }[] }).rows.map(
      (row) => row.id,
    ),
  ).not.toContain(one);

  const issue = await transfer(8, 'issue');
  const issued = await entryFrom(issue);
  // More than the request still needs: refused.
  const too = await made(
    call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: {
          stockEntryType: await entryType(app, 'materialIssue'),
          postingDate: today,
        },
        sources: [{ type: 'materialRequest', id: issue }],
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 1,
                sWarehouse: w.warehouse,
                materialRequest: issue,
                materialRequestItem: (await viewOf(w, issue)).lines[0].id,
              },
            },
          ],
        },
      }),
    ),
  );
  await approve(w, 'stockEntry', issued);
  expect(await viewOf(w, issue)).toMatchObject({ stage: 'done' });
  const refused = await step(w.admin, 'stockEntry', too, 'submit');
  expect(refused.body.error?.reason).toBe('PURCHASING_MR_OVER_ISSUE');

  // Two steps: sending adds "ordered", receiving adds "received".
  const two = await transfer(20);
  const transit = await entryType(app, 'materialTransfer', true).catch(
    async () =>
      create(w.admin, 'stockEntryType', {
        name: 'Chuyển kho qua đường',
        purpose: 'materialTransfer',
        addToTransit: true,
      }),
  );
  const road = await create(w.admin, 'warehouse', {
    name: 'Hàng đang đi',
    warehouseType: 'Kho đang đi đường',
  });
  const line = (await viewOf(w, two)).lines[0];
  const sent = await made(
    call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: {
          stockEntryType: transit,
          postingDate: today,
          toWarehouse: other,
        },
        sources: [{ type: 'materialRequest', id: two }],
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 20,
                sWarehouse: w.warehouse,
                tWarehouse: road,
                materialRequest: two,
                materialRequestItem: line.id,
              },
            },
          ],
        },
      }),
    ),
  );
  await approve(w, 'stockEntry', sent);
  expect(await viewOf(w, two)).toMatchObject({
    stage: 'awaiting',
    progressOrdered: 100,
    progressReceived: 0,
    viaTransit: true,
  });
  // Sent in one step, or issued: arriving is no second step.
  expect((await viewOf(w, issue)).viaTransit).toBe(false);
}

/** Without the books, without the item, without stock, and who may. */
async function switchedOffAndRights(
  app: Application,
  testApp: TestApp,
  w: World,
) {
  const item = await newItem(w);
  const id = await makeRequest(w, [
    { itemCode: item, qty: 5, supplier: w.supplier },
  ]);
  await books(app, true, w.admin);
  await approve(w, 'materialRequest', id);
  const view = await viewOf(w, id);
  const ordered = await orderFrom(w, id, [{ lineId: view.lines[0].id }]);
  expect({ status: ordered.status, error: ordered.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const orderId = (ordered.body.data as unknown as { id: string }[])[0].id;
  await approve(w, 'purchaseOrder', orderId);
  expect((await viewOf(w, id)).progressOrdered).toBe(100);
  await books(app, false, w.admin);

  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/purchasing/requests`,
    ),
  );
  expect(anonymous.status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  // A record list answers an empty list, never another person's request.
  const listed = await call(stranger, '/purchasing/requests');
  expect(listed.body.data).toMatchObject({ total: 0, rows: [] });
  const refused = [
    await call(stranger, `/purchasing/requests/${id}`),
    await call(
      stranger,
      `/purchasing/requests/${id}/createOrders`,
      send({ lines: [{ lineId: view.lines[0].id }] }),
    ),
    await call(stranger, `/purchasing/requests/${id}/createEntry`, send({})),
  ];
  expect(refused.map((response) => response.status)).toEqual([404, 404, 404]);

  const toggle = async (disabled: string[]) => {
    const state = (await call(w.admin, '/features/settings')).body
      .data as unknown as { version: number };
    const saved = await call(
      w.admin,
      '/features/settings',
      send({ version: state.version, disabled }, 'PUT'),
    );
    expect({ status: saved.status, error: saved.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  };
  await toggle(['materialRequests']);
  expect((await call(w.admin, '/purchasing/requests')).status).not.toBe(200);
  // The order, the receipt and a plain order go on as before.
  const receipt = await makeReceipt(app, w, orderId, [{ qty: 5, rate: 10 }]);
  await approve(w, 'purchaseReceipt', receipt);
  const home = await call(w.admin, '/purchasing/home');
  expect(home.body.data).toMatchObject({ requests: null });
  await toggle([]);
  expect((await viewOf(w, id)).progressReceived).toBe(100);

  await toggle(['stock']);
  const transfer = await draft(
    w,
    'materialRequest',
    requestValues(w, { purpose: 'issue' }),
    [{ itemCode: item, qty: 1 }],
  );
  expect(transfer.body.error?.reason).toBe('PURCHASING_MR_PURPOSE_STOCK');
  const buying = await draft(w, 'materialRequest', requestValues(w), [
    { itemCode: item, qty: 1 },
  ]);
  expect({ status: buying.status, error: buying.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  await toggle([]);
}

// One installed application for the file: the chart is loaded once.
test('a material request from writing to receiving', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  await averageAndList(app, testApp, w);
  await checksAndChain(app, testApp, w);
  await transferAndIssue(app, testApp, w);
  await switchedOffAndRights(app, testApp, w);
}, 600_000);
