import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Hàng lên xe" (mock phieu-giao-giao-mo): the person at the van ticks each line of a draft delivery note as it is loaded. The tick is
 * kept on the line so another phone, or a reload, shows the same. Self-contained; `down` is the reverse.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612260410_sales_delivery_line_loaded',
  async up({ builder }) {
    await builder.alterCollection('deliveryNoteItems', (c) => {
      c.boolean('loaded').notNull().defaultTo(false);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('deliveryNoteItems', (c) => {
      c.dropFields('loaded');
    });
  },
});

export default migration;
