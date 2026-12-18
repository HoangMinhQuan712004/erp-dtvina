// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import lists from '../../database/main/migrations/202612220100_buying_lists.js';
import indexes from '../../database/main/migrations/202612220110_buying_report_indexes.js';
import relations from '../../database/main/migrations/202612220120_buying_place_relations.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, create, send } from './accounting-fx-world.js';
import { approve, books, buildWorld, today } from './purchasing-cases.js';

/** The migrations of the buying list and its reports, down and up; the journal S03a3 on a small set of sheets. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the journal S03a3 keeps the sheets bought on credit; the migrations go down and up', async ({
  app,
  testApp,
  database,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const mark = randomUUID().slice(0, 6);
  const item = await create(w.admin, 'item', {
    name: `Gạo ${mark}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
  });
  const place = await create(w.admin, 'buyingPlace', { name: `Điểm ${mark}` });
  const sheet = async (values: Record<string, unknown>) => {
    const id = await create(
      w.admin,
      'purchaseInvoice',
      {
        purchaseKind: 'buyingList',
        postingDate: today,
        sellerName: `Ông ${mark}`,
        sellerAddress: 'Ấp 1',
        sellerIdNumber: `07${Math.floor(Math.random() * 1e10)}`,
        buyingPlace: place,
        updateStock: true,
        ...values,
      },
      {
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 10,
                rate: 100_000,
                warehouse: w.warehouse,
              },
            },
          ],
        },
      },
    );
    await approve(w, 'purchaseInvoice', id);
    return id;
  };
  const credit = await sheet({});
  const cash = await connectionOf(app)
    .query.selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', '111')
    .where('isGroup', '=', false)
    .executeTakeFirst<{ id: string }>();
  await sheet({
    isPaid: true,
    cashBankAccount: cash!.id,
    paidAmount: 1_000_000,
  });

  const journal = async () => {
    const reply = await call(
      w.admin,
      `/accounting/reports/buyingJournal?from=${today}&to=${today}`,
    );
    expect({ status: reply.status, error: reply.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    return reply.body.data as unknown as {
      form: { code: string };
      total: { goods: number; payable: number; lines: number };
      pageCount: number;
      page: {
        carriedIn: unknown;
        lines: { id: string; goods: number; payable: number }[];
        carriedOut: { payable: number };
      };
    };
  };
  const found = await journal();
  // Only the sheet bought on credit: Nợ 156 1,000,000 / Có 331 1,000,000; the one paid at once is in the cash book.
  expect(found.form.code).toBe('S03a3-DN');
  expect(found.total).toMatchObject({
    goods: 1_000_000,
    payable: 1_000_000,
    lines: 1,
  });
  expect(found.page.lines.map((line) => line.id)).toEqual([credit]);
  expect(found.page.carriedIn).toBeNull();
  expect(found.page.carriedOut.payable).toBe(1_000_000);

  // Kế toán off: the book is closed.
  await books(app, true, w.admin);
  const closed = await call(
    w.admin,
    `/accounting/reports/buyingJournal?from=${today}&to=${today}`,
  );
  expect(closed.status).not.toBe(200);
  await books(app, false, w.admin);
  expect(
    (
      await call(
        w.admin,
        `/accounting/reports/buyingJournal?from=${today}&to=${today}`,
        send(undefined, 'GET'),
      )
    ).status,
  ).toBe(200);

  // The migrations down and up: the columns and the catalog leave and come back, a sheet's invoice stays an invoice.
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const knex = await connection.client<Knex>();
  const shape = async () => [
    await knex.schema.hasTable('buying_places'),
    await knex.schema.hasColumn('purchase_invoices', 'purchase_kind'),
    await knex.schema.hasColumn('purchase_invoices', 'seller_id_number'),
    await knex.schema.hasColumn('purchase_invoices', 'cash_warning'),
    await knex.schema.hasColumn('purchase_invoice_items', 'line_note'),
    await knex.schema.hasColumn('suppliers', 'buying_place'),
  ];
  const all = (value: boolean) => Array.from({ length: 6 }, () => value);
  expect(await shape()).toEqual(all(true));
  await relations.down(context);
  await indexes.down(context);
  await lists.down(context);
  expect(await shape()).toEqual(all(false));
  expect((await knex('purchase_invoices').select('id')).length).toBeGreaterThan(
    0,
  );
  await lists.up(context);
  await indexes.up(context);
  await relations.up(context);
  expect(await shape()).toEqual(all(true));
});
