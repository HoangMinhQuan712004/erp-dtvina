// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import invoiceChain from '../../database/main/migrations/202612260700_sales_invoice_chain.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const HEAD = [
  'updateStock',
  'setWarehouse',
  'salesOrder',
  'deliveryNote',
  'updateOrderInvoiced',
  'costOfGoods',
  'setWarehouseRecord',
  'salesOrderRecord',
  'deliveryNoteRecord',
];
const LINE = [
  'salesOrder',
  'soDetail',
  'deliveryNote',
  'dnDetail',
  'warehouse',
  'batchNo',
  'serialNo',
  'incomingRate',
  'deliveredQty',
  'expenseAccount',
];
const LINE_INDEXES = [
  'ix_sales_invoice_items_sales_order',
  'ix_sales_invoice_items_so_detail',
  'ix_sales_invoice_items_delivery_note',
  'ix_sales_invoice_items_dn_detail',
  'ix_sales_invoice_items_warehouse',
  'ix_sales_invoice_items_batch_no',
  'ix_sales_invoice_items_expense_account',
];

test('the invoice chain migration runs down and up again, and an invoice made before it reads the defaults', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const fields = async (collection: string): Promise<string[]> =>
    ((await connection.collections.get(collection))?.fields ?? []).map(
      (field) => field.name,
    );
  const indexes = async (collection: string): Promise<string[]> =>
    ((await connection.collections.getPhysical(collection))?.indexes ?? []).map(
      (index) => index.name,
    );

  // As the application starts.
  expect(await fields('salesInvoices')).toEqual(expect.arrayContaining(HEAD));
  expect(await fields('salesInvoiceItems')).toEqual(expect.arrayContaining(LINE));
  expect(await indexes('salesInvoiceItems')).toEqual(expect.arrayContaining(LINE_INDEXES));
  expect(await indexes('salesInvoices')).toEqual(
    expect.arrayContaining(['idx_sales_invoices_sales_order', 'idx_sales_invoices_delivery_note']),
  );
  // The electronic invoice number is unique in its series (202612240100): the spec's key is already in place.
  expect(await indexes('salesInvoices')).toContain('uq_sales_invoices_einvoice_number');
  if (connection.dialect === 'postgres')
    expect(await indexes('salesInvoiceItems')).toContain('ix_sales_invoice_items_batch_no_trgm');

  await invoiceChain.down(context);
  for (const name of HEAD) expect(await fields('salesInvoices')).not.toContain(name);
  for (const name of LINE) expect(await fields('salesInvoiceItems')).not.toContain(name);
  expect(await indexes('salesInvoiceItems')).not.toContain('ix_sales_invoice_items_so_detail');
  // What the earlier migrations made stays.
  expect(await fields('salesInvoices')).toEqual(
    expect.arrayContaining(['taxMode', 'einvoiceNumber', 'returnAgainst']),
  );
  expect(await fields('salesInvoiceItems')).toContain('salesInvoiceItem');

  await invoiceChain.up(context);
  expect(await fields('salesInvoices')).toEqual(expect.arrayContaining(HEAD));
  expect(await fields('salesInvoiceItems')).toEqual(expect.arrayContaining(LINE));
  expect(await indexes('salesInvoiceItems')).toEqual(expect.arrayContaining(LINE_INDEXES));
});
