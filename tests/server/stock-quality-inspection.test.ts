// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { stockReportWorkbook } from '../../server/stock/reports-excel.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { anonymous, call, connectionOf, create, send, step, type Row } from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  makeOrder,
  makeReceipt,
  receiptLines,
  stockRows,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * K57c, quality inspection (docs/design/kho-ui-k57.md, mục 7; k7 part A): the gate on a purchase receipt, a purchase invoice that moves stock and
 * a stock entry, the inspection and its readings, the three boxes of Thiết lập kho, the report, the switch, the permissions, and Kế toán on and off.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});

let built: Promise<World> | undefined;
const world = (app: Application, testApp: Parameters<typeof buildWorld>[1]): Promise<World> => {
  built ??= buildWorld(app, testApp, 'vn_tt99_2025');
  return built;
};

async function switchOn(app: Application, on: boolean): Promise<void> {
  const query = connectionOf(app).query;
  const values = {
    disabled: '[]',
    enabled: JSON.stringify(on ? ['foreignCurrency', 'qualityInspection'] : ['foreignCurrency']),
    version: Date.now() % 1_000_000_000,
    updatedAt: new Date(),
  };
  const row = await query.selectFrom('featureToggles').select(['id']).where('id', '=', 'main').execute();
  if (row.length) await query.updateTable('featureToggles').set(values).where('id', '=', 'main').execute();
  else await query.insertInto('featureToggles').values({ id: 'main', ...values }).execute();
}

async function setting(app: Application, values: Row): Promise<void> {
  const knex = await connectionOf(app).client<Knex>();
  const snake = Object.fromEntries(Object.entries(values).map(([key, value]) => [key.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`), value]));
  const updated = await knex('stock_settings').where({ id: 'main' }).update(snake);
  if (!updated) await knex('stock_settings').insert({ id: 'main', ...snake });
}

const settingsDefault = { actionIfQualityInspectionIsNotSubmitted: 'Stop', actionIfQualityInspectionIsRejected: 'Stop', allowToMakeQualityInspectionAfterPurchaseOrDelivery: false };

/** A template of two parameters: moisture (a number, 0 to 7,5) and smell (a word). */
async function makeTemplate(w: World): Promise<string> {
  const mark = randomUUID().slice(0, 6);
  const group = await create(w.admin, 'qualityInspectionParameterGroup', { name: `Hạt ${mark}` });
  const moisture = await create(w.admin, 'qualityInspectionParameter', { name: `Độ ẩm ${mark}`, parameterGroup: group });
  const smell = await create(w.admin, 'qualityInspectionParameter', { name: `Mùi ${mark}`, parameterGroup: group });
  return create(w.admin, 'qualityInspectionTemplate', { name: `Cacao ${mark}` }, {
    lines: {
      parameters: [
        { values: { specification: moisture, numeric: true, minValue: 0, maxValue: 7.5 } },
        { values: { specification: smell, numeric: false, value: 'Chua nhẹ' } },
      ],
    },
  });
}

const inspectedItem = (w: World, template: string, extra: Row = {}) =>
  create(w.admin, 'item', {
    name: `Cacao ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    inspectionRequiredBeforePurchase: true,
    qualityInspectionTemplate: template,
    ...extra,
  });

const plainItem = (w: World) => create(w.admin, 'item', { name: `Túi ${randomUUID().slice(0, 8)}`, uom: w.uom, itemGroup: w.itemGroup });

/** A receipt of the items (approved orders), left as a draft. */
async function draftReceipt(app: Application, w: World, rows: { itemCode: string; qty: number; extra?: Row }[]): Promise<string> {
  const order = await makeOrder(w, rows.map((row) => ({ itemCode: row.itemCode, qty: row.qty, rate: 100 })));
  await approve(w, 'purchaseOrder', order);
  return makeReceipt(app, w, order, rows.map((row, from) => ({ from, itemCode: row.itemCode, qty: row.qty, ...row.extra })));
}

const inspect = (w: World, receipt: string, itemCode: string, extra: Row = {}) =>
  call(w.admin, '/documents/qualityInspection/records', send({ values: { referenceType: 'purchaseReceipt', referenceName: receipt, itemCode, ...extra } }));

const readingsOf = (app: Application, id: string): Promise<Row[]> =>
  connectionOf(app).query.selectFrom('qualityInspectionReadings').selectAll().where('documentId', '=', id).orderBy('sort').execute<Row>();

/** Types the readings of an inspection: the moisture samples and the smell. */
async function read(app: Application, w: World, id: string, moisture: string[], smell = 'Chua nhẹ') {
  const rows = await readingsOf(app, id);
  const lines = rows.map((row, at) => {
    const values: Row = { ...row };
    delete values.id;
    delete values.documentId;
    delete values.sort;
    for (const key of Object.keys(values)) if (values[key] === null) delete values[key];
    if (at === 0) moisture.forEach((value, index) => (values[`reading${index + 1}`] = value));
    else values.readingValue = smell;
    return { values };
  });
  const done = await call(w.admin, `/documents/qualityInspection/records/${id}`, send({ lines: { readings: lines } }, 'PATCH'));
  if (done.status !== 200 && process.env.QI_DEBUG) console.log('READ', JSON.stringify(done.body.error), JSON.stringify(lines[0]));
  return done;
}

const record = async (app: Application, table: string, id: string) =>
  connectionOf(app).query.selectFrom(table).selectAll().where('id', '=', id).executeTakeFirstOrThrow<Row>();

async function passed(app: Application, w: World, receipt: string, itemCode: string, moisture = ['7,1', '7,4', '7,2']) {
  const made = await inspect(w, receipt, itemCode);
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  expect((await read(app, w, id, moisture)).status).toBe(200);
  expect((await step(w.admin, 'qualityInspection', id, 'submit')).status).toBe(200);
  return id;
}

test('switched off, the inspection answers nothing and the item flags are not kept', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  expect((await call(w.admin, '/stock/quality/summary')).status).toBe(404);
  const closed = await call(w.admin, '/stock/quality/summary');
  expect(closed.body.error?.reason).toBe('FEATURE_OFF');
  expect((await call(w.admin, '/documents/qualityInspection/records')).status).toBe(404);
  expect((await call(w.admin, '/documents/qualityInspectionTemplate/records')).status).toBe(404);
  const refused = await call(w.admin, '/documents/item/records', send({ values: { name: `Hàng ${randomUUID().slice(0, 6)}`, uom: w.uom, itemGroup: w.itemGroup, inspectionRequiredBeforePurchase: true } }));
  expect(refused.status).toBe(400);
});

test('a receipt waits for the inspection of the row, which reads the template and writes its number on the row', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  await setting(app, settingsDefault);
  const template = await makeTemplate(w);
  const cacao = await inspectedItem(w, template);
  const bag = await plainItem(w);
  const receipt = await draftReceipt(app, w, [{ itemCode: cacao, qty: 200 }, { itemCode: bag, qty: 3000 }]);

  const waiting = await step(w.admin, 'purchaseReceipt', receipt, 'submit');
  expect(waiting.status).toBe(400);
  expect(waiting.body.error?.reason).toBe('ACCOUNTING_QI_REQUIRED');
  expect(waiting.body.error?.fieldViolations?.[0]?.field).toBe('lines.items.0.qualityInspection');

  const state = await call(w.admin, `/stock/quality/voucher?type=purchaseReceipt&id=${receipt}`);
  expect(state.status).toBe(200);
  const rows = (state.body.data as unknown as { rows: { required: boolean; problems: { kind: string }[] }[]; counts: Row }).rows;
  expect(rows.map((row) => row.required)).toEqual([true, false]);
  expect(rows[0]!.problems.map((one) => one.kind)).toEqual(['required']);

  const made = await inspect(w, receipt, cacao);
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  const draft = await record(app, 'qualityInspections', id);
  expect(String(draft.number)).toMatch(/^KN-\d{4}-\d{5}$/u);
  const lines = await receiptLines(app, receipt);
  expect(draft.referenceNumber).toBe((await record(app, 'purchaseReceipts', receipt)).number);
  expect(draft.childRowReference).toBe(lines[0]!.id);
  expect(draft.qualityInspectionTemplate).toBe(template);
  expect(draft.inspectionType).toBe('Incoming');
  expect(draft.inspectedBy).toBeTruthy();
  expect((await readingsOf(app, id)).length).toBe(2);
  // ERPNext: a row with no reading is rejected until it is read.
  expect(draft.inspectionStatus).toBe('Rejected');

  // A second inspection of the only row of the item is refused.
  const again = await inspect(w, receipt, cacao);
  expect(again.status).toBe(400);
  expect(again.body.error?.reason).toBe('ACCOUNTING_QI_ROWS_TAKEN');

  // Stop (the default): an inspection that is not approved holds the receipt, and does not yet mark the row.
  const notApproved = await step(w.admin, 'purchaseReceipt', receipt, 'submit');
  expect(notApproved.body.error?.reason).toBe('ACCOUNTING_QI_NOT_SUBMITTED');
  expect((await receiptLines(app, receipt))[0]!.quality_inspection).toBeNull();

  expect((await read(app, w, id, ['7,1', '7,4', '7,2'])).status).toBe(200);
  const accepted = await record(app, 'qualityInspections', id);
  expect(accepted.inspectionStatus).toBe('Accepted');
  expect((await readingsOf(app, id)).map((row) => row.status)).toEqual(['Accepted', 'Accepted']);
  expect((await step(w.admin, 'qualityInspection', id, 'submit')).status).toBe(200);
  expect((await receiptLines(app, receipt))[0]!.quality_inspection).toBe(id);

  await approve(w, 'purchaseReceipt', receipt);
});

test('an inspection that did not pass holds the receipt under Stop and lets it through under Warn; rejected goods stay out of the stock', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  await setting(app, settingsDefault);
  const template = await makeTemplate(w);
  const cacao = await inspectedItem(w, template);
  const receipt = await draftReceipt(app, w, [{ itemCode: cacao, qty: 200, extra: { rejectedQty: 40, rejectedReason: 'Độ ẩm quá 7,5%' } }]);
  const id = await passed(app, w, receipt, cacao, ['7,1', '7,4', '8,2']);
  expect((await record(app, 'qualityInspections', id)).inspectionStatus).toBe('Rejected');
  expect((await readingsOf(app, id)).map((row) => row.status)).toEqual(['Rejected', 'Accepted']);

  const stopped = await step(w.admin, 'purchaseReceipt', receipt, 'submit');
  expect(stopped.status).toBe(400);
  expect(stopped.body.error?.reason).toBe('ACCOUNTING_QI_REJECTED');

  await setting(app, { actionIfQualityInspectionIsRejected: 'Warn' });
  await approve(w, 'purchaseReceipt', receipt);
  // Only what was accepted enters the stock: 200 of the 240 received.
  expect(await stockRows(app, receipt)).toEqual(['200 x 100']);
  await setting(app, settingsDefault);
});

test('a draft inspection passes under Warn, and with inspections allowed after the voucher no row is held', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  const template = await makeTemplate(w);
  const cacao = await inspectedItem(w, template);

  await setting(app, { ...settingsDefault, actionIfQualityInspectionIsNotSubmitted: 'Warn', actionIfQualityInspectionIsRejected: 'Warn' });
  const warned = await draftReceipt(app, w, [{ itemCode: cacao, qty: 10 }]);
  const draft = await inspect(w, warned, cacao);
  expect(draft.status).toBe(201);
  // Warn: the number is written on the row when the inspection is saved, not when it is approved.
  expect((await receiptLines(app, warned))[0]!.quality_inspection).toBe(draft.body.data!.id);
  await approve(w, 'purchaseReceipt', warned);

  await setting(app, { ...settingsDefault, allowToMakeQualityInspectionAfterPurchaseOrDelivery: true });
  const after = await draftReceipt(app, w, [{ itemCode: cacao, qty: 5 }]);
  await approve(w, 'purchaseReceipt', after);
  // An inspection may follow the approved receipt.
  expect((await inspect(w, after, cacao)).status).toBe(201);

  // Without that box an item that is not inspected needs no inspection.
  await setting(app, settingsDefault);
  const bag = await plainItem(w);
  const none = await draftReceipt(app, w, [{ itemCode: bag, qty: 5 }]);
  const refused = await inspect(w, none, bag);
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe('ACCOUNTING_QI_NOT_REQUIRED');
});

test('an inspection cannot be cancelled while an approved receipt holds it, and cancelling it frees the row', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  await setting(app, settingsDefault);
  const template = await makeTemplate(w);
  const cacao = await inspectedItem(w, template);
  const receipt = await draftReceipt(app, w, [{ itemCode: cacao, qty: 20 }]);
  const id = await passed(app, w, receipt, cacao);
  await approve(w, 'purchaseReceipt', receipt);

  const held = await step(w.admin, 'qualityInspection', id, 'cancel');
  expect(held.status).toBe(400);
  expect(held.body.error?.reason).toBe('ACCOUNTING_QI_IN_USE');

  expect((await step(w.admin, 'purchaseReceipt', receipt, 'cancel')).status).toBe(200);
  expect((await step(w.admin, 'qualityInspection', id, 'cancel')).status).toBe(200);
  expect((await receiptLines(app, receipt))[0]!.quality_inspection).toBeNull();
  // The row is free for another inspection.
  expect((await inspect(w, receipt, cacao)).status).toBe(201);
});

test('a purchase invoice is held only when it moves stock; a stock entry only when it says so', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  await setting(app, settingsDefault);
  const template = await makeTemplate(w);
  const cacao = await inspectedItem(w, template);
  const invoice = async (updateStock: boolean) => {
    const made = await call(
      w.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: { supplier: w.supplier, postingDate: today, updateStock, billNo: `HD-${randomUUID().slice(0, 6)}`, billDate: today },
        lines: { items: [{ values: { itemCode: cacao, qty: 2, rate: 100, warehouse: w.warehouse } }] },
      }),
    );
    expect(made.status).toBe(201);
    return made.body.data!.id;
  };
  const moving = await invoice(true);
  const held = await step(w.admin, 'purchaseInvoice', moving, 'submit');
  expect(held.status).toBe(400);
  expect(held.body.error?.reason).toBe('ACCOUNTING_QI_REQUIRED');
  const made = await call(
    w.admin,
    '/documents/qualityInspection/records',
    send({ values: { referenceType: 'purchaseInvoice', referenceName: moving, itemCode: cacao } }),
  );
  expect(made.status).toBe(201);

  const entry = async (inspectionRequired: boolean) => {
    const reply = await call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: { stockEntryType: 'stock-entry-type-receipt', postingDate: today, inspectionRequired },
        lines: { items: [{ values: { itemCode: cacao, tWarehouse: w.warehouse, qty: 4, basicRate: 100 } }] },
      }),
    );
    expect({ status: reply.status, error: reply.body.error }).toEqual({ status: 201, error: undefined });
    return reply.body.data!.id;
  };
  const free = await entry(false);
  expect((await step(w.admin, 'stockEntry', free, 'submit')).status).toBe(200);
  const inspected = await entry(true);
  const stopped = await step(w.admin, 'stockEntry', inspected, 'submit');
  expect(stopped.status).toBe(400);
  expect(stopped.body.error?.reason).toBe('ACCOUNTING_QI_REQUIRED');
  const qi = await call(
    w.admin,
    '/documents/qualityInspection/records',
    send({ values: { referenceType: 'stockEntry', referenceName: inspected, itemCode: cacao } }),
  );
  expect(qi.status).toBe(201);
  expect((await readingsOf(app, qi.body.data!.id)).length).toBe(2);
  expect((await record(app, 'qualityInspections', qi.body.data!.id)).inspectionType).toBe('Incoming');
  expect((await read(app, w, qi.body.data!.id, ['7,1'])).status).toBe(200);
  expect((await step(w.admin, 'qualityInspection', qi.body.data!.id, 'submit')).status).toBe(200);
  expect((await step(w.admin, 'stockEntry', inspected, 'submit')).status).toBe(200);
});

test('the sample size and the status of every reading are needed to approve', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  await setting(app, settingsDefault);
  const template = await makeTemplate(w);
  const cacao = await inspectedItem(w, template);
  const receipt = await draftReceipt(app, w, [{ itemCode: cacao, qty: 20 }]);
  const made = await inspect(w, receipt, cacao, { sampleSize: 0 });
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  const zero = await step(w.admin, 'qualityInspection', id, 'submit');
  expect(zero.status).toBe(400);
  expect(zero.body.error?.reason).toBe('ACCOUNTING_QI_SAMPLE_SIZE');
  const typed = await read(app, w, id, ['7,1', 'abc']);
  expect(typed.status).toBe(400);
  expect(typed.body.error?.reason).toBe('ACCOUNTING_QI_READING_FORMAT');
});

test('the work goes the same with Kế toán off, and posts no entry of its own', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  await setting(app, settingsDefault);
  await books(app, true, w.admin);
  try {
    const template = await makeTemplate(w);
    const cacao = await inspectedItem(w, template);
    const receipt = await draftReceipt(app, w, [{ itemCode: cacao, qty: 30 }]);
    expect((await step(w.admin, 'purchaseReceipt', receipt, 'submit')).body.error?.reason).toBe('ACCOUNTING_QI_REQUIRED');
    const id = await passed(app, w, receipt, cacao);
    await approve(w, 'purchaseReceipt', receipt);
    const knex = await connectionOf(app).client<Knex>();
    const entries = (await knex('gl_entries').where({ voucher_no: id }).count({ count: '*' }).first()) as { count: number | string };
    expect(Number(entries.count)).toBe(0);
    expect((await call(w.admin, '/stock/quality/summary')).status).toBe(200);
  } finally {
    await books(app, false, w.admin);
  }
});

test('the report lists the approved inspections of the period with the counts', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  await setting(app, settingsDefault);
  const template = await makeTemplate(w);
  const cacao = await inspectedItem(w, template);
  const good = await draftReceipt(app, w, [{ itemCode: cacao, qty: 20 }]);
  const bad = await draftReceipt(app, w, [{ itemCode: cacao, qty: 20 }]);
  const goodId = await passed(app, w, good, cacao);
  const badId = await passed(app, w, bad, cacao, ['9']);
  const report = await call(w.admin, `/stock/quality/summary?itemCode=${cacao}`);
  expect(report.status).toBe(200);
  const data = report.body.data as unknown as { rows: { id: string; inspectionStatus: string }[]; accepted: number; rejected: number };
  expect(data.rows.map((row) => row.id).sort()).toEqual([goodId, badId].sort());
  expect(data.accepted).toBe(1);
  expect(data.rejected).toBe(1);
  const only = await call(w.admin, `/stock/quality/summary?itemCode=${cacao}&result=Rejected`);
  expect((only.body.data as unknown as { rows: { id: string }[] }).rows.map((row) => row.id)).toEqual([badId]);
  expect((await call(w.admin, '/stock/quality/summary?from=2026-12-31&to=2026-01-01')).status).toBe(400);
  // The same rows as the file "Xuất Excel" writes: one line per approved check, with the result in words.
  const file = await stockReportWorkbook(connectionOf(app), 'quality', { itemCode: cacao, from: '2020-01-01', to: '2999-12-31' }, { items: null, warehouses: null }, 'vi');
  expect(file.rows).toBe(2);
  expect(file.name).toBe('stock-quality.xlsx');
});

test('only people who may see inspections read the report or make one', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await switchOn(app, true);
  expect((await anonymous(testApp, '/stock/quality/summary')).status).toBe(401);
  expect((await anonymous(testApp, '/stock/quality/voucher?type=purchaseReceipt&id=x')).status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/stock/quality/summary')).status).toBe(403);
  const cacao = await inspectedItem(w, await makeTemplate(w));
  const receipt = await draftReceipt(app, w, [{ itemCode: cacao, qty: 5 }]);
  // A voucher the person may not read is not found, as everywhere else.
  expect([403, 404]).toContain((await call(stranger, `/stock/quality/voucher?type=purchaseReceipt&id=${receipt}`)).status);
  const made = await call(stranger, '/documents/qualityInspection/records', send({ values: { referenceType: 'purchaseReceipt', referenceName: receipt, itemCode: cacao } }));
  expect(made.status).toBe(403);
});
