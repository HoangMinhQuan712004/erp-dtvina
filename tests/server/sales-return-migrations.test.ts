// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import salesReturns from '../../database/main/migrations/202612280100_sales_returns.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const INVOICE = [
  'returnKind',
  'einvoiceRefNumber',
  'einvoiceRefSeries',
  'einvoiceRefDate',
  'progressReturned',
];

test('the sales returns migration runs down and up again and leaves what was before it', async ({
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
  const present = async () => {
    expect(await fields('deliveryNotes')).toContain('returnReason');
    expect(await fields('salesInvoices')).toEqual(
      expect.arrayContaining(INVOICE),
    );
    expect(await fields('salesInvoiceItems')).toContain('returnedQty');
    expect(await indexes('deliveryNotes')).toContain(
      'ix_delivery_notes_return_against',
    );
    expect(await indexes('salesInvoices')).toContain(
      'ix_sales_invoices_is_return_status',
    );
    expect(await indexes('salesInvoices')).toContain(
      'ix_sales_invoices_return_kind',
    );
    expect(await indexes('salesInvoiceItems')).toContain(
      'ix_sales_invoice_items_sales_invoice_item',
    );
  };
  await present();

  await salesReturns.down(context);
  expect(await fields('deliveryNotes')).not.toContain('returnReason');
  for (const name of INVOICE)
    expect(await fields('salesInvoices')).not.toContain(name);
  expect(await fields('salesInvoiceItems')).not.toContain('returnedQty');
  expect(await indexes('salesInvoices')).not.toContain(
    'ix_sales_invoices_is_return_status',
  );
  // What the earlier migrations made stays.
  expect(await fields('deliveryNotes')).toContain('returnAgainst');
  expect(await fields('salesInvoices')).toContain('returnAgainst');

  await salesReturns.up(context);
  await present();
});
