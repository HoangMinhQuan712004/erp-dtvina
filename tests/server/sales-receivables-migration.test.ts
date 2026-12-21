// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import migration from '../../database/main/migrations/202612280300_sales_receivables.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';
import { customerOf } from './sales-invoice-cases.js';
import { billOf, ok, serviceOf } from './sales-receipts-cases.js';

/** `receivable_open_items`: made, and filled from the payment ledger when the migration runs up again; down takes it away. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('receivable open items and the due-date index run down, then up and fill from the ledger', async ({
  app,
  database,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const connection = connectionOf(app);
  const knex = await connection.client<Knex>();
  const customer = await customerOf(w);
  const service = await serviceOf(w);
  const bill = await billOf(w, customer, service, 3);
  await ok(w, '/sales/collect', {
    customer,
    source: 'cash',
    date: new Date().toISOString().slice(0, 10),
    amount: 100_000,
    allocations: [{ type: 'salesInvoice', id: bill, amount: 100_000 }],
  });
  const read = async () =>
    (await knex('receivable_open_items')
      .where({ party: customer })
      .select('against_voucher_no', 'doc', 'base', 'is_open')
      .orderBy('against_voucher_no')) as {
      against_voucher_no: string;
      doc: string;
      base: string;
      is_open: boolean | number;
    }[];
  const before = await read();
  expect(before.find((row) => row.against_voucher_no === bill)).toMatchObject({
    doc: expect.anything(),
  });
  expect(Number(before.find((row) => row.against_voucher_no === bill)!.doc)).toBe(
    200_000,
  );
  const names = async (collection: string): Promise<string[]> =>
    (
      (await connection.collections.getPhysical(collection))?.indexes ?? []
    ).map((index) => index.name);
  expect(await names('salesInvoices')).toContain(
    'ix_sales_invoices_customer_due',
  );

  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  await migration.down(context);
  expect(await connection.collections.get('receivableOpenItems')).toBeFalsy();
  expect(await names('salesInvoices')).not.toContain(
    'ix_sales_invoices_customer_due',
  );

  await migration.up(context);
  const after = await read();
  expect(
    after.map((row) => [row.against_voucher_no, Number(row.doc), Number(row.base)]),
  ).toEqual(
    before.map((row) => [row.against_voucher_no, Number(row.doc), Number(row.base)]),
  );
  expect(await names('salesInvoices')).toContain(
    'ix_sales_invoices_customer_due',
  );
});
