// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { DEFAULT_ADMIN_CREDENTIALS, signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, create, send, step, type Row, type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * K57b, Thiết lập kho (docs/design/mockups/kho/cong-tac.html, `thiet-lap`): the boxes of lots and serials take effect. A receipt that
 * names no batch makes one numbered by the numbering page, the lot to offer first follows "Đề xuất lô khi xuất theo", an issue
 * that names no serial takes the oldest ones or is refused, serials are numbered there too, the expiry report opens with the days
 * of the setting, and the settings read and write through `/settings/stock`, hiding the two groups with their switches.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const plus = (days: number): string => new Date(Date.parse(`${today}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
const mark = randomUUID().slice(0, 6);

interface World {
  admin: Session;
  uom: string;
  itemGroup: string;
  warehouse: string;
  counter: string;
}

async function switches(app: Application, enabled: readonly string[]): Promise<void> {
  const query = app.container.resolve(databaseManagerToken).connection().query;
  const values = { disabled: '[]', enabled: JSON.stringify(enabled), version: Date.now() % 1_000_000_000, updatedAt: new Date() };
  const row = await query.selectFrom('featureToggles').select(['id']).where('id', '=', 'main').execute();
  if (row.length) await query.updateTable('featureToggles').set(values).where('id', '=', 'main').execute();
  else await query.insertInto('featureToggles').values({ id: 'main', ...values }).execute();
}

let built: Promise<World> | undefined;
function world(app: Application, testApp: Parameters<typeof signIn>[0]): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect((await call(admin, '/accounting/charts/load', send({ template: 'vn_tt99_2025' }))).status).toBe(200);
    const year = Number(today.slice(0, 4));
    await create(admin, 'fiscalYear', { name: String(year), yearStartDate: `${year}-01-01`, yearEndDate: `${year}-12-31` });
    const knex = await connectionOf(app).client<Knex>();
    const counter = String((await knex('accounts').where({ account_number: '3388', is_group: false }).first('id')).id);
    await switches(app, ['serialNumbers', 'batchExpiry', 'traceability']);
    return {
      admin,
      counter,
      uom: await create(admin, 'uom', { name: `Cái ${mark}` }),
      itemGroup: await create(admin, 'itemGroup', { name: `Nhóm ${mark}` }),
      warehouse: await create(admin, 'warehouse', { name: `Kho ${mark}` }),
    };
  })();
  return built;
}

const newItem = (w: World, extra: Row = {}) =>
  create(w.admin, 'item', { name: `Hàng ${randomUUID().slice(0, 8)}`, uom: w.uom, itemGroup: w.itemGroup, valuationMethod: 'Moving Average', ...extra });

async function setting(app: Application, values: Row): Promise<void> {
  const knex = await connectionOf(app).client<Knex>();
  const snake = Object.fromEntries(Object.entries(values).map(([key, value]) => [key.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`), value]));
  const updated = await knex('stock_settings').where({ id: 'main' }).update(snake);
  if (!updated) await knex('stock_settings').insert({ id: 'main', ...snake });
}

const lineOf = (w: World, type: string, line: Row) =>
  call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: { stockEntryType: `stock-entry-type-${type}`, postingDate: today },
      lines: { items: [{ values: { expenseAccount: w.counter, ...line } }] },
    }),
  );

async function submit(w: World, type: string, line: Row): Promise<{ id: string; reply: Awaited<ReturnType<typeof step>> }> {
  const made = await lineOf(w, type, line);
  if (made.status !== 201) throw new Error(`save ${type}: ${made.status} ${JSON.stringify(made.body.error)}`);
  const id = made.body.data!.id;
  return { id, reply: await step(w.admin, 'stockEntry', id, 'submit') };
}

const reason = (reply: { body: { error?: { reason: string } } }): string | undefined => reply.body.error?.reason;

test('a receipt with no batch takes its number from the numbering page: the default pattern, one limited to an item, one changed later; off, the line must name it', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const knex = await connectionOf(app).client<Knex>();
  await setting(app, { autoCreateBatch: true });
  // Both kinds of number are on the numbering page, with the default patterns LO and SR.
  const types = await call(w.admin, '/numbering/types');
  expect(types.status).toBe(200);
  const listed = JSON.stringify(types.body.data);
  expect(listed).toContain('"batch"');
  expect(listed).toContain('"serialNo"');
  const own = await newItem(w, { hasBatchNo: true });
  const plain = await newItem(w, { hasBatchNo: true });
  const first = await submit(w, 'receipt', { itemCode: plain, qty: 1, tWarehouse: w.warehouse, basicRate: 10 });
  expect(first.reply.status).toBe(200);
  const firstName = String((await knex('batches').where({ item_code: plain }).first('name')).name);
  expect(firstName).toMatch(/^LO\d{5}$/u);
  // The line says which batch it made.
  expect(String((await knex('stock_entry_items').where({ document_id: first.id }).first('batch_no')).batch_no)).toBe(firstName);
  // The next lot goes on from it, whichever item takes it.
  expect((await submit(w, 'receipt', { itemCode: own, qty: 1, tWarehouse: w.warehouse, basicRate: 10 })).reply.status).toBe(200);
  const secondName = String((await knex('batches').where({ item_code: own }).first('name')).name);
  expect(Number(secondName.slice(2))).toBe(Number(firstName.slice(2)) + 1);
  // The numbering page changes the pattern: one an administrator limits to an item takes over for it.
  expect(
    (await call(w.admin, '/numbering/types/batch/series', send({ pattern: 'RI-{###}', reset: 'never', conditions: [{ field: 'itemCode', op: 'eq', value: own }] }))).status,
  ).toBe(201);
  expect((await submit(w, 'receipt', { itemCode: own, qty: 1, tWarehouse: w.warehouse, basicRate: 10 })).reply.status).toBe(200);
  expect((await submit(w, 'receipt', { itemCode: own, qty: 1, tWarehouse: w.warehouse, basicRate: 10 })).reply.status).toBe(200);
  const names = (await knex('batches').where({ item_code: own }).orderBy('name').select('name')).map((row) => String(row.name));
  expect(names.filter((name) => name.startsWith('RI-'))).toEqual(['RI-001', 'RI-002']);
  // A lot typed by hand that the pattern would give next is passed over, not refused.
  const next = Number(String((await call(w.admin, '/stock/lots/next')).body.data?.batch).slice(2));
  await submit(w, 'receipt', { itemCode: plain, qty: 1, tWarehouse: w.warehouse, basicRate: 10, batchNo: `LO${String(next).padStart(5, '0')}` });
  expect((await submit(w, 'receipt', { itemCode: plain, qty: 1, tWarehouse: w.warehouse, basicRate: 10 })).reply.status).toBe(200);
  const taken = (await knex('batches').where({ item_code: plain }).select('name')).map((row) => String(row.name));
  expect(new Set(taken).size).toBe(taken.length);
  // Off: the line must name a batch.
  await setting(app, { autoCreateBatch: false });
  expect(reason((await submit(w, 'receipt', { itemCode: plain, qty: 1, tWarehouse: w.warehouse, basicRate: 10 })).reply)).toBe('ACCOUNTING_STOCK_BATCH_REQUIRED');
  await setting(app, { autoCreateBatch: true });
});

test('two receipts at the same moment do not take the same lot or serial number', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const knex = await connectionOf(app).client<Knex>();
  const lot = await newItem(w, { hasBatchNo: true });
  const serial = await newItem(w, { hasSerialNo: true });
  const made = await Promise.all(
    [lot, lot, lot, serial, serial].map((item) => lineOf(w, 'receipt', { itemCode: item, qty: 2, tWarehouse: w.warehouse, basicRate: 10 })),
  );
  const submitted = await Promise.all(made.map((reply) => step(w.admin, 'stockEntry', reply.body.data!.id, 'submit')));
  expect(submitted.map((reply) => reply.status)).toEqual([200, 200, 200, 200, 200]);
  const batches = (await knex('batches').where({ item_code: lot }).select('name')).map((row) => String(row.name));
  expect(batches).toHaveLength(3);
  expect(new Set(batches).size).toBe(3);
  const serials = (await knex('serial_nos').where({ item_code: serial }).select('name')).map((row) => String(row.name));
  expect(serials).toHaveLength(4);
  expect(new Set(serials).size).toBe(4);
  // Read only: the next number is shown and nothing is spent.
  const shown = await call(w.admin, '/stock/lots/next');
  const again = await call(w.admin, '/stock/lots/next');
  expect(shown.body.data).toEqual(again.body.data);
});

test('the lot offered first follows the setting: the one that expires first, or the one that came in first', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await setting(app, { autoCreateBatch: true, pickBatchBy: 'expiry' });
  const item = await newItem(w, { hasBatchNo: true, hasExpiryDate: true, shelfLifeInDays: 90 });
  // The first lot to arrive expires last.
  await submit(w, 'receipt', { itemCode: item, qty: 5, tWarehouse: w.warehouse, basicRate: 10, batchNo: 'P-FIRST', expiryDate: plus(80) });
  await submit(w, 'receipt', { itemCode: item, qty: 5, tWarehouse: w.warehouse, basicRate: 10, batchNo: 'P-LATER', expiryDate: plus(20) });
  const ask = async (): Promise<string[]> => {
    const reply = await call(w.admin, '/stock/batch-expiry/suggest', send({ warehouse: w.warehouse, lines: [{ itemCode: item, qty: 3 }] }));
    expect(reply.status).toBe(200);
    return (reply.body.data as unknown as { picks: { batchNo: string }[] }[])[0]!.picks.map((pick) => pick.batchNo);
  };
  expect(await ask()).toEqual(['P-LATER']);
  await setting(app, { pickBatchBy: 'fifo' });
  expect(await ask()).toEqual(['P-FIRST']);
  await setting(app, { pickBatchBy: 'expiry' });
});

test('an issue that names no serial takes the oldest ones, or is refused when the setting says none; a receipt takes its numbers from the numbering page', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const knex = await connectionOf(app).client<Knex>();
  await setting(app, { pickSerialBy: 'fifo' });
  const item = await newItem(w, { hasSerialNo: true });
  // The three that come in are numbered by the page of numbering (SR by default).
  const received = await submit(w, 'receipt', { itemCode: item, qty: 3, tWarehouse: w.warehouse, basicRate: 10 });
  expect(received.reply.status).toBe(200);
  const numbers = String((await knex('stock_entry_items').where({ document_id: received.id }).first('serial_no')).serial_no).split('\n');
  expect(numbers).toHaveLength(3);
  numbers.forEach((number) => expect(number).toMatch(/^SR\d{5}$/u));
  const [one, two, three] = numbers as [string, string, string];
  // The issue names none: the first two come out, and the line says so.
  const out = await submit(w, 'issue', { itemCode: item, qty: 2, sWarehouse: w.warehouse });
  expect(out.reply.status).toBe(200);
  expect(String((await knex('stock_entry_items').where({ document_id: out.id }).first('serial_no')).serial_no)).toBe(`${one}\n${two}`);
  const states = (await knex('serial_nos').where({ item_code: item }).orderBy('name').select('name', 'status')) as Row[];
  expect(states.map((row) => [row.name, row.status])).toEqual([[one, 'Consumed'], [two, 'Consumed'], [three, 'Active']]);
  // "Không đề xuất": the line must name them.
  await setting(app, { pickSerialBy: 'none' });
  expect(reason((await submit(w, 'issue', { itemCode: item, qty: 1, sWarehouse: w.warehouse })).reply)).toBe('ACCOUNTING_STOCK_SERIAL_REQUIRED');
  await setting(app, { pickSerialBy: 'fifo' });
});

test('the expiry report opens with the days of the setting; the settings read, write and hide with their switches', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await setting(app, { batchExpiryAlertDays: 10, autoCreateBatch: true, pickSerialBy: 'fifo', pickBatchBy: 'expiry' });
  const item = await newItem(w, { hasBatchNo: true, hasExpiryDate: true, shelfLifeInDays: 90 });
  await submit(w, 'receipt', { itemCode: item, qty: 1, tWarehouse: w.warehouse, basicRate: 10, batchNo: 'E-5', expiryDate: plus(5) });
  await submit(w, 'receipt', { itemCode: item, qty: 1, tWarehouse: w.warehouse, basicRate: 10, batchNo: 'E-25', expiryDate: plus(25) });
  const shown = async (): Promise<string[]> => {
    const reply = await call(w.admin, `/stock/trace/expiry?itemCode=${item}`);
    expect(reply.status).toBe(200);
    return ((reply.body.data as unknown as { rows: { batchNo: string }[] }).rows).map((row) => row.batchNo);
  };
  expect(await shown()).toEqual(['E-5']);
  await setting(app, { batchExpiryAlertDays: 30 });
  expect(await shown()).toEqual(['E-5', 'E-25']);
  // The settings API carries the six boxes.
  const read = await call(w.admin, '/settings/stock');
  expect(read.status).toBe(200);
  expect(read.body.data).toMatchObject({ batchExpiryAlertDays: 30, pickBatchBy: 'expiry', pickSerialBy: 'fifo', autoCreateBatch: true });
  const write = await w.admin.fetch('/settings/stock', { ...send({ pickSerialBy: 'none', batchExpiryAlertDays: 45 }), method: 'PUT' });
  expect(write.status).toBe(200);
  const back = await call(w.admin, '/settings/stock');
  expect(back.body.data).toMatchObject({ pickSerialBy: 'none', batchExpiryAlertDays: 45 });
  // A value that is not one of the choices is refused.
  const bad = await w.admin.fetch('/settings/stock', { ...send({ pickBatchBy: 'lifo' }), method: 'PUT' });
  expect(bad.status).toBe(400);
  await setting(app, { pickSerialBy: 'fifo', batchExpiryAlertDays: 30 });
});
