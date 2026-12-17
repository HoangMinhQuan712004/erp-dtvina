// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';

/** Units of measure with Kế toán off: a stock entry in another unit is stored and posted in the stock unit. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: { disabled: ['accounting'], accountingRegime: 'TT99' },
  },
});

const BOOK_WORDS = /account|cost cent|fiscal|tài khoản|năm tài chính/iu;

test('ten cases received with Kế toán off are 240 bottles, and a refusal names no books', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const declared = await call(
    admin,
    '/erp/setup',
    send({ companyName: 'Công ty thử', taxId: '0101234567' }),
  );
  expect([declared.status, declared.body.error]).toEqual([200, undefined]);
  const chai = await create(admin, 'uom', {
    name: 'Chai thử',
    wholeNumber: true,
  });
  const thung = await create(admin, 'uom', { name: 'Thùng thử' });
  const ta = await create(admin, 'uom', { name: 'Tá thử' });
  const warehouse = await create(admin, 'warehouse', { name: 'Kho thử' });
  const itemGroup = await create(admin, 'itemGroup', { name: 'Nhóm thử' });
  const item = await create(
    admin,
    'item',
    { name: 'Nước thử', uom: chai, itemGroup },
    { lines: { uoms: [{ values: { uom: thung, conversionFactor: 24 } }] } },
  );
  const receipt = (uom: string) =>
    call(
      admin,
      '/documents/stockEntry/records',
      send({
        values: {
          stockEntryType: 'stock-entry-type-receipt',
          postingDate: new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
          }).format(new Date()),
        },
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 10,
                uom,
                tWarehouse: warehouse,
                basicRate: 1000,
              },
            },
          ],
        },
      }),
    );

  const made = await receipt(thung);
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  const id = made.body.data!.id;
  const done = await step(admin, 'stockEntry', id, 'submit');
  expect([done.status, done.body.error]).toEqual([200, undefined]);

  const knex = await connectionOf(app).client<Knex>();
  const [row] = (await knex('stock_ledger_entries').where({
    voucher_no: id,
  })) as Row[];
  expect(Number(row.actual_qty)).toBe(240);
  expect(Number(row.stock_value_difference)).toBe(240_000);

  const refused = await receipt(ta);
  expect(refused.body.error?.reason).toBe('ITEM_UOM_NOT_FOUND');
  expect(JSON.stringify(refused.body.error?.message)).not.toMatch(BOOK_WORDS);
});
