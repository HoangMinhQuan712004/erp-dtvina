import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A line of Giá thành kỳ names its work order and product as they were when the costing was run: the number of the order and the product's
 * name, so the table of lines and the books read them from the line itself (the documents list cannot be asked for a set of ids, and a costing
 * of two hundred orders would otherwise be two hundred reads). Written by "Chạy giá thành"; costings written before this carry none until they
 * are run again (test data).
 *
 * Self-contained; `down` drops the two columns.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612270500_manufacturing_costing_line_order_number',
  async up({ builder }) {
    await builder.alterCollection('productionCostingLines', (c) => {
      c.string('workOrderNumber', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('productionCostingLines', (c) => {
      c.dropFields('workOrderNumber', 'itemName');
    });
  },
});

export default migration;
