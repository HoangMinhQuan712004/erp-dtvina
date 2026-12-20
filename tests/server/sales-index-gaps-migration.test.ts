// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import contactEmail from '../../database/main/migrations/202612250500_sales_contact_email.js';
import gaps from '../../database/main/migrations/202612250510_sales_index_gaps.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the index and relation gaps of Bán hàng, and the contact email column, run down and up', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const names = async (collection: string): Promise<string[]> =>
    ((await connection.collections.getPhysical(collection))?.indexes ?? []).map((index) => index.name);
  const fields = async (collection: string): Promise<string[]> =>
    ((await connection.collections.get(collection))?.fields ?? []).map((field) => field.name);

  // As the application starts: both are there.
  expect(await names('quotations')).toContain('ix_quotations_currency');
  expect(await fields('quotations')).toEqual(expect.arrayContaining(['customerRecord', 'items', 'contactEmail']));

  await gaps.down(context);
  expect(await names('quotations')).not.toContain('ix_quotations_currency');
  expect(await names('salesInvoices')).not.toContain('ix_sales_invoices_tax_mode');
  expect(await fields('salesOrders')).not.toContain('setWarehouseRecord');
  expect(await fields('quotations')).not.toContain('items');
  await contactEmail.down(context);
  expect(await fields('salesOrders')).not.toContain('contactEmail');

  await contactEmail.up(context);
  await gaps.up(context);
  expect(await names('salesOrders')).toContain('ix_sales_orders_skip_delivery_note');
  expect(await names('salesInvoices')).toContain('ix_sales_invoices_einvoice_status');
  expect(await fields('salesOrders')).toEqual(
    expect.arrayContaining(['setWarehouseRecord', 'items', 'taxes', 'paymentSchedule', 'itemWiseTaxDetails', 'contactEmail']),
  );
  expect(await fields('deliveryNotes')).toContain('customerRecord');
});
