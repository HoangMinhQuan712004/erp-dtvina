// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { presetFor } from '../../server/company-type/presets.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * The switches of the workshop (.agents/rules/features.md, "Công tắc cho xưởng nhỏ") through the real routes: an invoice and a delivery
 * note with `salesTaxLocations` and `salesPos` off, the valuation method and the VAT method refused with the standard error, and the
 * blockers that keep a switch on.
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

const toggle = async (w: World, disabled: string[]) => {
  const state = (await call(w.admin, '/features/settings')).body
    .data as unknown as { version: number };
  const saved = await call(
    w.admin,
    '/features/settings',
    send({ version: state.version, disabled }, 'PUT'),
  );
  return saved;
};
const reasonOf = (reply: { status: number; body: { error?: { reason?: string } } }) => [
  reply.status,
  reply.body.error?.reason,
];

test('with the tax groups, places and counter payment off an invoice and a delivery note are made, approved and carry none of them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  expect((await toggle(w, [])).status).toBe(200);
  const customer = await create(w.admin, 'customer', { name: `Khách ${randomUUID().slice(0, 6)}` });
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
  });
  const order = await makeOrder(w, [{ itemCode: item, qty: 5, rate: 80_000 }]);
  await approve(w, 'purchaseOrder', order);
  await approve(w, 'purchaseReceipt', await makeReceipt(app, w, order, [{ itemCode: item, qty: 5 }]));
  const invoiceOf = (values: Row = {}, rows: Row = {}) =>
    call(
      w.admin,
      '/documents/salesInvoice/records',
      send({
        values: { customer, postingDate: today, dueDate: today, ...values },
        lines: { items: [{ values: { itemCode: item, qty: 1, rate: 100_000, ...rows } }], taxes: [] },
      }),
    );
  const noteOf = () =>
    call(
      w.admin,
      '/documents/deliveryNote/records',
      send({
        values: { customer, postingDate: today },
        lines: { items: [{ values: { itemCode: item, qty: 1, rate: 100_000, warehouse: w.warehouse } }], taxes: [] },
      }),
    );

  // On: the invoice and the note take the head office.
  const withPlace = await invoiceOf();
  expect(withPlace.status).toBe(201);
  const placed = await rowOf(app, 'salesInvoices', String(withPlace.body.data!.id));
  expect(placed.businessLocation).toBeTruthy();
  const placedNote = await noteOf();
  expect(placedNote.status).toBe(201);
  expect((await rowOf(app, 'deliveryNotes', String(placedNote.body.data!.id))).businessLocation).toBeTruthy();

  // Off: nothing is filled, the same invoice and note are made and approved.
  expect((await toggle(w, ['salesTaxLocations', 'salesPos'])).status).toBe(200);
  try {
    const made = await invoiceOf();
    expect({ status: made.status, error: made.body.error }).toEqual({ status: 201, error: undefined });
    const id = String(made.body.data!.id);
    await approve(w, 'salesInvoice', id);
    const row = await rowOf(app, 'salesInvoices', id);
    expect(row.businessLocation ?? null).toBeNull();
    expect(row.isPos ?? false).toBeFalsy();
    const line = await connectionOf(app)
      .query.selectFrom('salesInvoiceItems')
      .select(['taxIndustryGroup'])
      .where('documentId', '=', id)
      .executeTakeFirstOrThrow<Row>();
    expect(line.taxIndustryGroup ?? null).toBeNull();
    const note = await noteOf();
    expect({ status: note.status, error: note.body.error }).toEqual({ status: 201, error: undefined });
    await approve(w, 'deliveryNote', String(note.body.data!.id));
    expect((await rowOf(app, 'deliveryNotes', String(note.body.data!.id))).businessLocation ?? null).toBeNull();

    // The fields are not part of the invoice any more: a write that names one is refused.
    expect(reasonOf(await invoiceOf({ isPos: true }))).toEqual([400, 'FIELD_NOT_ALLOWED']);
    expect(reasonOf(await invoiceOf({ businessLocation: placed.businessLocation }))).toEqual([
      400,
      'FIELD_NOT_ALLOWED',
    ]);
    expect(reasonOf(await invoiceOf({}, { taxIndustryGroup: 'x' }))).toEqual([400, 'FIELD_NOT_ALLOWED']);
  } finally {
    expect((await toggle(w, [])).status).toBe(200);
  }
});

test('while closing the price by period is off the methods that wait for it are refused with the standard error', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  expect((await toggle(w, ['periodValuation'])).status).toBe(200);
  try {
    // Thiết lập kho: the default method (no stock row is needed to see the refusal: the switch is asked first).
    for (const method of ['Weighted Average (Period)', 'Standard Cost', 'Book Rate']) {
      const refused = await call(w.admin, '/settings/stock', send({ valuationMethod: method }, 'PUT'));
      expect([method, ...reasonOf(refused)].slice(1)).toEqual([400, 'ACCOUNTING_STOCK_PERIOD_VALUATION_OFF']);
    }
    // The company: counting stock at the end of the period.
    const periodic = await call(w.admin, '/accounting/company', send({ inventoryAccountingMethod: 'periodic' }, 'PUT'));
    expect(reasonOf(periodic)).toEqual([400, 'ACCOUNTING_STOCK_PERIOD_VALUATION_OFF']);
    expect((await rowOf(app, 'companies', 'main')).inventoryAccountingMethod).not.toBe('periodic');
  } finally {
    expect((await toggle(w, [])).status).toBe(200);
  }
  // On again: the gate is open (the refusal that follows, if any, is the old one about stock rows, never this one).
  const again = await call(w.admin, '/settings/stock', send({ valuationMethod: 'Weighted Average (Period)' }, 'PUT'));
  expect(again.body.error?.reason).not.toBe('ACCOUNTING_STOCK_PERIOD_VALUATION_OFF');
});

test('the company type picks a method without a close when closing the price by period is off', () => {
  const on = presetFor(['trade'], 'household', {});
  expect([on.valuationMethod, on.valuationMethods]).toEqual([
    'Weighted Average (Period)',
    ['Weighted Average (Period)'],
  ]);
  const off = presetFor(['trade'], 'household', { periodValuation: false });
  expect([off.valuationMethod, off.valuationMethods]).toEqual(['Moving Average', ['Moving Average']]);
  const company = presetFor(['trade'], 'company', { periodValuation: false });
  expect(company.valuationMethod).toBe('FIFO');
  expect(company.valuationMethods).not.toContain('Weighted Average (Period)');
  // A company that asked for the period one gets FIFO instead; the other answers stay.
  expect(
    presetFor(['trade'], 'company', { periodValuation: false, valuationMethod: 'Weighted Average (Period)' })
      .valuationMethod,
  ).toBe('FIFO');
  expect(
    presetFor(['trade'], 'company', { periodValuation: false, valuationMethod: 'Specific Identification' })
      .valuationMethod,
  ).toBe('Specific Identification');
  expect(presetFor(['trade'], 'company', { valuationMethod: 'Weighted Average (Period)' }).valuationMethod).toBe(
    'Weighted Average (Period)',
  );
});

test('the direct method of VAT keeps the tax groups on: the switch is blocked, and the method is refused while it is off', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  expect((await toggle(w, [])).status).toBe(200);
  const company = (set: Row) =>
    connectionOf(app).query.updateTable('companies').set(set).where('id', '=', 'main').execute();
  const kept = String((await rowOf(app, 'companies', 'main')).vatMethod);
  try {
    // Off while the company is on deduction, then the company may not move to direct.
    expect((await toggle(w, ['salesTaxLocations'])).status).toBe(200);
    const refused = await call(w.admin, '/accounting/company', send({ vatMethod: 'direct' }, 'PUT'));
    expect(reasonOf(refused)).toEqual([400, 'ACCOUNTING_COMPANY_VAT_DIRECT_NEEDS_TAX_GROUPS']);
    expect((await toggle(w, [])).status).toBe(200);
    // On: the company moves to direct, and now the switch cannot be turned off.
    const moved = await call(w.admin, '/accounting/company', send({ vatMethod: 'direct' }, 'PUT'));
    expect(moved.status).toBe(200);
    const item = (
      (await call(w.admin, '/features/settings')).body.data as unknown as {
        items: { key: string; blockers: { code: string }[] }[];
      }
    ).items.find((one) => one.key === 'salesTaxLocations')!;
    expect(item.blockers.map((blocker) => blocker.code)).toEqual(['VAT_DIRECT_IN_USE']);
    expect(reasonOf(await toggle(w, ['salesTaxLocations']))).toEqual([409, 'FEATURE_BLOCKED']);
  } finally {
    await company({ vatMethod: kept });
    expect((await toggle(w, [])).status).toBe(200);
  }
});
