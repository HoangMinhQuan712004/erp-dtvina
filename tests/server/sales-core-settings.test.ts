// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import {
  isBookRefusal,
  setupIncompleteReason,
} from '../../server/features/book-refusals.js';
import { FEATURES } from '../../server/features/manifest.js';
import { DocumentError } from '../../server/documents/values.js';
import { einvoiceProblem } from '../../server/sales/einvoice.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { buildWorld, today, type World } from './purchasing-cases.js';

/**
 * Bán hàng dot 0 (docs/design/ban-hang-fields/dot-0-nen.md): the two switches, the selling settings, the default numbering of
 * the three documents, the electronic invoice boxes and the refusal that says the company is not set up.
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

const feature = (key: string) => FEATURES.find((one) => one.key === key);

test('the two switches hang on Bán hàng and own their own types, paths and settings', () => {
  const quotes = feature('salesQuotes');
  const ordering = feature('salesOrdering');
  expect(quotes?.needs).toEqual(['sales']);
  expect(ordering?.needs).toEqual(['sales']);
  const sales = feature('sales');
  expect(sales?.types).toEqual(
    expect.arrayContaining(['quotation', 'salesOrder', 'deliveryNote']),
  );
  expect(sales?.typesNeeding?.quotation).toEqual(['salesQuotes']);
  expect(sales?.typesNeeding?.salesOrder).toEqual(['salesOrdering']);
  expect(sales?.typesNeeding?.deliveryNote).toEqual(['stock']);
  expect(quotes?.apiPaths).toContain('sales/quotations');
  expect(ordering?.apiPaths).toContain('sales/orders');
  // Turning a switch off hides the settings that only mean something with it.
  expect(quotes?.hiddenSettings?.selling).toContain(
    'allowOrderFromExpiredQuotation',
  );
  expect(ordering?.hiddenSettings?.selling).toEqual(
    expect.arrayContaining(['soRequired', 'allowAgainstMultiplePo']),
  );
});

test('the selling settings read their ERPNext defaults and save each box, with an audit row; 401 without a session, 403 without the permission', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const read = async () => {
    const reply = await call(w.admin, '/settings/selling');
    expect(reply.status).toBe(200);
    return reply.body.data as unknown as Row;
  };
  const before = await read();
  expect(before).toMatchObject({
    soRequired: false,
    dnRequired: false,
    maintainSameRate: false,
    allowMultipleItems: false,
    validateSellingPrice: false,
    allowNegativeRates: false,
    hideTaxId: false,
    maintainSameRateAction: 'block',
  });
  expect(Number(before.overDeliveryAllowance)).toBe(0);
  expect(Number(before.overBillingAllowance)).toBe(0);

  const values = {
    soRequired: true,
    dnRequired: true,
    skipDeliveryNoteForServiceItems: true,
    maintainSameRate: true,
    maintainSameRateAction: 'warn',
    allowMultipleItems: true,
    allowAgainstMultiplePo: true,
    validateSellingPrice: true,
    allowOrderFromExpiredQuotation: true,
    overDeliveryAllowance: 10,
    overBillingAllowance: 5,
    allowNegativeRates: true,
    fallbackToDefaultPriceList: true,
    hideTaxId: true,
  };
  const saved = await call(w.admin, '/settings/selling', send(values, 'PUT'));
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const after = await read();
  expect(after).toMatchObject({ ...values, overDeliveryAllowance: 10 });
  expect(Number(after.overBillingAllowance)).toBe(5);

  const trail = await connectionOf(app)
    .query.selectFrom('auditEvents')
    .select(['action'])
    .where('action', '=', 'settings.sellingUpdate')
    .execute<Row>();
  expect(trail.length).toBeGreaterThan(0);

  // The credit controller lives in Accounts Settings and is read and written through the selling group.
  const role = `r${randomUUID().slice(0, 6)}`;
  expect(
    (await call(w.admin, '/settings/selling', send({ creditController: role }, 'PUT')))
      .status,
  ).toBe(200);
  expect((await read()).creditController).toBe(role);

  // A percentage below 0 or an unknown box is refused.
  expect(
    (await call(w.admin, '/settings/selling', send({ overDeliveryAllowance: -1 }, 'PUT')))
      .status,
  ).toBe(400);

  expect((await anonymous(testApp, '/settings/selling')).status).toBe(401);

  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const password = 'Member-test-123!';
  const made = await call(
    w.admin,
    '/users',
    send({
      name: `u${tag}`,
      username: `u${tag}`,
      email: `u${tag}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  const stranger = await signIn(testApp, { username: `u${tag}`, password });
  const denied = await call(
    stranger,
    '/settings/selling',
    send({ soRequired: false }, 'PUT'),
  );
  expect(denied.status).toBe(403);
  const unchanged = await read();
  expect(unchanged.soRequired).toBe(true);

  // Put the defaults back for the files that run after this one.
  await call(
    w.admin,
    '/settings/selling',
    send(
      {
        soRequired: false,
        dnRequired: false,
        skipDeliveryNoteForServiceItems: false,
        maintainSameRate: false,
        maintainSameRateAction: 'block',
        allowMultipleItems: false,
        allowAgainstMultiplePo: false,
        validateSellingPrice: false,
        allowOrderFromExpiredQuotation: false,
        overDeliveryAllowance: 0,
        overBillingAllowance: 0,
        allowNegativeRates: false,
        fallbackToDefaultPriceList: false,
        hideTaxId: false,
        creditController: null,
      },
      'PUT',
    ),
  );
});

test('the three documents are numbered BG, DBH and PGH by default and show on the numbering page', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const types = (await call(w.admin, '/numbering/types')).body
    .data as unknown as { type: string }[];
  const keys = new Set(types.map((one) => one.type));
  for (const key of ['quotation', 'salesOrder', 'deliveryNote'])
    expect(keys.has(key)).toBe(true);
  for (const [type, prefix] of [
    ['quotation', 'BG-'],
    ['salesOrder', 'DBH-'],
    ['deliveryNote', 'PGH-'],
  ] as const) {
    const state = await call(w.admin, `/numbering/types/${type}`);
    expect(state.status).toBe(200);
    const series = state.body.data!.series as unknown as { next: string }[];
    expect(series[0]?.next).toMatch(new RegExp(`^${prefix}`, 'u'));
  }
});

test('the electronic invoice boxes: template, series and number are checked against the law; the tax mode follows the company', async ({
  app,
  testApp,
}) => {
  // The rules, one by one (tt91-2026.txt:42-43, :310-338; nd254-2026.txt:577).
  expect(einvoiceProblem({})).toBeNull();
  expect(
    einvoiceProblem({
      einvoiceTemplateCode: '1',
      einvoiceSeries: 'C26TAA',
      einvoiceNumber: '1',
    }),
  ).toBeNull();
  expect(einvoiceProblem({ einvoiceTemplateCode: '0' })?.field).toBe(
    'einvoiceTemplateCode',
  );
  expect(einvoiceProblem({ einvoiceTemplateCode: '12' })?.field).toBe(
    'einvoiceTemplateCode',
  );
  expect(
    einvoiceProblem({
      einvoiceTemplateCode: '1',
      einvoiceSeries: 'X26TAA',
      einvoiceNumber: '1',
    })?.field,
  ).toBe('einvoiceSeries');
  expect(
    einvoiceProblem({
      einvoiceTemplateCode: '1',
      einvoiceSeries: 'C26ZAA',
      einvoiceNumber: '1',
    })?.field,
  ).toBe('einvoiceSeries');
  expect(
    einvoiceProblem({
      einvoiceTemplateCode: '1',
      einvoiceSeries: 'C26TAA',
      einvoiceNumber: '123456789',
    })?.field,
  ).toBe('einvoiceNumber');
  expect(
    einvoiceProblem({
      einvoiceTemplateCode: '1',
      einvoiceSeries: 'C26TAA',
      einvoiceNumber: '0',
    })?.field,
  ).toBe('einvoiceNumber');
  expect(einvoiceProblem({ einvoiceNumber: '7' })?.field).toBeDefined();

  // Through the API.
  const w = await worldOf(app, testApp);
  const customer = await create(w.admin, 'customer', {
    name: `Khách ${randomUUID().slice(0, 6)}`,
  });
  const bad = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: {
        customer,
        postingDate: today,
        dueDate: today,
        einvoiceTemplateCode: '1',
        einvoiceSeries: 'bad',
        einvoiceNumber: '1',
      },
    }),
  );
  expect(bad.status).toBe(400);
  expect(bad.body.error?.reason).toBe('INVALID_VALUE');
  const item = await create(w.admin, 'item', {
    name: `Dịch vụ ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const good = await create(
    w.admin,
    'salesInvoice',
    {
      customer,
      postingDate: today,
      dueDate: today,
      einvoiceTemplateCode: '1',
      einvoiceSeries: 'C26TAA',
      einvoiceNumber: '1',
    },
    {
      lines: {
        items: [{ values: { itemCode: item, qty: 1, rate: 1000 } }],
        taxes: [],
      },
    },
  );
  const row = await connectionOf(app)
    .query.selectFrom('salesInvoices')
    .select(['taxMode', 'einvoiceStatus', 'einvoiceSeries'])
    .where('id', '=', good)
    .executeTakeFirst<Row>();
  expect(row?.einvoiceSeries).toBe('C26TAA');
  expect(row?.einvoiceStatus).toBe('none');
  expect(['vat', 'plain']).toContain(row?.taxMode);
});

test('a refusal about the books of a selling type answers SALES_SETUP_INCOMPLETE, a buying one PURCHASING_SETUP_INCOMPLETE', () => {
  expect(setupIncompleteReason('salesInvoice')).toBe('SALES_SETUP_INCOMPLETE');
  expect(setupIncompleteReason('quotation')).toBe('SALES_SETUP_INCOMPLETE');
  expect(setupIncompleteReason('purchaseInvoice')).toBe(
    'PURCHASING_SETUP_INCOMPLETE',
  );
  const noAccount = new DocumentError(
    'ACCOUNTING_SI_DEFAULT_ACCOUNT_MISSING',
    'no account',
    'debitTo',
  );
  expect(isBookRefusal('salesInvoice', noAccount, undefined)).toBe(true);
  expect(isBookRefusal('salesOrder', noAccount, undefined)).toBe(true);
  expect(isBookRefusal('item', noAccount, undefined)).toBe(false);
  expect(
    isBookRefusal(
      'salesInvoice',
      new DocumentError('INVALID_VALUE', 'x', 'customer'),
      undefined,
    ),
  ).toBe(false);
});
