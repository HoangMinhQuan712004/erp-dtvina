import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Tồn tối đa (owner, 2026-12-22): a reorder level may say how far to top up, instead of a fixed quantity each time.
 * Nullable: a row without it keeps asking its quantity.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612300200_item_reorder_max_level',
  async up({ builder }) {
    await builder.alterCollection('itemReorders', (c) => {
      c.decimal('maxLevel', { precision: 21, scale: 9 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('itemReorders', (c) => {
      c.dropFields('maxLevel');
    });
  },
});

export default migration;
