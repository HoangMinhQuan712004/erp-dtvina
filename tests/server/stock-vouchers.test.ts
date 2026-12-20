// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  glOf,
  rowOf,
  send,
  step,
  type Row,
  type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * The stock vouchers (K2s) on a TT99 chart: the entry (receipt, issue, transfer in one and two steps), the count and the opening stock;
 * the ledger rows and the entries they make, the cancellation, the refusals and the routes of the figures.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

interface World {
  admin: Session;
  uom: string;
  itemGroup: string;
  warehouse: string;
  other: string;
  transit: string;
}

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
let built: Promise<World> | undefined;
const mark = randomUUID().slice(0, 6);

function world(testApp: Parameters<typeof signIn>[0]): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'vn_tt99_2025' }))).status,
    ).toBe(200);
    const year = Number(today.slice(0, 4));
    await create(admin, 'fiscalYear', {
      name: String(year),
      yearStartDate: `${year}-01-01`,
      yearEndDate: `${year}-12-31`,
    });
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
    const warehouse = await create(admin, 'warehouse', { name: `Kho A ${mark}` });
    const other = await create(admin, 'warehouse', { name: `Kho B ${mark}` });
    const transit = await create(admin, 'warehouse', {
      name: `Đang đi đường ${mark}`,
      warehouseType: 'Kho đang đi đường',
    });
    return { admin, uom, itemGroup, warehouse, other, transit };
  })();
  return built;
}

const newItem = (w: World, method = 'Moving Average') =>
  create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: method,
  });

async function accountId(app: Application, number: string): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts').where({ account_number: number, is_group: false }).first('id');
  if (!row) throw new Error(`No account ${number}`);
  return String(row.id);
}

/** The entries of a voucher as `number D amount` / `number C amount`, in the order written. */
async function entries(app: Application, id: string): Promise<string[]> {
  const knex = await connectionOf(app).client<Knex>();
  const out: string[] = [];
  for (const row of (await glOf(app, id)) as Row[]) {
    if (row.isCancelled === true || row.isCancelled === 1) continue;
    const account = await knex('accounts').where({ id: String(row.account) }).first('account_number');
    const debit = Number(row.debit ?? 0);
    const credit = Number(row.credit ?? 0);
    out.push(`${String(account?.account_number)} ${debit ? `D ${debit}` : `C ${credit}`}`);
  }
  return out.sort();
}

async function ledger(app: Application, id: string, live = true): Promise<Row[]> {
  const knex = await connectionOf(app).client<Knex>();
  const query = knex('stock_ledger_entries').where({ voucher_no: id }).orderBy('seq');
  if (live) query.where('is_cancelled', false);
  return (await query) as Row[];
}

interface EntryLine {
  itemCode: string;
  qty: number;
  sWarehouse?: string;
  tWarehouse?: string;
  basicRate?: number;
  expenseAccount?: string;
}

function entry(
  w: World,
  type: 'receipt' | 'issue' | 'transfer' | 'transit',
  items: EntryLine[],
  extra: Row = {},
  costs: Row[] = [],
) {
  return call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: { stockEntryType: `stock-entry-type-${type}`, postingDate: today, ...extra },
      lines: {
        items: items.map((values) => ({ values })),
        ...(costs.length ? { additionalCosts: costs.map((values) => ({ values })) } : {}),
      },
    }),
  );
}

async function approved(w: World, ...args: Parameters<typeof entry> extends [unknown, ...infer R] ? R : never) {
  const made = await entry(w, ...args);
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  const done = await step(w.admin, 'stockEntry', id, 'submit');
  expect(done.status).toBe(200);
  return id;
}

test('a receipt: the ledger takes the cost, the entries debit the stock and credit the account of the row, the number is PNK', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  const id = await approved(w, 'receipt', [
    { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 100, expenseAccount: counter },
  ]);
  const header = await rowOf(app, 'stockEntries', id);
  expect(String(header.number)).toMatch(/^PNK-\d{4}-\d{5}$/u);
  expect(header.purpose).toBe('materialReceipt');
  expect(Number(header.totalAmount)).toBe(1000);
  const rows = await ledger(app, id);
  expect(rows).toHaveLength(1);
  expect(Number(rows[0].actual_qty)).toBe(10);
  expect(Number(rows[0].stock_value_difference)).toBe(1000);
  expect(await entries(app, id)).toEqual(['156 D 1000', '3388 C 1000']);
});

test('a receipt with additional costs: each cost has its own account and the rate carries it', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  const costAccount = await accountId(app, '3381');
  const id = await approved(
    w,
    'receipt',
    [{ itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 100, expenseAccount: counter }],
    {},
    [{ description: 'Vận chuyển', amount: 100, expenseAccount: costAccount }],
  );
  const rows = await ledger(app, id);
  expect(Number(rows[0].stock_value_difference)).toBe(1100);
  expect(Number(rows[0].valuation_rate)).toBe(110);
  expect(await entries(app, id)).toEqual(['156 D 1100', '3381 C 100', '3388 C 1000']);
});

test('an issue is valued by the method, faces the adjustment account by default, and cancelling reverses ledger and entries', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  await approved(w, 'receipt', [
    { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 50, expenseAccount: counter },
  ]);
  const id = await approved(w, 'issue', [{ itemCode: item, qty: 4, sWarehouse: w.warehouse }]);
  const rows = await ledger(app, id);
  expect(Number(rows[0].actual_qty)).toBe(-4);
  expect(Number(rows[0].stock_value_difference)).toBe(-200);
  expect(String((await rowOf(app, 'stockEntries', id)).number)).toMatch(/^PXK-/u);
  expect(await entries(app, id)).toEqual(['156 C 200', '632 D 200']);
  const cancelled = await step(w.admin, 'stockEntry', id, 'cancel');
  expect(cancelled.status).toBe(200);
  expect(await ledger(app, id)).toHaveLength(0);
  expect(await entries(app, id)).toEqual([]);
  const knex = await connectionOf(app).client<Knex>();
  const bin = await knex('stock_bins').where({ item_code: item, warehouse: w.warehouse }).first();
  expect(Number(bin.actual_qty)).toBe(10);
});

test('stock cannot go negative: the approval is refused and nothing is written', async ({ app, testApp }) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  await approved(w, 'receipt', [
    { itemCode: item, qty: 3, tWarehouse: w.warehouse, basicRate: 10, expenseAccount: counter },
  ]);
  const made = await entry(w, 'issue', [{ itemCode: item, qty: 5, sWarehouse: w.warehouse }]);
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  const refused = await step(w.admin, 'stockEntry', id, 'submit');
  expect(refused.status).toBeGreaterThanOrEqual(400);
  expect(refused.body.error?.reason).toBe('ACCOUNTING_STOCK_NEGATIVE');
  expect(await ledger(app, id, false)).toHaveLength(0);
  expect((await rowOf(app, 'stockEntries', id)).status).toBe('draft');
});

test('a transfer in one step moves the stock at one cost and, inside one stock account, makes no entries', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  await approved(w, 'receipt', [
    { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 30, expenseAccount: counter },
  ]);
  const id = await approved(w, 'transfer', [
    { itemCode: item, qty: 6, sWarehouse: w.warehouse, tWarehouse: w.other },
  ]);
  expect(String((await rowOf(app, 'stockEntries', id)).number)).toMatch(/^PCK-/u);
  // `seq` counts within a pair, so the two legs are told apart by their sign.
  const rows = (await ledger(app, id)).sort((a, b) => Number(a.actual_qty) - Number(b.actual_qty));
  expect(rows.map((row) => Number(row.actual_qty))).toEqual([-6, 6]);
  expect(rows.map((row) => Number(row.stock_value_difference))).toEqual([-180, 180]);
  expect(await entries(app, id)).toEqual([]);
  const knex = await connectionOf(app).client<Knex>();
  const there = await knex('stock_bins').where({ item_code: item, warehouse: w.other }).first();
  expect(Number(there.actual_qty)).toBe(6);
});

test('a transfer between two stock accounts debits the target account and credits the source', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  const goods = await create(w.admin, 'warehouse', {
    name: `Kho thành phẩm ${randomUUID().slice(0, 6)}`,
    account: await accountId(app, '155'),
  });
  await approved(w, 'receipt', [
    { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 30, expenseAccount: counter },
  ]);
  const id = await approved(w, 'transfer', [
    { itemCode: item, qty: 5, sWarehouse: w.warehouse, tWarehouse: goods },
  ]);
  expect(await entries(app, id)).toEqual(['155 D 150', '156 C 150']);
});

test('a transfer in two steps: out to transit, received in parts, the status and the cancel guard', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  await approved(w, 'receipt', [
    { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 20, expenseAccount: counter },
  ]);
  const out = await approved(
    w,
    'transit',
    [{ itemCode: item, qty: 10, sWarehouse: w.warehouse, tWarehouse: w.transit }],
    { toWarehouse: w.other },
  );
  expect((await rowOf(app, 'stockEntries', out)).transitStatus).toBe('inTransit');
  const line = await connectionOf(app)
    .query.selectFrom('stockEntryItems')
    .selectAll()
    .where('documentId', '=', out)
    .executeTakeFirstOrThrow<Row>();
  const receive = await call(w.admin, `/stock/entries/${out}/receive-draft`);
  expect(receive.status).toBe(200);

  const receiveOf = async (qty: number) => {
    const made = await call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: {
          stockEntryType: 'stock-entry-type-transfer',
          postingDate: today,
          outgoingStockEntry: out,
        },
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty,
                sWarehouse: w.transit,
                tWarehouse: w.other,
                againstStockEntry: out,
                steDetail: String(line.id),
              },
            },
          ],
        },
      }),
    );
    expect(made.status).toBe(201);
    return made.body.data!.id;
  };

  const first = await receiveOf(4);
  expect((await step(w.admin, 'stockEntry', first, 'submit')).status).toBe(200);
  expect((await rowOf(app, 'stockEntries', out)).transitStatus).toBe('partlyReceived');
  expect(Number((await rowOf(app, 'stockEntries', out)).perTransferred)).toBe(40);

  const tooMany = await receiveOf(7);
  const refused = await step(w.admin, 'stockEntry', tooMany, 'submit');
  expect(refused.body.error?.reason).toBe('ACCOUNTING_STOCK_ENTRY_RECEIPT');

  const second = await receiveOf(6);
  expect((await step(w.admin, 'stockEntry', second, 'submit')).status).toBe(200);
  expect((await rowOf(app, 'stockEntries', out)).transitStatus).toBe('received');

  const guard = await step(w.admin, 'stockEntry', out, 'cancel');
  expect(guard.body.error?.reason).toBe('ACCOUNTING_STOCK_ENTRY_HAS_RECEIPTS');
  expect((await step(w.admin, 'stockEntry', second, 'cancel')).status).toBe(200);
  expect((await rowOf(app, 'stockEntries', out)).transitStatus).toBe('partlyReceived');
});

test('a count: a shortage faces 1381, a surplus faces 3381, an uncounted line keeps the books', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const short = await newItem(w);
  const over = await newItem(w);
  const kept = await newItem(w);
  const counter = await accountId(app, '3388');
  for (const [item, rate] of [
    [short, 100],
    [over, 10],
    [kept, 7],
  ] as const)
    await approved(w, 'receipt', [
      { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: rate, expenseAccount: counter },
    ]);
  const made = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: { purpose: 'stockReconciliation', postingDate: today },
      lines: {
        items: [
          { values: { itemCode: short, warehouse: w.warehouse, qty: 7 } },
          { values: { itemCode: over, warehouse: w.warehouse, qty: 13 } },
          { values: { itemCode: kept, warehouse: w.warehouse } },
        ],
      },
    }),
  );
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  expect(String((await rowOf(app, 'stockReconciliations', id)).number)).toMatch(/^KK-/u);
  const summary = await call(w.admin, `/stock/reconciliations/${id}/summary`);
  expect(summary.status).toBe(200);
  expect(summary.body.data).toMatchObject({ lines: 3, counted: 2, uncounted: 1 });
  const done = await step(w.admin, 'stockReconciliation', id, 'submit');
  expect(done.status).toBe(200);
  const rows = await ledger(app, id);
  expect(rows).toHaveLength(2);
  expect(await entries(app, id)).toEqual(['1381 D 300', '156 C 300', '156 D 30', '3381 C 30']);
  const knex = await connectionOf(app).client<Knex>();
  const bin = await knex('stock_bins').where({ item_code: kept, warehouse: w.warehouse }).first();
  expect(Number(bin.actual_qty)).toBe(10);
  const lines = await connectionOf(app)
    .query.selectFrom('stockReconciliationItems')
    .selectAll()
    .where('documentId', '=', id)
    .execute<Row>();
  const shortLine = lines.find((line) => line.itemCode === short)!;
  expect(Number(shortLine.currentQty)).toBe(10);
  expect(Number(shortLine.amountDifference)).toBe(-300);
  expect(Number((await rowOf(app, 'stockReconciliations', id)).differenceAmount)).toBe(-270);
  expect((await step(w.admin, 'stockReconciliation', id, 'cancel')).status).toBe(200);
  expect(await entries(app, id)).toEqual([]);
  const back = await knex('stock_bins').where({ item_code: short, warehouse: w.warehouse }).first();
  expect(Number(back.actual_qty)).toBe(10);
});

test('an opening stock faces one account of the balance sheet and only goes on a pair with no movement', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const made = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: { purpose: 'openingStock', postingDate: today },
      lines: { items: [{ values: { itemCode: item, warehouse: w.warehouse, qty: 20, valuationRate: 5 } }] },
    }),
  );
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  expect((await rowOf(app, 'stockReconciliations', id)).expenseAccount).toBe(await accountId(app, '3388'));
  expect((await step(w.admin, 'stockReconciliation', id, 'submit')).status).toBe(200);
  expect(await entries(app, id)).toEqual(['156 D 100', '3388 C 100']);
  const again = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: { purpose: 'openingStock', postingDate: today },
      lines: { items: [{ values: { itemCode: item, warehouse: w.warehouse, qty: 3, valuationRate: 5 } }] },
    }),
  );
  const refused = await step(w.admin, 'stockReconciliation', again.body.data!.id, 'submit');
  expect(refused.body.error?.reason).toBe('ACCOUNTING_STOCK_COUNT_OPENING_USED');
});

test('a company on periodic inventory: the count moves the quantities and makes no entries', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  await approved(w, 'receipt', [
    { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 10, expenseAccount: counter },
  ]);
  const knex = await connectionOf(app).client<Knex>();
  await knex('companies').where({ id: 'main' }).update({ inventory_accounting_method: 'periodic' });
  try {
    const made = await call(
      w.admin,
      '/documents/stockReconciliation/records',
      send({
        values: { purpose: 'stockReconciliation', postingDate: today },
        lines: { items: [{ values: { itemCode: item, warehouse: w.warehouse, qty: 8 } }] },
      }),
    );
    expect(made.status).toBe(201);
    const id = made.body.data!.id;
    expect((await step(w.admin, 'stockReconciliation', id, 'submit')).status).toBe(200);
    expect(await ledger(app, id)).toHaveLength(1);
    expect(await entries(app, id)).toEqual([]);
  } finally {
    await knex('companies').where({ id: 'main' }).update({ inventory_accounting_method: 'perpetual' });
  }
});

test('two issues of one item and warehouse at once keep the ledger in sequence', async ({ app, testApp }) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  await approved(w, 'receipt', [
    { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 10, expenseAccount: counter },
  ]);
  const ids: string[] = [];
  for (let n = 0; n < 2; n += 1) {
    const made = await entry(w, 'issue', [{ itemCode: item, qty: 4, sWarehouse: w.warehouse }]);
    expect(made.status).toBe(201);
    ids.push(made.body.data!.id);
  }
  const replies = await Promise.all(ids.map((id) => step(w.admin, 'stockEntry', id, 'submit')));
  expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('stock_ledger_entries')
    .where({ item_code: item, warehouse: w.warehouse, is_cancelled: false })
    .orderBy('seq')) as Row[];
  expect(rows.map((row) => Number(row.seq))).toEqual([1, 2, 3]);
  expect(Number(rows[2].qty_after_transaction)).toBe(2);
  const third = await entry(w, 'issue', [{ itemCode: item, qty: 4, sWarehouse: w.warehouse }]);
  const refused = await step(w.admin, 'stockEntry', third.body.data!.id, 'submit');
  expect(refused.body.error?.reason).toBe('ACCOUNTING_STOCK_NEGATIVE');
});

test('a number already used is refused with a conflict', async ({ app, testApp }) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  const id = await approved(w, 'receipt', [
    { itemCode: item, qty: 1, tWarehouse: w.warehouse, basicRate: 1, expenseAccount: counter },
  ]);
  expect(
    (await w.admin.fetch('/numbering/types/stockEntry/settings', send({ manualNumber: true }, 'PUT'))).status,
  ).toBe(204);
  const typed = (number: string) =>
    call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: { stockEntryType: 'stock-entry-type-receipt', postingDate: today },
        lines: {
          items: [{ values: { itemCode: item, qty: 1, tWarehouse: w.warehouse, basicRate: 1, expenseAccount: counter } }],
        },
        number,
      }),
    );
  const mine = `PNK-MANUAL-${mark}`;
  expect((await typed(mine)).status).toBe(201);
  const clash = await typed(mine);
  expect(clash.status).toBe(409);
  expect(clash.body.error?.reason).toBe('NUMBER_TAKEN');
  void id;
});

test('the standard types of entry cannot be deleted or change purpose; the routes need the permission', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const removed = await call(w.admin, '/documents/stockEntryType/records/stock-entry-type-issue', send(undefined, 'DELETE'));
  expect(removed.status).toBeGreaterThanOrEqual(400);
  const item = await newItem(w);
  const figures = await call(
    w.admin,
    '/stock/entries/context',
    send({ lines: [{ itemCode: item, warehouse: w.warehouse, qty: 3 }] }),
  );
  expect(figures.status).toBe(200);
  const view = (figures.body.data as unknown as { lines: Row[] }).lines[0];
  expect(Number(view.onHand)).toBe(0);
  expect(Number(view.shortBy)).toBe(3);
  const fetched = await call(
    w.admin,
    '/stock/reconciliations/fetch',
    send({ warehouse: w.warehouse, skipZero: true }),
  );
  expect(fetched.status).toBe(200);
  const anonymous = await testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/api/stock/entries/context`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ lines: [] }),
    }),
  );
  expect(anonymous.status).toBe(401);
  const created = await w.admin.fetch(
    '/users',
    send({
      name: 'Không quyền kho',
      username: `khongquyenkho${mark}`,
      email: `kqk${mark}@example.test`,
      password: 'Member-test-123!',
    }),
  );
  expect(created.status).toBe(201);
  const member = await signIn(testApp, { username: `khongquyenkho${mark}`, password: 'Member-test-123!' });
  expect(
    (await call(member, '/stock/entries/context', send({ lines: [{ itemCode: item }] }))).status,
  ).toBe(403);
  expect((await call(member, '/stock/reconciliations/fetch', send({ warehouse: w.warehouse }))).status).toBe(403);
  void app;
});

test('the list figures give the warehouses of the lines and the shortage of a draft in one call; the resolver places pasted rows', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  // A draft issue of 5 from a warehouse that holds none: one short line, the warehouse only on the line.
  const draft = await entry(w, 'issue', [{ itemCode: item, qty: 5, sWarehouse: w.warehouse }]);
  expect(draft.status).toBe(201);
  const draftId = draft.body.data!.id;
  // The preview of a draft the posting would refuse answers 200 with the reason, not a 400 (the tab says why).
  const preview = await call(w.admin, `/stock/entries/${draftId}/preview`);
  expect(preview.status).toBe(200);
  expect((preview.body.data as unknown as { refused?: { reason: string }; rows: unknown[] }).refused?.reason).toMatch(/^ACCOUNTING_STOCK_/);
  const stocked = await newItem(w);
  const receipt = await approved(w, 'receipt', [{ itemCode: stocked, qty: 10, tWarehouse: w.other, basicRate: 4 }]);
  const figures = await call(w.admin, `/stock/entries/listFigures?ids=${draftId},${receipt}`);
  expect(figures.status).toBe(200);
  const byId = figures.body.data as unknown as Record<string, { fromWarehouses: string[]; toWarehouses: string[]; shortLines: number }>;
  expect(byId[draftId]).toEqual({ fromWarehouses: [w.warehouse], toWarehouses: [], shortLines: 1 });
  expect(byId[receipt]).toEqual({ fromWarehouses: [], toWarehouses: [w.other], shortLines: 0 });
  expect((await call(w.admin, '/stock/entries/listFigures?ids=')).status).toBe(400);

  const knex = await connectionOf(app).client<Knex>();
  const name = String((await knex('items').where({ id: stocked }).first('name')).name);
  const houseName = String((await knex('warehouses').where({ id: w.other }).first('name')).name);
  const placed = await call(
    w.admin,
    '/stock/reconciliations/resolve',
    send({
      rows: [
        { item: name.toUpperCase(), warehouse: houseName },
        { item: stocked, warehouse: w.warehouse },
        { item: 'không có hàng này', warehouse: w.warehouse },
      ],
    }),
  );
  expect(placed.status).toBe(200);
  const rows = (placed.body.data as unknown as { rows: Row[] }).rows;
  expect(rows[0]).toMatchObject({ itemCode: stocked, warehouse: w.other, since: today });
  expect(rows[1]).toMatchObject({ itemCode: stocked, warehouse: w.warehouse, since: null });
  expect(rows[2]).toMatchObject({ itemCode: null, warehouse: w.warehouse });
});

test('an opening line on a pair that already moved is refused with the item, the warehouse and the day of the first movement', async ({
  testApp,
}) => {
  const w = await world(testApp);
  const item = await newItem(w);
  await approved(w, 'receipt', [{ itemCode: item, qty: 4, tWarehouse: w.warehouse, basicRate: 2 }]);
  const made = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: { purpose: 'openingStock', postingDate: today },
      lines: { items: [{ values: { itemCode: item, warehouse: w.warehouse, qty: 3, valuationRate: 5 } }] },
    }),
  );
  const refused = await step(w.admin, 'stockReconciliation', made.body.data!.id, 'submit');
  const error = refused.body.error as unknown as { reason: string; metadata?: Record<string, unknown> };
  expect(error.reason).toBe('ACCOUNTING_STOCK_COUNT_OPENING_USED');
  expect(error.metadata).toMatchObject({ itemCode: item, warehouse: w.warehouse, since: today });
  expect(typeof error.metadata?.warehouseName).toBe('string');
  // The draft's preview says the same before anyone presses "Xác nhận": the line it points at and the facts of the refusal.
  const preview = await call(w.admin, `/stock/reconciliations/${made.body.data!.id}/preview`);
  expect(preview.status).toBe(200);
  const answer = preview.body.data as unknown as {
    refused?: { reason: string; field?: string; metadata?: Record<string, unknown> };
  };
  expect(answer.refused?.reason).toBe('ACCOUNTING_STOCK_COUNT_OPENING_USED');
  expect(answer.refused?.field).toMatch(/^lines\.items\.0\./u);
  expect(answer.refused?.metadata).toMatchObject({ itemCode: item, warehouse: w.warehouse, since: today });
});

test('the list figures of a role that views only its own entries leave out the entries outside that scope', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const authz = app.container.resolve(authorizationToken);
  const tag = randomUUID().replaceAll('-', '').slice(0, 6);
  await authz.permissionSets.create({
    key: `stockOwn${tag}`,
    grants: [
      {
        resource: { type: 'composite', id: 'doc.stockEntry' },
        actions: [
          { action: 'view', policy: { type: 'composite', scopes: { records: 'erp.personal' } } },
          { action: 'create', policy: { type: 'composite', scopes: {} } },
        ],
      },
    ] as never,
  });
  const username = `narrow${tag}`;
  const made = await w.admin.fetch(
    '/users',
    send({ name: `Narrow ${tag}`, username, email: `${username}@example.test`, password: 'Passw0rd!narrow-1' }),
  );
  expect(made.status).toBe(201);
  const { data } = (await made.json()) as { data: { id: string } };
  await authz.permissionSets.assign({ permissionSet: `stockOwn${tag}`, subject: { type: 'user', id: data.id } });
  const narrow = await signIn(testApp, { username, password: 'Passw0rd!narrow-1' });

  const item = await newItem(w);
  const theirs = await call(
    narrow,
    '/documents/stockEntry/records',
    send({
      values: { stockEntryType: 'stock-entry-type-receipt', postingDate: today },
      lines: { items: [{ values: { itemCode: item, qty: 2, tWarehouse: w.warehouse, basicRate: 3 } }] },
    }),
  );
  expect(theirs.status).toBe(201);
  const mine = await entry(w, 'receipt', [{ itemCode: item, qty: 1, tWarehouse: w.warehouse, basicRate: 3 }]);
  expect(mine.status).toBe(201);
  const inside = theirs.body.data!.id;
  const outside = mine.body.data!.id;

  const asNarrow = await call(narrow, `/stock/entries/listFigures?ids=${inside},${outside}`);
  expect(asNarrow.status).toBe(200);
  expect(Object.keys(asNarrow.body.data as object)).toEqual([inside]);
  const asAdmin = await call(w.admin, `/stock/entries/listFigures?ids=${inside},${outside}`);
  expect(Object.keys(asAdmin.body.data as object).sort()).toEqual([inside, outside].sort());
});
