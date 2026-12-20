// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { databaseManagerToken } from '@nocobase/db';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, create, send, step, type Row,
  enableLegacyMethods,
} from './accounting-fx-world.js';
import { approve, buildWorld, makeOrder, makeReceipt, receiptLines, today, type World } from './purchasing-cases.js';

/**
 * K57b, the vouchers beyond the stock entry that carry serial numbers (docs/design/kho-ui-k57.md, mục 3): a stock count (the serials of
 * the surplus or of the shortage), a return of a purchase receipt to the supplier (the serials that go back), and a purchase invoice that
 * updates stock (the serials of the goods it brings in). The books are tested with the stock vouchers; this reads the serial tables.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

async function switchesOn(app: Application): Promise<void> {
  const query = app.container.resolve(databaseManagerToken).connection().query;
  const values = { disabled: '[]', enabled: JSON.stringify(['serialNumbers', 'batchExpiry', 'traceability']), version: Date.now() % 1_000_000_000, updatedAt: new Date() };
  const row = await query.selectFrom('featureToggles').select(['id']).where('id', '=', 'main').execute();
  if (row.length) await query.updateTable('featureToggles').set(values).where('id', '=', 'main').execute();
  else await query.insertInto('featureToggles').values({ id: 'main', ...values }).execute();
}

let built: Promise<World> | undefined;
const world = (app: Application, testApp: Parameters<typeof buildWorld>[1]): Promise<World> => {
  built ??= (async () => {
    const w = await buildWorld(app, testApp, 'vn_tt99_2025');
    await switchesOn(app);
    return w;
  })();
  return built;
};

const serialItem = (w: World, extra: Row = {}) =>
  create(w.admin, 'item', {
    name: `Sê-ri ${Math.random().toString(36).slice(2, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    hasSerialNo: true,
    valuationMethod: 'Moving Average',
    ...extra,
  });

async function statuses(app: Application, item: string): Promise<Record<string, string>> {
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('serial_nos').where({ item_code: item }).select('name', 'status')) as Row[];
  return Object.fromEntries(rows.map((row) => [String(row.name), String(row.status)]));
}

async function received(app: Application, w: World, item: string, qty: number, serialNo: string): Promise<string> {
  const order = await makeOrder(w, [{ itemCode: item, qty, rate: 100 }]);
  await approve(w, 'purchaseOrder', order);
  const receipt = await makeReceipt(app, w, order, [{ itemCode: item, qty, serialNo }]);
  await approve(w, 'purchaseReceipt', receipt);
  return receipt;
}

test('a count of a serial item names the serials of its surplus and of its shortage', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await serialItem(w);
  await received(app, w, item, 3, 'K1\nK2\nK3');
  expect(await statuses(app, item)).toEqual({ K1: 'Active', K2: 'Active', K3: 'Active' });
  const count = async (qty: number, serialNo: string, valuationRate?: number) => {
    const made = await call(
      w.admin,
      '/documents/stockReconciliation/records',
      send({
        values: { purpose: 'stockReconciliation', postingDate: today },
        lines: { items: [{ values: { itemCode: item, warehouse: w.warehouse, qty, serialNo, ...(valuationRate ? { valuationRate } : {}) } }] },
      }),
    );
    expect(made.status).toBe(201);
    return step(w.admin, 'stockReconciliation', made.body.data!.id, 'submit');
  };
  // One more than the books: the surplus brings the serial it names.
  expect((await count(4, 'K4', 100)).status).toBe(200);
  expect((await statuses(app, item)).K4).toBe('Active');
  // Two fewer: the shortage takes the two it names out.
  const short = await count(2, 'K1\nK2');
  expect(short.status).toBe(200);
  expect(await statuses(app, item)).toEqual({ K1: 'Consumed', K2: 'Consumed', K3: 'Active', K4: 'Active' });
  // A difference of two that names one serial is refused.
  const bad = await count(0, 'K3');
  expect(bad.status).toBe(400);
  expect(bad.body.error?.reason).toBe('ACCOUNTING_STOCK_SERIAL_COUNT');
});

test('a return to the supplier names the serials that go back, and they leave the warehouse', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await serialItem(w);
  const receipt = await received(app, w, item, 3, 'R1\nR2\nR3');
  const lines = await receiptLines(app, receipt);
  const back = async (serialNo: string | null) =>
    call(
      w.admin,
      '/documents/purchaseReceipt/records',
      send({
        values: { isReturn: true, returnAgainst: receipt, postingDate: today },
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                returnAgainstItem: String(lines[0].id),
                qty: 2,
                returnReason: 'Hỏng',
                ...(serialNo ? { serialNo } : {}),
              },
            },
          ],
        },
      }),
    );
  const made = await back('R1\nR3');
  expect(made.status).toBe(201);
  await approve(w, 'purchaseReceipt', made.body.data!.id);
  expect(await statuses(app, item)).toEqual({ R1: 'Consumed', R2: 'Active', R3: 'Consumed' });
});

test('a purchase invoice that updates stock brings its serials in', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await serialItem(w);
  const made = await call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: w.supplier, postingDate: today, updateStock: true, billNo: `HD-${Math.random().toString(36).slice(2, 8)}`, billDate: today },
      lines: { items: [{ values: { itemCode: item, qty: 2, rate: 100, warehouse: w.warehouse, serialNo: 'V1\nV2' } }] },
    }),
  );
  expect(made.status).toBe(201);
  await approve(w, 'purchaseInvoice', made.body.data!.id);
  expect(await statuses(app, item)).toEqual({ V1: 'Active', V2: 'Active' });
});
