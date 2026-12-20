import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The delivery note's list shows the number of its sales order: `salesOrderNumber` keeps it on the head next to `salesOrder` (the id).
 * A number the person types in the search box finds the note through the search text. Self-contained; `down` is the reverse.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612260140_sales_delivery_order_number',
  async up({ builder }) {
    await builder.alterCollection('deliveryNotes', (c) => {
      c.string('salesOrderNumber', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('deliveryNotes', (c) => {
      c.dropFields('salesOrderNumber');
    });
  },
});

export default migration;
