// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { buildWorld, newItem, strangerOf, today } from './purchasing-cases.js';

/** The tax rows of the short quotation, and editing a saved quotation that has tax (chủ dự án 2026-12-22). */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the form gets the template rows without the accounts, and a saved quotation with tax can be edited', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const account = await connectionOf(app)
    .query.selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', '33311')
    .executeTakeFirstOrThrow<{ id: string }>();
  const lines = (key: string, values: Row) => ({
    lines: { [key]: [{ values }] },
  });
  const template = await create(
    w.admin,
    'salesTaxesAndChargesTemplate',
    { name: 'VAT thử 10%' },
    lines('taxes', {
      chargeType: 'onNetTotal',
      accountHead: account.id,
      rate: 10,
      description: 'VAT 10%',
    }),
  );
  const itemTemplate = await create(
    w.admin,
    'itemTaxTemplate',
    { name: 'VAT thử 5%' },
    lines('taxes', { taxType: account.id, taxRate: 5 }),
  );

  const path = `/sales/taxRows?template=${template}&itemTemplates=${itemTemplate}`;
  const reply = await call(w.admin, path);
  expect(reply.status).toBe(200);
  const data = reply.body.data as unknown as {
    taxes: Row[];
    itemTaxTemplates: Record<string, Row[]>;
  };
  expect(data.taxes).toMatchObject([
    { accountHead: 'a0', chargeType: 'onNetTotal' },
  ]);
  // The same account is the same mark, so the item's own rate replaces the template row in the estimate.
  expect(data.itemTaxTemplates[itemTemplate]).toMatchObject([
    { taxType: 'a0' },
  ]);
  expect(JSON.stringify(data)).not.toContain(account.id);

  expect((await anonymous(testApp, path)).status).toBe(401);
  expect((await call(await strangerOf(testApp, w), path)).status).toBe(403);

  const customer = await create(w.admin, 'customer', {
    name: 'Khách thử thuế',
  });
  const item = await newItem(w);
  const quotation = await create(
    w.admin,
    'quotation',
    { customer, transactionDate: today, taxesAndCharges: template },
    {
      lines: { items: [{ values: { itemCode: item, qty: 2, rate: 100_000 } }] },
    },
  );
  const saved = await call(
    w.admin,
    `/documents/quotation/records/${quotation}`,
    send(
      {
        lines: {
          items: [{ values: { itemCode: item, qty: 3, rate: 100_000 } }],
        },
      },
      'PATCH',
    ),
  );
  expect(saved.status).toBe(200);
  const read = await call(w.admin, `/documents/quotation/records/${quotation}`);
  expect(Number((read.body.data as unknown as Row).grandTotal)).toBe(330_000);
  // A line's own tax on a quotation without one brings its row, and the other line pays none.
  const own = await create(
    w.admin,
    'itemTaxTemplate',
    { name: 'VAT dòng 8%' },
    { lines: { taxes: [{ values: { taxType: account.id, taxRate: 8 } }] } },
  );
  const other = await create(w.admin, 'customer', {
    name: 'Khách thử thuế dòng',
  });
  const [first, second] = [item, await newItem(w)];
  const marks = await call(w.admin, `/sales/taxRows?itemTemplates=${own}`);
  expect((marks.body.data as unknown as Row).addFromItems).toBe(true);
  const bare = await create(
    w.admin,
    'quotation',
    { customer: other, transactionDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: first,
              qty: 1,
              rate: 100_000,
              itemTaxTemplate: own,
            },
          },
          { values: { itemCode: second, qty: 1, rate: 100_000 } },
        ],
      },
    },
  );
  const bareTotal = async (): Promise<number> =>
    Number(
      (
        (await call(w.admin, `/documents/quotation/records/${bare}`)).body
          .data as unknown as Row
      ).grandTotal,
    );
  expect(await bareTotal()).toBe(208_000);
  // Saved again with the rows it has: the added row is derived from the lines, not doubled.
  const again = await call(
    w.admin,
    `/documents/quotation/records/${bare}`,
    send({ values: { transactionDate: today } }, 'PATCH'),
  );
  expect(again.status).toBe(200);
  expect(await bareTotal()).toBe(208_000);
});
