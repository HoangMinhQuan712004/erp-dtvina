import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A line of a material request may name the work order it was asked for (storage/ui-workflow/qt-bo-o/de-bai-noi-phan-he.md,
 * part A): what that order has asked for is not asked for again. Old lines keep null.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612300910_material_request_work_order',

  async up({ builder }) {
    await builder.alterCollection('materialRequestItems', (c) => {
      c.string('workOrder', { length: 64 }).nullable();
      c.index(['workOrder'], { name: 'ix_mr_items_work_order' });
    });
  },

  async down({ builder }) {
    await builder.alterCollection('materialRequestItems', (c) => {
      c.dropIndex('ix_mr_items_work_order');
      c.dropFields('workOrder');
    });
  },
});

export default migration;
