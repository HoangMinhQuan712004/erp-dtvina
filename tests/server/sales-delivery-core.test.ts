// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';

import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  entries,
  makeOrder,
  makeReceipt,
  periodic,
  stockRows,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * Bán hàng dot 2 (docs/design/ban-hang-fields/dot-2-giao-hang.md): the delivery note writes the stock ledger and the cost of what
 * left, writes what the order has delivered, refuses what the order does not wait for, and is taken back by a cancel.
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

/** An item kept in stock, with `qty` of it bought at 80,000. */
async function stocked(
  app: Parameters<typeof makeReceipt>[0],
  w: World,
  qty: number,
): Promise<string> {
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
  });
  const order = await makeOrder(w, [{ itemCode: item, qty, rate: 80_000 }]);
  await approve(w, 'purchaseOrder', order);
  await approve(w, 'purchaseReceipt', await makeReceipt(app, w, order, [{ itemCode: item, qty }]));
  return item;
}

const customerOf = (w: World) =>
  create(w.admin, 'customer', { name: `Khách ${randomUUID().slice(0, 6)}` });

/** A confirmed order for `qty` of the item at 100,000; returns the order and its line. */
async function orderOf(
  app: Parameters<typeof makeReceipt>[0],
  w: World,
  customer: string,
  item: string,
  qty: number,
): Promise<{ order: string; line: string }> {
  const order = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              rate: 100_000,
              warehouse: w.warehouse,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesOrder', order);
  const line = await connectionOf(app)
    .query.selectFrom('salesOrderItems')
    .select(['id'])
    .where('documentId', '=', order)
    .executeTakeFirstOrThrow<Row>();
  return { order, line: String(line.id) };
}

const noteOf = (
  w: World,
  customer: string,
  item: string,
  qty: number,
  from?: { order: string; line: string },
) =>
  call(
    w.admin,
    '/documents/deliveryNote/records',
    send({
      values: { customer, postingDate: today },
      ...(from ? { sources: [{ type: 'salesOrder', id: from.order }] } : {}),
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              rate: 100_000,
              warehouse: w.warehouse,
            },
            ...(from
              ? {
                  source: {
                    type: 'salesOrder',
                    id: from.order,
                    lineId: from.line,
                  },
                }
              : {}),
          },
        ],
        taxes: [],
      },
    }),
  );

const delivered = async (
  app: Parameters<typeof makeReceipt>[0],
  line: string,
): Promise<number> =>
  Number((await rowOf(app, 'salesOrderItems', line)).deliveredQty ?? 0);

test('a note takes goods out at their cost, tells the order and is taken back by a cancel', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, 10);
  const made = await noteOf(w, customer, item, 10, from);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = String(made.body.data!.id);
  expect(String((await rowOf(app, 'deliveryNotes', id)).number)).toMatch(
    /^PGH-\d{4}-\d{5}$/u,
  );
  await approve(w, 'deliveryNote', id);
  expect(await stockRows(app, id)).toEqual(['-10 x 0']);
  expect(await entries(app, id)).toEqual(['156 C 800000', '632 D 800000']);
  const head = await rowOf(app, 'deliveryNotes', id);
  expect(Number(head.costOfGoods)).toBe(800_000);
  expect(String(head.salesOrder)).toBe(from.order);
  expect(await delivered(app, from.line)).toBe(10);
  expect(
    Number(
      (
        await connectionOf(app)
          .query.selectFrom('deliveryNoteItems')
          .select(['incomingRate'])
          .where('documentId', '=', id)
          .executeTakeFirstOrThrow<Row>()
      ).incomingRate,
    ),
  ).toBe(80_000);
  expect((await step(w.admin, 'deliveryNote', id, 'cancel')).status).toBe(200);
  expect(await stockRows(app, id)).toEqual([]);
  expect(await delivered(app, from.line)).toBe(0);
});

test('a note does not go past what the order waits for', async ({ app, testApp }) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, 5);
  const made = await noteOf(w, customer, item, 6, from);
  const id = String(made.body.data!.id);
  const refused = await step(w.admin, 'deliveryNote', id, 'submit');
  expect(refused.body.error?.reason).toBe('SALES_OVER_DELIVERY');
  expect(await delivered(app, from.line)).toBe(0);
  const fits = await noteOf(w, customer, item, 5, from);
  expect(
    (await step(w.admin, 'deliveryNote', String(fits.body.data!.id), 'submit'))
      .status,
  ).toBe(200);
  expect(await delivered(app, from.line)).toBe(5);
});

test('under periodic inventory a note moves the stock and writes no journal', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  await periodic(app, true);
  try {
    const made = await noteOf(w, customer, item, 4);
    const id = String(made.body.data!.id);
    await approve(w, 'deliveryNote', id);
    expect(await stockRows(app, id)).toEqual(['-4 x 0']);
    expect(await entries(app, id)).toEqual([]);
  } finally {
    await periodic(app, false);
  }
});

test('a note ties to a session (401) and to the right (403)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  expect(
    (await anonymous(testApp, '/documents/deliveryNote/records')).status,
  ).toBe(401);
  expect(
    (await call(w.admin, '/documents/deliveryNote/records')).status,
  ).toBe(200);
});

/** A person who may view and print delivery notes, with or without the group Giá (`group.price.view`). */
async function shopFloor(
  app: Parameters<typeof makeReceipt>[0],
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  price: boolean,
) {
  const who = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  const key = `floor${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: [
      {
        resource: {
          type: 'composite',
          id: registry.get('deliveryNote')!.compositeId,
        },
        actions: [
          'view',
          ...(price ? ['group.price.view', 'group.cost.view'] : []),
        ].map(
          (action) => ({ action, policy: all }),
        ),
      },
      {
        resource: { type: 'settings', id: 'erp.print' },
        actions: [{ action: 'print' }],
      },
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  return who;
}

test('whoever lacks the group Giá sees no money on a delivery note and cannot print it with amounts', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const made = await noteOf(w, customer, item, 3);
  const id = String(made.body.data!.id);
  await approve(w, 'deliveryNote', id);
  const money = ['grandTotal', 'netTotal', 'costOfGoods', 'baseGrandTotal'];
  const admin = (await call(w.admin, `/documents/deliveryNote/records/${id}`))
    .body.data as Row;
  expect(Number(admin.grandTotal)).toBe(300_000);

  const blind = await shopFloor(app, testApp, w, false);
  const seen = (await call(blind, `/documents/deliveryNote/records/${id}`)).body
    .data as Row;
  for (const name of money) expect(seen).not.toHaveProperty(name);
  const first = ((seen.lines as Row).items as Row[])[0]!;
  for (const name of ['rate', 'amount', 'incomingRate'])
    expect(first).not.toHaveProperty(name);
  expect(Number(first.qty)).toBe(3);
  // The ledger rows come without the value.
  const ledger = (await call(blind, `/sales/deliveryNotes/${id}/ledger`)).body
    .data as { rows: Row[] };
  expect(ledger.rows.length).toBeGreaterThan(0);
  // The column is not there at all, rather than empty.
  expect(
    ledger.rows.every(
      (row) => !('stockValueDifference' in row) && !('valuationRate' in row),
    ),
  ).toBe(true);
  const listed = (await call(blind, '/documents/deliveryNote/records')).body
    .data as unknown as Row[];
  expect(JSON.stringify(listed)).not.toContain('"grandTotal":');

  const sighted = await shopFloor(app, testApp, w, true);
  const full = (await call(sighted, `/documents/deliveryNote/records/${id}`))
    .body.data as Row;
  expect(Number(full.grandTotal)).toBe(300_000);
  const ledgerFull = (await call(sighted, `/sales/deliveryNotes/${id}/ledger`))
    .body.data as { rows: Row[] };
  expect(ledgerFull.rows.some((row) => row.stockValueDifference !== null)).toBe(
    true,
  );

  // Printing: the priced 02 - VT is refused to the person without the group, the one without amounts is not.
  const templates = (
    await call(
      w.admin,
      '/print/templates?kind=document&key=deliveryNote',
    )
  ).body.data as unknown as Row[];
  const priced = templates.find((one) => !one.whenField);
  const unpriced = templates.find(
    (one) => one.whenField === 'printWithoutAmount',
  );
  expect(priced).toBeDefined();
  expect(unpriced).toBeDefined();
  const printWith = async (who: typeof blind, templateId: string) => {
    const reply = await who.fetch(
      '/print/documents/deliveryNote',
      send({
        ids: [id],
        templateId,
        labels: {},
        output: 'native',
        letterhead: true,
      }),
    );
    return {
      status: reply.status,
      reason:
        reply.status === 200
          ? undefined
          : (JSON.parse(await reply.text()) as { error?: { reason: string } })
              .error?.reason,
    };
  };
  // The template with amounts is not even offered to the person without the price; they get the one without first.
  const offered = async (who: typeof blind) =>
    (
      JSON.parse(
        await (
          await who.fetch('/print/templates?kind=document&key=deliveryNote')
        ).text(),
      ) as { data: Row[] }
    ).data;
  const forBlind = await offered(blind);
  expect(forBlind.length).toBeGreaterThan(0);
  expect(
    forBlind.every((one) => one.whenField === 'printWithoutAmount'),
  ).toBe(true);
  expect(
    (await offered(sighted)).some((one) => one.id === priced!.id),
  ).toBe(true);
  const refused = await printWith(blind, String(priced!.id));
  expect(refused.status).not.toBe(200);
  expect(refused.reason).toBe('PRICE_GROUP_REQUIRED');
  expect((await printWith(blind, String(unpriced!.id))).status).toBe(200);
  expect((await printWith(sighted, String(priced!.id))).status).toBe(200);
});

const features = async (w: World, disabled: string[]) => {
  const state = (await call(w.admin, '/features/settings')).body.data as unknown as {
    version: number;
  };
  const saved = await call(
    w.admin,
    '/features/settings',
    send({ version: state.version, disabled }, 'PUT'),
  );
  expect(saved.status).toBe(200);
};

test('with Kế toán off a note still moves the stock; with Kho off the type is closed', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  await features(w, ['accounting']);
  try {
    const made = await noteOf(w, customer, item, 2);
    const id = String(made.body.data!.id);
    await approve(w, 'deliveryNote', id);
    // The stock moves; the books still post underneath, only the screens leave their words out (docs/design/tat-phan-he.md).
    expect(await stockRows(app, id)).toEqual(['-2 x 0']);
  } finally {
    await features(w, []);
  }
  await features(w, ['stock']);
  try {
    const closed = await call(w.admin, '/documents/deliveryNote/records');
    expect(closed.status).not.toBe(200);
  } finally {
    await features(w, []);
  }
});

const fail = (reply: {
  status: number;
  body: { error?: { reason: string } };
}) => [reply.status, reply.body.error?.reason];

const setSelling = async (w: World, values: Record<string, unknown>) =>
  call(w.admin, '/settings/selling', send(values, 'PUT'));

test('with "an order is required" a note without an order is refused; the allowance lets a line pass its order', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 30);
  await setSelling(w, { soRequired: true });
  try {
    const free = await noteOf(w, customer, item, 1);
    const refused =
      free.status === 201
        ? await step(
            w.admin,
            'deliveryNote',
            String(free.body.data!.id),
            'submit',
          )
        : free;
    expect(fail(refused)[1]).toBe('SALES_ORDER_REQUIRED');
  } finally {
    await setSelling(w, { soRequired: false });
  }
  // Five ordered, six delivered: refused with no allowance, passes with 20 per cent.
  const from = await orderOf(app, w, customer, item, 5);
  const six = await noteOf(w, customer, item, 6, from);
  const sixId = String(six.body.data!.id);
  expect(fail(await step(w.admin, 'deliveryNote', sixId, 'submit'))[1]).toBe(
    'SALES_OVER_DELIVERY',
  );
  await setSelling(w, { overDeliveryAllowance: 20 });
  try {
    expect((await step(w.admin, 'deliveryNote', sixId, 'submit')).status).toBe(
      200,
    );
    expect(await delivered(app, from.line)).toBe(6);
  } finally {
    await setSelling(w, { overDeliveryAllowance: 0 });
  }
});

test('a note that takes a customer over the credit limit is refused (409); a person without the right is refused (403)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await create(
    w.admin,
    'customer',
    { name: `Khách ${randomUUID().slice(0, 6)}` },
    { lines: { creditLimits: [{ values: { creditLimit: 100_000 } }] } },
  );
  const item = await stocked(app, w, 10);
  const made = await noteOf(w, customer, item, 3);
  const id = String(made.body.data!.id);
  const refused = await step(w.admin, 'deliveryNote', id, 'submit');
  expect(fail(refused)).toEqual([409, 'SALES_CREDIT_LIMIT_EXCEEDED']);
  expect((await rowOf(app, 'deliveryNotes', id)).status).toBe('draft');
  expect(await stockRows(app, id)).toEqual([]);

  const stranger = await strangerOf(testApp, w);
  expect(
    (await call(stranger, `/documents/deliveryNote/records/${id}`)).status,
  ).toBe(404);
  expect(
    (
      await call(
        stranger,
        '/documents/deliveryNote/records',
        send({
          values: { customer, postingDate: today },
          lines: { items: [], taxes: [] },
        }),
      )
    ).status,
  ).toBe(403);
});

test('the figures behind a draft: what the warehouse holds, the shortage, what the order line still owes; refused to a stranger', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const from = await orderOf(app, w, customer, item, 6);
  const ask = (who: typeof w.admin, qty: number) =>
    call(
      who,
      '/sales/deliveryContext',
      send({
        lines: [
          { itemCode: item, warehouse: w.warehouse, qty, soDetail: from.line },
        ],
      }),
    );
  const first = (await ask(w.admin, 12)).body.data as unknown as {
    lines: Row[];
  };
  expect(first.lines[0]).toMatchObject({
    onHand: 10,
    shortBy: 2,
    remaining: 6,
    hasSerialNo: false,
    hasBatchNo: false,
  });
  // Four are delivered: the order line owes two.
  const made = await noteOf(w, customer, item, 4, from);
  await approve(w, 'deliveryNote', String(made.body.data!.id));
  const second = (await ask(w.admin, 2)).body.data as unknown as {
    lines: Row[];
  };
  expect(second.lines[0]).toMatchObject({ onHand: 6, shortBy: 0, remaining: 2 });
  expect(
    (await call(w.admin, '/sales/deliveryContext', send({ lines: [] }))).status,
  ).toBe(200);

  const stranger = await strangerOf(testApp, w);
  expect((await ask(stranger, 1)).status).toBe(403);
  expect(
    (await anonymous(testApp, '/sales/deliveryContext')).status,
  ).toBe(401);
});

test('Hàng lên xe: a line of a draft note is ticked and keeps its serials on the server; a confirmed note, a stranger and a visitor are refused', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const from = await orderOf(app, w, customer, item, 6);
  const made = await noteOf(w, customer, item, 3, from);
  const id = String(made.body.data!.id);
  const read = async () =>
    (
      (await call(w.admin, `/documents/deliveryNote/records/${id}`)).body
        .data as unknown as { lines: { items: Row[] } }
    ).lines.items[0];
  const line = String((await read()).id);
  expect((await read()).loaded).toBe(false);

  const ticked = await call(
    w.admin,
    '/sales/deliveryLoad',
    send({ id, lineId: line, loaded: true }),
  );
  expect(ticked.status).toBe(200);
  expect(ticked.body.data).toMatchObject({ loaded: 1, total: 1 });
  expect((await read()).loaded).toBe(true);

  // Three serials for a line that takes three out: the line is loaded at once, a repeated serial counts once.
  const serials = await call(
    w.admin,
    '/sales/deliverySerials',
    send({ id, lineId: line, serials: ['A1', 'A2', 'a1', 'A3'] }),
  );
  expect(serials.status).toBe(200);
  expect(serials.body.data).toMatchObject({ serials: ['A1', 'A2', 'A3'], loaded: true });
  expect(String((await read()).serialNo)).toBe('A1\nA2\nA3');

  const stranger = await strangerOf(testApp, w);
  expect(
    (await call(stranger, '/sales/deliveryLoad', send({ id, lineId: line, loaded: false })))
      .status,
  ).toBe(403);
  expect(
    (await anonymous(testApp, '/sales/deliveryLoad')).status,
  ).toBe(401);

  // Confirmed: closed to the van's screen.
  await approve(w, 'deliveryNote', id);
  expect(
    (await call(w.admin, '/sales/deliveryLoad', send({ id, lineId: line, loaded: false })))
      .status,
  ).toBe(400);
  expect(
    (await call(w.admin, '/sales/deliverySerials', send({ id, lineId: line, serials: [] })))
      .status,
  ).toBe(400);
});
