// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { DEFAULT_ADMIN_CREDENTIALS, signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { call, connectionOf, create, send, step, type Row, type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * K57b (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, parts 2 to 4): serial numbers (receipt, issue, transfer, the numbers the
 * series makes, a repeat, an unknown serial, one in another warehouse, a cancellation that a later move forbids), the expiry of a batch
 * (the dates a receipt gives, and which voucher may take an expired lot: a disposal and a transfer, not an issue for own use or a
 * return), the lot to take first, the switches that refuse to go off while data is in use, and the routes (200, 401, 403, 404).
 * Run on the TT99 chart; the books of the vouchers are the stock ones tested in stock-vouchers.test.ts, so this reads the serial and
 * batch tables and the ledger.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

const KEYS = ['serialNumbers', 'batchExpiry', 'traceability'];
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const plus = (days: number, from = today): string =>
  new Date(Date.parse(`${from}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
const mark = randomUUID().slice(0, 6);
/** A date column: a string on SQLite, a `Date` (the local midnight of the day) on PostgreSQL. */
const day = (value: unknown): string =>
  value instanceof Date
    ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
    : String(value).slice(0, 10);

interface World {
  admin: Session;
  stranger: Session;
  uom: string;
  itemGroup: string;
  warehouse: string;
  other: string;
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
    for (const y of [year - 1, year])
      await create(admin, 'fiscalYear', { name: String(y), yearStartDate: `${y}-01-01`, yearEndDate: `${y}-12-31` });
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    expect(
      (
        await admin.fetch(
          '/users',
          send({ name: 'stranger', username, email: `${username}@example.test`, password: 'Member-test-123!' }),
        )
      ).status,
    ).toBe(201);
    const stranger = await signIn(testApp, { username, password: 'Member-test-123!' });
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
    const warehouse = await create(admin, 'warehouse', { name: `Kho A ${mark}` });
    const other = await create(admin, 'warehouse', { name: `Kho B ${mark}` });
    const knex = await connectionOf(app).client<Knex>();
    const counter = String((await knex('accounts').where({ account_number: '3388', is_group: false }).first('id')).id);
    await switches(app, KEYS);
    return { admin, stranger, uom, itemGroup, warehouse, other, counter };
  })();
  return built;
}

const newItem = (w: World, extra: Row = {}) =>
  create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: 'Moving Average',
    ...extra,
  });

interface Line {
  itemCode: string;
  qty: number;
  sWarehouse?: string;
  tWarehouse?: string;
  basicRate?: number;
  expenseAccount?: string;
  serialNo?: string;
  batchNo?: string;
  manufacturingDate?: string;
  expiryDate?: string;
}

const entry = (w: World, type: string, items: Line[]) =>
  call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: { stockEntryType: `stock-entry-type-${type}`, postingDate: today },
      lines: { items: items.map((values) => ({ values })) },
    }),
  );

/** Saves and submits; returns the answer of the submit so a refusal can be read. */
async function submit(w: World, type: string, items: Line[]): Promise<{ id: string; reply: Awaited<ReturnType<typeof step>> }> {
  const made = await entry(w, type, items);
  if (made.status !== 201) throw new Error(`save ${type}: ${made.status} ${JSON.stringify(made.body.error)}`);
  const id = made.body.data!.id;
  return { id, reply: await step(w.admin, 'stockEntry', id, 'submit') };
}
const refusal = (reply: { body: { error?: { reason: string } } }): string | undefined => reply.body.error?.reason;

const receive = (w: World, item: string, qty: number, extra: Partial<Line> = {}) =>
  submit(w, 'receipt', [{ itemCode: item, qty, tWarehouse: w.warehouse, basicRate: 100, expenseAccount: w.counter, ...extra }]);

async function serialRow(app: Application, item: string, name: string): Promise<Row | undefined> {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('serial_nos').where({ item_code: item, name_lower: name.toLowerCase() }).first()) as Row | undefined;
}
async function lineSerials(app: Application, entryId: string): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  return String((await knex('stock_entry_items').where({ document_id: entryId }).first('serial_no')).serial_no ?? '');
}

test('a receipt that names no serial takes numbers from the numbering page and writes them on the line; the serials are in the warehouse', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w, { hasSerialNo: true });
  const first = await receive(w, item, 3);
  expect(first.reply.status).toBe(200);
  const numbers = (await lineSerials(app, first.id)).split('\n');
  expect(numbers).toHaveLength(3);
  numbers.forEach((number) => expect(number).toMatch(/^SR\d{5}$/u));
  const start = Number(numbers[0]!.slice(2));
  expect(numbers).toEqual([0, 1, 2].map((at) => `SR${String(start + at).padStart(5, '0')}`));
  const one = await serialRow(app, item, numbers[1]!);
  expect(one).toMatchObject({ status: 'Active', warehouse: w.warehouse });
  expect(Number(one!.purchase_rate)).toBe(100);
  // The next receipt goes on from the last number.
  const second = await receive(w, item, 2);
  expect(await lineSerials(app, second.id)).toBe(`SR${String(start + 3).padStart(5, '0')}\nSR${String(start + 4).padStart(5, '0')}`);
  // The overview says what the numbering page gives next.
  const overview = await call(w.admin, `/stock/serials/overview?itemCode=${item}`);
  expect(overview.status).toBe(200);
  expect(overview.body.data).toMatchObject({ next: `SR${String(start + 5).padStart(5, '0')}`, counts: { Active: 5 } });
});

test('serials named by hand: the count must match, none twice (any case), none already in stock', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w, { hasSerialNo: true });
  expect(refusal((await receive(w, item, 2, { serialNo: 'A1' })).reply)).toBe('ACCOUNTING_STOCK_SERIAL_COUNT');
  expect(refusal((await receive(w, item, 2, { serialNo: 'A1\na1' })).reply)).toBe('ACCOUNTING_STOCK_SERIAL_DUPLICATE');
  expect((await receive(w, item, 2, { serialNo: 'A1\nB2' })).reply.status).toBe(200);
  expect(refusal((await receive(w, item, 1, { serialNo: 'b2' })).reply)).toBe('ACCOUNTING_STOCK_SERIAL_IN_STOCK');
  // A fraction of a unit has no serial number.
  expect(refusal((await receive(w, item, 1.5, { serialNo: 'C3\nD4' })).reply)).toBe('ACCOUNTING_STOCK_SERIAL_COUNT');
});

test('an issue takes serials that are in its warehouse; one that is elsewhere, unknown or gone is refused; a transfer moves them; cancelling brings them back', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w, { hasSerialNo: true });
  const got = await receive(w, item, 3, { serialNo: 'S1\nS2\nS3' });
  expect(got.reply.status).toBe(200);

  const issue = (serialNo: string, from = w.warehouse) =>
    submit(w, 'issue', [{ itemCode: item, qty: serialNo.split('\n').length, sWarehouse: from, serialNo }]);
  expect(refusal((await issue('S1', w.other)).reply)).toBe('ACCOUNTING_STOCK_SERIAL_WAREHOUSE');
  expect(refusal((await issue('ZZ')).reply)).toBe('ACCOUNTING_STOCK_SERIAL_UNKNOWN');

  const out = await issue('S1');
  expect(out.reply.status).toBe(200);
  expect(await serialRow(app, item, 'S1')).toMatchObject({ status: 'Consumed', warehouse: null });
  expect(refusal((await issue('s1')).reply)).toBe('ACCOUNTING_STOCK_SERIAL_NOT_AVAILABLE');

  // A transfer moves the serial to the other warehouse; it can then be issued from there only.
  const moved = await submit(w, 'transfer', [
    { itemCode: item, qty: 1, sWarehouse: w.warehouse, tWarehouse: w.other, serialNo: 'S2' },
  ]);
  expect(moved.reply.status).toBe(200);
  expect(await serialRow(app, item, 'S2')).toMatchObject({ status: 'Active', warehouse: w.other });
  expect(refusal((await issue('S2')).reply)).toBe('ACCOUNTING_STOCK_SERIAL_WAREHOUSE');

  // Cancelling the issue puts S1 back; cancelling the receipt of S2 is refused while the transfer moved it after.
  expect((await step(w.admin, 'stockEntry', out.id, 'cancel')).status).toBe(200);
  expect(await serialRow(app, item, 'S1')).toMatchObject({ status: 'Active', warehouse: w.warehouse });
  const refused = await step(w.admin, 'stockEntry', got.id, 'cancel');
  // The ledger's own check comes first: the warehouse the receipt filled no longer holds the piece.
  expect(refusal(refused)).toBe('ACCOUNTING_STOCK_NEGATIVE');
  expect(await serialRow(app, item, 'S2')).toMatchObject({ status: 'Active', warehouse: w.other });

  // History and the list a line picks from.
  const row = await serialRow(app, item, 'S2');
  const history = await call(w.admin, `/stock/serials/${String(row!.id)}/history`);
  expect(history.status).toBe(200);
  expect((history.body.data as unknown as { moves: Row[] }).moves.map((move) => move.qty)).toEqual([1, -1, 1]);
  const pick = await call(w.admin, `/stock/serials/pick?itemCode=${item}&warehouse=${w.warehouse}`);
  expect((pick.body.data as unknown as { rows: Row[] }).rows.map((r) => r.serialNo)).toEqual(['S1', 'S3']);
  expect((await call(w.admin, `/stock/serials/00000000/history`)).status).toBe(404);
});

test('serials cannot be made, changed or deleted by hand', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w, { hasSerialNo: true });
  await receive(w, item, 1, { serialNo: 'H1' });
  const row = await serialRow(app, item, 'H1');
  const make = await call(w.admin, '/documents/serialNo/records', send({ values: { name: 'X1', itemCode: item }, code: 'SR-X1' }));
  expect(refusal(make)).toBe('ACCOUNTING_STOCK_SERIAL_MANAGED');
  const edit = await call(w.admin, `/documents/serialNo/records/${String(row!.id)}`, send({ values: { warehouse: w.other } }, 'PATCH'));
  expect(edit.status).toBeGreaterThanOrEqual(400);
  expect((await serialRow(app, item, 'H1'))!.warehouse).toBe(w.warehouse);
});

test('an item with serials is not made when it is not kept in stock, or changes after it has stock', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const bad = (values: Row) =>
    call(
      w.admin,
      '/documents/item/records',
      send({ values: { name: `Lỗi ${randomUUID().slice(0, 6)}`, uom: w.uom, itemGroup: w.itemGroup, ...values }, code: `T-${randomUUID().slice(0, 12)}` }),
    );
  expect(refusal(await bad({ itemType: 'service', hasSerialNo: true }))).toBe('ACCOUNTING_STOCK_SERIAL_MANAGED');
  expect(refusal(await bad({ hasExpiryDate: true, hasBatchNo: true }))).toBe('ACCOUNTING_STOCK_SHELF_LIFE');
  expect(refusal(await bad({ hasExpiryDate: true, shelfLifeInDays: 10 }))).toBe('ACCOUNTING_STOCK_BATCH_NOT_TRACKED');
  const item = await newItem(w, { hasSerialNo: true });
  await receive(w, item, 1, { serialNo: 'L1' });
  const flip = await call(w.admin, `/documents/item/records/${item}`, send({ values: { hasSerialNo: false } }, 'PATCH'));
  expect(refusal(flip)).toBe('ACCOUNTING_STOCK_ITEM_LOCKED');
});

// ----------------------------------------------------------------------------------------------------------- expiry

async function postLedger(app: Application, id: string, date: string, entries: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
  const service = app.container.resolve(stockLedgerServiceToken);
  return connectionOf(app).transaction((tx) =>
    service.post(tx, {
      voucherType: 'stockTest',
      voucherId: id,
      postingDate: date,
      postingTime: '09:00:00',
      entries: entries as never,
      ...extra,
    }),
  );
}
const code = async (promise: Promise<unknown>): Promise<string | undefined> =>
  promise.then(
    () => undefined,
    (error: { reason?: string }) => error.reason,
  );

test('a lot gets its dates from the receipt, or the shelf life of the item; a lot that expires before it was made is refused', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w, { hasBatchNo: true, hasExpiryDate: true, shelfLifeInDays: 30 });
  const knex = await connectionOf(app).client<Knex>();
  const fresh = await receive(w, item, 5, { batchNo: 'L-NEW' });
  expect(fresh.reply.status).toBe(200);
  const lot = await knex('batches').where({ item_code: item, name: 'L-NEW' }).first();
  expect(day(lot.expiry_date)).toBe(plus(30));
  const given = await receive(w, item, 5, { batchNo: 'L-GIVEN', manufacturingDate: plus(-10), expiryDate: plus(20) });
  expect(given.reply.status).toBe(200);
  expect(day((await knex('batches').where({ item_code: item, name: 'L-GIVEN' }).first()).expiry_date)).toBe(plus(20));
  expect(
    refusal((await receive(w, item, 1, { batchNo: 'L-BAD', manufacturingDate: plus(5), expiryDate: plus(2) })).reply),
  ).toBe('ACCOUNTING_STOCK_BATCH_DATES');
  // A lot already past its date cannot be received today.
  expect(
    refusal((await receive(w, item, 1, { batchNo: 'L-OLD', manufacturingDate: plus(-60), expiryDate: plus(-3) })).reply),
  ).toBe('ACCOUNTING_STOCK_BATCH_EXPIRED');
});

test('an expired lot goes out on a disposal and a transfer, not on an issue for own use, a return or a receipt; a switched-off lot goes nowhere', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w, { hasBatchNo: true, hasExpiryDate: true, shelfLifeInDays: 30 });
  // The lot was received in the past with a date that is now behind us (a back-dated post: the voucher of the system).
  const old = plus(-90);
  await postLedger(app, `old-${mark}`, old, [
    { itemCode: item, warehouse: w.warehouse, actualQty: 20, incomingRate: 100, batchNo: 'SD-OLD', manufacturingDate: plus(-100, old), expiryDate: plus(-18) },
  ], { expired: 'allow' });
  const knex = await connectionOf(app).client<Knex>();
  expect(day((await knex('batches').where({ item_code: item, name: 'SD-OLD' }).first()).expiry_date)).toBe(plus(-18));

  const lines = (type: string): Line[] =>
    type === 'transfer'
      ? [{ itemCode: item, qty: 2, sWarehouse: w.warehouse, tWarehouse: w.other, batchNo: 'SD-OLD' }]
      : [{ itemCode: item, qty: 2, sWarehouse: w.warehouse, batchNo: 'SD-OLD' }];
  // Own use: refused. The reason carries the day it expired.
  const own = await submit(w, 'issue', lines('issue'));
  expect(refusal(own.reply)).toBe('ACCOUNTING_STOCK_BATCH_EXPIRED');
  // A transfer and a disposal take it.
  expect((await submit(w, 'transfer', lines('transfer'))).reply.status).toBe(200);
  expect((await submit(w, 'disposal', lines('disposal'))).reply.status).toBe(200);
  // A return to the supplier is the default of a voucher that says nothing: refused.
  expect(
    await code(postLedger(app, `ret-${mark}`, today, [{ itemCode: item, warehouse: w.warehouse, actualQty: -1, batchNo: 'SD-OLD' }])),
  ).toBe('ACCOUNTING_STOCK_BATCH_EXPIRED');
  // A lot that is switched off is refused on every voucher, a disposal too.
  await knex('batches').where({ item_code: item, name: 'SD-OLD' }).update({ active: false });
  expect(refusal((await submit(w, 'disposal', lines('disposal'))).reply)).toBe('ACCOUNTING_STOCK_BATCH_DISABLED');
  expect(refusal((await submit(w, 'transfer', lines('transfer'))).reply)).toBe('ACCOUNTING_STOCK_BATCH_DISABLED');
});

test('the lot that expires first is suggested; an item priced by lot gets none, and an expired or switched-off lot is never offered', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w, { hasBatchNo: true, hasExpiryDate: true, shelfLifeInDays: 30 });
  const specific = await newItem(w, { hasBatchNo: true, valuationMethod: 'Specific Identification' });
  const plain = await newItem(w);
  const old = plus(-40);
  await postLedger(app, `fefo-${mark}`, old, [
    { itemCode: item, warehouse: w.warehouse, actualQty: 10, incomingRate: 100, batchNo: 'F-LATE', expiryDate: plus(60) },
    { itemCode: item, warehouse: w.warehouse, actualQty: 30, incomingRate: 100, batchNo: 'F-SOON', expiryDate: plus(5) },
    { itemCode: item, warehouse: w.warehouse, actualQty: 7, incomingRate: 100, batchNo: 'F-DEAD', expiryDate: plus(-2) },
    { itemCode: item, warehouse: w.warehouse, actualQty: 9, incomingRate: 100, batchNo: 'F-OFF', expiryDate: plus(1) },
    { itemCode: specific, warehouse: w.warehouse, actualQty: 3, incomingRate: 100, batchNo: 'SI-1' },
  ], { expired: 'allow' });
  const knex = await connectionOf(app).client<Knex>();
  await knex('batches').where({ item_code: item, name: 'F-OFF' }).update({ active: false });
  const reply = await call(
    w.admin,
    '/stock/batch-expiry/suggest',
    send({
      warehouse: w.warehouse,
      lines: [
        { itemCode: item, qty: 44 },
        { itemCode: specific, qty: 1 },
        { itemCode: plain, qty: 1 },
        { itemCode: item, qty: 50 },
      ],
    }),
  );
  expect(reply.status).toBe(200);
  const rows = reply.body.data as unknown as { picks: { batchNo: string; qty: number }[]; short: number; skipped: string | null }[];
  expect(rows[0]!.picks.map((pick) => [pick.batchNo, pick.qty])).toEqual([['F-SOON', 30], ['F-LATE', 10]]);
  expect(rows[0]!.short).toBe(4);
  expect(rows[1]).toMatchObject({ skipped: 'specific', picks: [] });
  expect(rows[2]).toMatchObject({ skipped: 'notBatch', picks: [] });
  // The expired lots of a warehouse, for the disposal voucher.
  const expired = await call(w.admin, `/stock/batch-expiry/expired?warehouse=${w.warehouse}`);
  expect((expired.body.data as unknown as Row[]).filter((row) => row.itemCode === item).map((row) => row.batchNo)).toEqual(['F-DEAD']);
});

test('the reports: the lots of an item with their hints, the balance by lot, the expiry strip, the trace of a lot and of a serial', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w, { hasBatchNo: true, hasExpiryDate: true, shelfLifeInDays: 30, hasSerialNo: true });
  const old = plus(-40);
  await postLedger(app, `rep-${mark}`, old, [
    { itemCode: item, warehouse: w.warehouse, actualQty: 2, incomingRate: 100, batchNo: 'R-DEAD', expiryDate: plus(-1), serialNos: ['R1', 'R2'] },
    { itemCode: item, warehouse: w.warehouse, actualQty: 1, incomingRate: 100, batchNo: 'R-SOON', expiryDate: plus(12), serialNos: ['R3'] },
  ], { expired: 'allow' });
  expect(
    (await submit(w, 'disposal', [{ itemCode: item, qty: 1, sWarehouse: w.warehouse, batchNo: 'R-DEAD', serialNo: 'R1' }])).reply.status,
  ).toBe(200);
  expect(
    (await submit(w, 'transfer', [{ itemCode: item, qty: 1, sWarehouse: w.warehouse, tWarehouse: w.other, batchNo: 'R-SOON', serialNo: 'R3' }])).reply
      .status,
  ).toBe(200);

  const lots = await call(w.admin, `/stock/trace/batches?itemCode=${item}`);
  expect(lots.status).toBe(200);
  const data = lots.body.data as unknown as { rows: Row[]; hints: { expired: Row | null; soon: Row | null } };
  expect(data.rows.map((row) => [row.batchNo, row.qty])).toEqual([['R-DEAD', 1], ['R-SOON', 1]]);
  expect(data.hints.expired).toMatchObject({ qty: 1, lots: 1 });
  expect(data.hints.soon).toMatchObject({ batchNo: 'R-SOON', daysLeft: 12 });

  const balance = await call(w.admin, `/stock/trace/batch-balance?itemCode=${item}&from=${old}&to=${today}`);
  const rows = (balance.body.data as unknown as { rows: Row[]; showExpiry: boolean }).rows;
  expect(rows.map((row) => [row.batchNo, row.warehouse === w.other ? 'B' : 'A', row.opening, row.qtyIn, row.qtyOut, row.closing])).toEqual([
    ['R-DEAD', 'A', 0, 2, 1, 1],
    ['R-SOON', 'A', 0, 1, 1, 0 + 0],
    ['R-SOON', 'B', 0, 1, 0, 1],
  ].filter((row) => row[5] !== 0));

  const strip = await call(w.admin, `/stock/trace/expiry?itemCode=${item}`);
  const expiry = strip.body.data as unknown as { rows: Row[]; counts: Row };
  expect(expiry.rows.map((row) => [row.batchNo, row.todo])).toEqual([['R-DEAD', 'dispose'], ['R-SOON', expect.any(String)]]);

  const trace = await call(w.admin, `/stock/trace/trace?itemCode=${item}&batchNo=R-SOON&direction=both`);
  const traced = trace.body.data as unknown as { found: boolean; summary: Row; rows: Row[]; salesHook: string };
  expect(traced).toMatchObject({ found: true, salesHook: 'deliveryNote' });
  expect(traced.summary).toMatchObject({ received: 1, issued: 0, remaining: 1 });
  // Two legs of one transfer share an instant, so only the first step is fixed: the receipt, then a transfer's two legs.
  expect(traced.rows.map((row) => row.step).sort()).toEqual(['in', 'in', 'out']);
  expect(traced.rows[0]).toMatchObject({ step: 'in' });
  const back = await call(w.admin, `/stock/trace/trace?itemCode=${item}&batchNo=R-SOON&direction=back`);
  expect((back.body.data as unknown as { rows: Row[] }).rows.every((row) => row.step === 'in')).toBe(true);
  expect((await call(w.admin, `/stock/trace/trace?itemCode=${item}`)).status).toBe(400);
  const serial = await call(w.admin, `/stock/trace/trace?serialNo=r3`);
  expect((serial.body.data as unknown as { rows: Row[] }).rows).toHaveLength(3);

  const book = await call(w.admin, `/stock/trace/serial-ledger?itemCode=${item}`);
  const ledger = book.body.data as unknown as { rows: Row[]; summary: Row };
  expect(ledger.rows.filter((row) => row.serialNo === 'R3').map((row) => row.qty)).toEqual([1, -1, 1]);
  expect(ledger.summary).toMatchObject({ Active: 2, Consumed: 1 });
});

test('a switch that part of the data uses will not go off; the paths of a switch that is off answer 404 to everyone; the rest need a person with a right', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  // Serials are in stock in this world: the switch says why it will not go off.
  const state = await call(w.admin, '/features/settings');
  const version = (state.body.data as unknown as { version: number }).version;
  const off = await call(w.admin, '/features/settings', send({ version, disabled: ['serialNumbers', 'batchExpiry'] }, 'PUT'));
  expect(off.status).toBeGreaterThanOrEqual(400);
  const text = JSON.stringify(off.body);
  expect(text).toContain('SERIALS_IN_STOCK');
  expect(text).toContain('SERIAL_ITEMS');
  expect(text).toContain('EXPIRY_LOTS');

  const url = '/stock/trace/batch-balance';
  expect((await call(w.stranger, url)).status).toBe(403);
  expect((await call(w.stranger, '/stock/serials/overview?itemCode=x')).status).toBe(403);
  const anonymous = await testApp.fetch(new Request(`http://localhost${testApp.publicBasePath}/api${url}`, { headers: { origin: 'http://localhost' } }));
  expect(anonymous.status).toBe(401);
  // The next lot and serial numbers come from the numbering page, for a person who may read the ledger.
  expect((await call(w.stranger, '/stock/lots/next')).status).toBe(403);
  const lots = await testApp.fetch(new Request(`http://localhost${testApp.publicBasePath}/api/stock/lots/next`, { headers: { origin: 'http://localhost' } }));
  expect(lots.status).toBe(401);
  const next = await call(w.admin, '/stock/lots/next');
  expect(next.status).toBe(200);
  expect(next.body.data).toMatchObject({ batch: expect.stringMatching(/^LO\d{5}$/u), serialNo: expect.stringMatching(/^SR\d{5}$/u) });
  // The three switches off: their paths are gone, the lot reports of the core stay.
  await switches(app, []);
  for (const gone of ['/stock/trace/trace?batchNo=a&itemCode=b', '/stock/trace/expiry', '/stock/trace/serial-ledger?itemCode=b', '/stock/serials/overview?itemCode=b'])
    expect((await call(w.admin, gone)).status).toBe(404);
  expect((await call(w.admin, `${url}`)).status).toBe(200);
  expect((await call(w.admin, `/stock/batch-expiry/suggest`, send({ warehouse: w.warehouse, lines: [{ itemCode: 'x', qty: 1 }] }))).status).toBe(404);
  await switches(app, KEYS);
});

test('a blank install already has the disposal type, standard and marked as one that throws goods away', async ({ app, testApp }) => {
  await world(app, testApp);
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('stock_entry_types').where({ id: 'stock-entry-type-disposal' }).first('name', 'purpose', 'is_disposal', 'is_standard', 'active');
  expect(row).toBeTruthy();
  expect(row).toMatchObject({ name: 'Xuất huỷ hàng hỏng', purpose: 'materialIssue' });
  expect([true, 1]).toContain(row.is_disposal);
  expect([true, 1]).toContain(row.is_standard);
});
