/**
 * Brings the order and delivery-note shells of `202612240110_sales_document_shells` up to the figures that migration now creates
 * (`baseGrandTotal`, the progress columns, the order a delivery was made from, the return flag). A database that ran an earlier
 * shape of that migration has the tables without them, and dot 1 (`202612240200`) indexes them. A database that ran the current
 * shape already has them: each column is added only when it is missing, so this does nothing there. `down` does nothing: the
 * columns belong to the shell migration, which drops its tables.
 */
import { defineMigration } from '@nocobase/db';
import type { Knex } from 'knex';

const PROGRESS = { precision: 7, scale: 2 } as const;
const MONEY = { precision: 21, scale: 9 } as const;

export default defineMigration({
  name: '202612240120_sales_shell_figures',

  async up({ builder, connection }) {
    const knex = await connection.client<Knex>();
    const missing = async (table: string, column: string): Promise<boolean> =>
      (await knex.schema.hasTable(table)) &&
      !(await knex.schema.hasColumn(table, column));

    const orderBase = await missing('sales_orders', 'base_grand_total');
    const orderDelivered = await missing('sales_orders', 'progress_delivered');
    const orderInvoiced = await missing('sales_orders', 'progress_invoiced');
    if (orderBase || orderDelivered || orderInvoiced)
      await builder.alterCollection('salesOrders', (c) => {
        if (orderBase) c.decimal('baseGrandTotal', MONEY).nullable();
        if (orderDelivered)
          c.decimal('progressDelivered', PROGRESS).notNull().defaultTo(0);
        if (orderInvoiced)
          c.decimal('progressInvoiced', PROGRESS).notNull().defaultTo(0);
      });

    const noteBase = await missing('delivery_notes', 'base_grand_total');
    const noteInvoiced = await missing('delivery_notes', 'progress_invoiced');
    const noteOrder = await missing('delivery_notes', 'sales_order');
    const noteReturn = await missing('delivery_notes', 'is_return');
    if (noteBase || noteInvoiced || noteOrder || noteReturn)
      await builder.alterCollection('deliveryNotes', (c) => {
        if (noteBase) c.decimal('baseGrandTotal', MONEY).nullable();
        if (noteInvoiced)
          c.decimal('progressInvoiced', PROGRESS).notNull().defaultTo(0);
        if (noteOrder) c.string('salesOrder', { length: 64 }).nullable();
        if (noteReturn) c.boolean('isReturn').notNull().defaultTo(false);
      });
  },

  async down() {
    // Nothing: see the header.
  },
});
