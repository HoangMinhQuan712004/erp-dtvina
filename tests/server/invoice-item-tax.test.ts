// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { buildWorld, newItem, today } from './purchasing-cases.js';

/** A line's own tax on an invoice with no tax chosen (chủ dự án 2026-12-22), and on a sale on the output VAT account. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the invoice adds the row of a line tax, once, on both sides', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const accountOf = (number: string) =>
    connectionOf(app)
      .query.selectFrom('accounts')
      .select(['id'])
      .where('accountNumber', '=', number)
      .executeTakeFirstOrThrow<{ id: string }>();
  const account = await accountOf('1331');
  const output = await accountOf('33311');
  // Kept on the deductible VAT account, as a company with Kế toán off makes it: the sale reads it as output VAT.
  const template = await create(
    w.admin,
    'itemTaxTemplate',
    { name: 'VAT dòng 8%' },
    { lines: { taxes: [{ values: { taxType: account.id, taxRate: 8 } }] } },
  );
  // The chart's templates name both VAT accounts: each side takes its own only, never both.
  const both = await create(
    w.admin,
    'itemTaxTemplate',
    { name: 'VAT hai tài khoản 8%' },
    {
      lines: {
        taxes: [
          { values: { taxType: output.id, taxRate: 8 } },
          { values: { taxType: account.id, taxRate: 8 } },
        ],
      },
    },
  );
  const [first, second] = [await newItem(w), await newItem(w)];
  const customer = await create(w.admin, 'customer', {
    name: 'Khách thuế dòng',
  });
  const supplier = await create(w.admin, 'supplier', { name: 'NCC thuế dòng' });
  const items = [
    {
      values: {
        itemCode: first,
        qty: 1,
        rate: 100_000,
        itemTaxTemplate: template,
      },
    },
    { values: { itemCode: second, qty: 1, rate: 100_000 } },
  ];

  for (const [type, party, used] of [
    ['salesInvoice', { customer }, template],
    ['purchaseInvoice', { supplier, billNo: 'T1', billDate: today }, template],
    ['salesInvoice', { customer }, both],
    ['purchaseInvoice', { supplier, billNo: 'T2', billDate: today }, both],
  ] as const) {
    const id = await create(
      w.admin,
      type,
      { ...party, postingDate: today, dueDate: today },
      {
        lines: {
          items: [
            { values: { ...items[0]!.values, itemTaxTemplate: used } },
            items[1]!,
          ],
          taxes: [],
        },
      },
    );
    const read = async (): Promise<Row> =>
      (await call(w.admin, `/documents/${type}/records/${id}`)).body
        .data as unknown as Row;
    const opened = await read();
    expect(Number(opened.grandTotal)).toBe(208_000);
    const again = await call(
      w.admin,
      `/documents/${type}/records/${id}`,
      send({ values: { dueDate: today } }, 'PATCH'),
    );
    expect(again.status).toBe(200);
    const saved = await read();
    expect(Number(saved.grandTotal)).toBe(208_000);
    expect((saved.lines as { taxes: Row[] }).taxes).toHaveLength(1);
  }
});
